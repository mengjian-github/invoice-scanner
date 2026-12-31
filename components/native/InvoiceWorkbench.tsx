"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  CSV_COLUMNS,
  INVOICE_FIELDS,
  checkTotals,
  csvRows,
  extractPdfText,
  formatBytes,
  money,
  parseInvoice,
  toCsv,
  type InvoiceFieldId,
  type InvoiceLine,
  type TotalsVerdict,
} from "../../lib/invoice";
import { formatMessage, type UiStrings } from "../../lib/ui-strings";

export type InvoiceCapability = "invoice-scan" | "invoice-to-csv" | "invoice-ocr";

type Props = {
  capability: InvoiceCapability;
  t: UiStrings;
  /** The text the tool opens with (the first acceptance sample), so the first click runs. */
  initialText: string;
  /** A sample's text, loaded when the visitor presses "Try this sample". */
  samples?: Array<{ id: string; label?: string; text: string }>;
};

type ToolState = "idle" | "working" | "success" | "error";

const MAX_BYTES = 20 * 1024 * 1024;

const FIELD_LABEL_KEYS: Record<InvoiceFieldId, keyof UiStrings> = {
  vendor: "toolFieldVendor",
  invoice_number: "toolFieldInvoiceNumber",
  invoice_date: "toolFieldInvoiceDate",
  due_date: "toolFieldDueDate",
  currency: "toolFieldCurrency",
  subtotal: "toolFieldSubtotal",
  tax: "toolFieldTax",
  total: "toolFieldTotal",
};

const EMPTY_VALUES = Object.fromEntries(INVOICE_FIELDS.map((id) => [id, ""])) as Record<InvoiceFieldId, string>;
const NO_FLAGS = Object.fromEntries(INVOICE_FIELDS.map((id) => [id, false])) as Record<InvoiceFieldId, boolean>;

function verdictText(t: UiStrings, verdict: TotalsVerdict, values: Record<InvoiceFieldId, string>): string {
  if (verdict.kind === "match") {
    return formatMessage(t.toolVerdictMatch, { subtotal: values.subtotal, tax: values.tax, total: values.total });
  }
  if (verdict.kind === "mismatch") {
    return formatMessage(t.toolVerdictMismatch, {
      subtotal: values.subtotal,
      tax: values.tax,
      total: values.total,
      diff: money(verdict.diff),
    });
  }
  return t.toolVerdictIncomplete;
}

export function InvoiceWorkbench({ capability, t, initialText, samples = [] }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const textId = `${uid}-invoice-text`;
  const fileId = `${uid}-invoice-file`;

  const [text, setText] = useState(initialText);
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [state, setState] = useState<ToolState>("idle");
  const [errorCode, setErrorCode] = useState<string | undefined>(undefined);
  const [errorMessage, setErrorMessage] = useState("");
  const [values, setValues] = useState<Record<InvoiceFieldId, string>>(EMPTY_VALUES);
  const [flagged, setFlagged] = useState<Record<InvoiceFieldId, boolean>>(NO_FLAGS);
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [hasResult, setHasResult] = useState(false);
  const [lastSample, setLastSample] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);
  const prevTextRef = useRef(initialText);

  const hasInput = text.trim().length > 0 || file !== null;
  const verdict = useMemo(() => checkTotals(values), [values]);
  const verdictLine = verdictText(t, verdict, values);
  const rows = useMemo(() => csvRows(values, lines), [values, lines]);
  const dataRows = lines.length > 0 ? lines.length : 1;

  const statusText = useMemo(() => {
    if (state === "working") return formatMessage(t.toolStatusWorking, { name: file?.name ?? t.toolFieldInvoiceNumber });
    if (state === "error") return errorMessage;
    if (state === "success") {
      return formatMessage(t.toolStatusResult, {
        rows: dataRows,
        columns: CSV_COLUMNS.length,
        verdict: verdictLine,
      });
    }
    if (file) return formatMessage(t.toolStatusFile, { name: file.name });
    return t.toolStatusIdle;
  }, [state, file, errorMessage, dataRows, verdictLine, t]);

  const applyText = useCallback((raw: string) => {
    const parsed = parseInvoice(raw);
    setValues(parsed.values);
    setFlagged(parsed.flagged);
    setLines(parsed.lines);
    setHasResult(true);
    setState("success");
    setErrorCode(undefined);
    setErrorMessage("");
  }, []);

  const run = useCallback(async () => {
    if (!hasInput) {
      setState("error");
      setErrorCode("empty");
      setErrorMessage(t.toolErrorEmpty);
      textRef.current?.focus();
      return;
    }
    setState("working");
    setErrorCode(undefined);
    setErrorMessage("");
    await new Promise((resolve) => setTimeout(resolve, 80));

    try {
      if (file) {
        if (file.size > MAX_BYTES) {
          setState("error");
          setErrorCode("too_large");
          setErrorMessage(formatMessage(t.toolErrorTooLarge, { name: file.name }));
          return;
        }
        const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
        const isImage = /^image\/(?:png|jpeg)$/.test(file.type) || /\.(?:png|jpe?g)$/i.test(file.name);
        if (isPdf) {
          const buffer = await file.arrayBuffer();
          let extracted = "";
          try {
            extracted = await extractPdfText(new Uint8Array(buffer));
          } catch {
            extracted = "";
          }
          if (!extracted.trim()) {
            setState("error");
            setErrorCode("no_text");
            setErrorMessage(formatMessage(t.toolErrorNoText, { name: file.name }));
            return;
          }
          const merged = text.trim() ? `${text.trim()}\n${extracted}` : extracted;
          setText(merged);
          applyText(merged);
          return;
        }
        if (isImage) {
          // No image OCR engine is loaded in this browser: keep the visitor's typed text if there is one.
          if (text.trim()) {
            applyText(text);
            return;
          }
          setState("error");
          setErrorCode("no_text");
          setErrorMessage(formatMessage(t.toolErrorNoText, { name: file.name }));
          return;
        }
        setState("error");
        setErrorCode("unsupported_format");
        setErrorMessage(formatMessage(t.toolErrorUnsupported, { name: file.name }));
        return;
      }
      applyText(text);
    } catch {
      setState("error");
      setErrorCode("read_failed");
      setErrorMessage(formatMessage(t.toolErrorRead, { name: file?.name ?? t.toolTextLabel }));
    }
  }, [hasInput, file, text, applyText, t]);

  // A sample pressed below the tool loads its text into the box and reads it.
  useEffect(() => {
    const onSample = (event: Event) => {
      const detail = (event as CustomEvent<{ text?: string }>).detail;
      if (!detail || typeof detail.text !== "string") return;
      prevTextRef.current = text;
      setLastSample(text);
      setText(detail.text);
      setFile(null);
      window.setTimeout(() => {
        const parsed = parseInvoice(detail.text ?? "");
        setValues(parsed.values);
        setFlagged(parsed.flagged);
        setLines(parsed.lines);
        setHasResult(true);
        setState("success");
        document.getElementById("tool")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 0);
    };
    window.addEventListener("ss:invoice-sample", onSample);
    return () => window.removeEventListener("ss:invoice-sample", onSample);
  }, [text]);

  // The result scrolls into view when it first appears below the action on a phone.
  useEffect(() => {
    if (state === "success" && hasResult) {
      const node = resultRef.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      if (rect.top > window.innerHeight * 0.85) node.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [state, hasResult]);

  const onPickFile = (picked: File | null) => {
    setFile(picked);
    if (state === "error") {
      setState("idle");
      setErrorCode(undefined);
      setErrorMessage("");
    }
  };

  const updateField = (id: InvoiceFieldId, value: string) => {
    setValues((prev) => ({ ...prev, [id]: value }));
  };

  const updateLine = (index: number, key: keyof InvoiceLine, value: string) => {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, [key]: value } : line)));
  };

  const removeLine = (index: number) => {
    setLines((prev) => prev.filter((_, i) => i !== index));
  };

  const addLine = () => {
    setLines((prev) => [...prev, { description: "", quantity: "", unit_price: "", amount: "" }]);
  };

  const downloadCsv = () => {
    const csv = toCsv(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const number = values.invoice_number.replace(/[^A-Za-z0-9_-]+/g, "") || "invoice";
    anchor.href = url;
    anchor.download = `invoice-${number}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const reset = () => {
    setText("");
    setFile(null);
    setValues(EMPTY_VALUES);
    setFlagged(NO_FLAGS);
    setLines([]);
    setHasResult(false);
    setState("idle");
    setErrorCode(undefined);
    setErrorMessage("");
    if (inputRef.current) inputRef.current.value = "";
  };

  const undo = () => {
    if (lastSample === null) return;
    setText(prevTextRef.current);
    setLastSample(null);
    if (prevTextRef.current.trim()) applyText(prevTextRef.current);
    else {
      setState("idle");
      setHasResult(false);
    }
  };

  const errorState = state === "error";
  const resultVisible = state === "success" && hasResult;

  return (
    <div
      className="inv-tool"
      data-capability={capability}
      data-operation="tool-spec"
      data-state={state}
      data-error={errorState ? errorCode : undefined}
    >
      <div className="inv-pane inv-pane-input">
        <div
          className="ss-drop inv-drop"
          data-over={dragOver ? "" : undefined}
          onDragOver={(event) => {
            event.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragOver(false);
            const dropped = event.dataTransfer?.files?.[0];
            if (dropped) onPickFile(dropped);
          }}
        >
          <p className="inv-drop-text">{t.toolDropHere}</p>
          <label className={hasInput ? "ss-file ss-secondary inv-choose" : "ss-file ss-primary inv-choose"} htmlFor={fileId}>
            {t.toolChooseFile}
            <input
              ref={inputRef}
              id={fileId}
              type="file"
              className="inv-file-input"
              accept="application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg"
              data-tool-input="invoice"
              aria-label={t.toolFileLabel}
              onChange={(event) => onPickFile(event.target.files?.[0] ?? null)}
            />
          </label>
          <p className="inv-hint">{t.toolFileHint}</p>
          {file ? (
            <div className="inv-file-chip">
              <span className="inv-file-name">{formatMessage(t.toolFileReady, { name: file.name, size: formatBytes(file.size) })}</span>
              <button
                type="button"
                className="ss-secondary inv-mini"
                onClick={() => {
                  onPickFile(null);
                  if (inputRef.current) inputRef.current.value = "";
                }}
              >
                {t.toolRemoveFile}
              </button>
            </div>
          ) : null}
        </div>

        <div className="ss-field inv-text-field">
          <label className="ss-field-label" htmlFor={textId}>
            {t.toolTextLabel}
          </label>
          <div className="ss-field-control inv-text-control">
            <textarea
              ref={textRef}
              id={textId}
              className="inv-text"
              data-tool-input="invoice-text"
              value={text}
              spellCheck={false}
              rows={6}
              placeholder={t.toolTextPlaceholder}
              onChange={(event) => {
                setText(event.target.value);
                if (state === "error") {
                  setState("idle");
                  setErrorCode(undefined);
                  setErrorMessage("");
                }
              }}
            />
          </div>
          <p className="inv-hint">{t.toolTextHint}</p>
        </div>

        <div className="ss-action">
          <button
            type="button"
            className={hasInput ? "ss-primary inv-run" : "ss-secondary inv-run"}
            data-tool-run=""
            data-jtbd-action=""
            aria-disabled={!hasInput ? "true" : undefined}
            aria-busy={state === "working" ? "true" : undefined}
            onClick={() => {
              void run();
            }}
          >
            {state === "working"
              ? t.toolWorking
              : !hasInput
                ? t.toolStartNotReady
                : hasResult
                  ? t.toolStartAgain
                  : t.toolStartRead}
          </button>
        </div>

        <p className="inv-status" role="status" aria-live="polite" data-tool-status="">
          {statusText}
        </p>

        {lastSample !== null ? (
          <button type="button" className="ss-link inv-undo" onClick={undo}>
            {t.toolUndo}
          </button>
        ) : null}
        {samples.length > 0 ? (
          <div className="inv-samples" data-shipsite-sample="true">
            {samples.map((sample) => (
              <button
                key={sample.id}
                type="button"
                className="ss-link inv-sample"
                data-inv-sample={sample.id}
                onClick={() => {
                  window.dispatchEvent(
                    new CustomEvent("ss:invoice-sample", { detail: { text: sample.text } }),
                  );
                }}
              >
                {sample.label ?? t.toolSampleAction}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {resultVisible ? (
        <div
          className="inv-pane inv-pane-result"
          ref={resultRef}
          data-tool-output=""
          data-shipsite-sample={lastSample !== null ? "true" : undefined}
        >
          <div className="inv-verdict-wrap">
            <p className="inv-verdict double-rule">
              {verdictLine}
            </p>
          </div>

          <div className="inv-fields">
            <h3 className="inv-subhead">{t.toolFieldsTitle}</h3>
            <dl className="inv-readout">
              {INVOICE_FIELDS.map((id) => (
                <div key={id} className={flagged[id] ? "inv-readout-row is-flagged" : "inv-readout-row"}>
                  <dt>{t[FIELD_LABEL_KEYS[id]]}</dt>
                  <dd>
                    {values[id] || "—"}
                    {flagged[id] ? <span className="flag inv-flag">{t.toolFlag}</span> : null}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="inv-items">
            <h3 className="inv-subhead">{t.toolItemsTitle}</h3>
            {lines.length === 0 ? (
              <p className="inv-hint">{t.toolNoItems}</p>
            ) : (
              <ul className="inv-readout-items">
                {lines.map((line, index) => (
                  <li key={index}>
                    {line.description || t.toolItemDescription}
                    {" · "}
                    {line.quantity || "—"} × {line.unit_price || "—"} = {line.amount || "—"}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="inv-csv">
            <div className="inv-csv-head">
              <h3 className="inv-subhead">{t.toolColumnMapTitle}</h3>
              <p className="inv-hint">{formatMessage(t.toolColumnMapNote, { rows: dataRows, columns: CSV_COLUMNS.length })}</p>
            </div>
            <p className="inv-columns">{CSV_COLUMNS.join(" · ")}</p>
            <div className="inv-result-actions">
              <button type="button" className="ss-primary inv-download" data-tool-download="" onClick={downloadCsv}>
                {t.toolDownloadCsv}
              </button>
            </div>
          </div>

          <details className="inv-more">
            <summary>{t.toolMoreOptions}</summary>
            <div className="inv-more-body">
              <div className="inv-field-grid">
                {INVOICE_FIELDS.map((id) => {
                  const inputId = `${uid}-field-${id}`;
                  return (
                    <div key={id} className={flagged[id] ? "inv-field is-flagged" : "inv-field"}>
                      <label className="ss-field-label" htmlFor={inputId}>
                        {t[FIELD_LABEL_KEYS[id]]}
                      </label>
                      <input
                        id={inputId}
                        className="ss-field-control inv-field-input"
                        data-field={id}
                        data-flagged={flagged[id] ? "true" : undefined}
                        value={values[id]}
                        inputMode={id === "subtotal" || id === "tax" || id === "total" ? "decimal" : undefined}
                        onChange={(event) => updateField(id, event.target.value)}
                      />
                      {flagged[id] ? <span className="flag inv-flag">{t.toolFlag}</span> : null}
                    </div>
                  );
                })}
              </div>

              {lines.length > 0 ? (
                <ul className="inv-item-list">
                  {lines.map((line, index) => (
                    <li key={index} className="inv-item" data-line-item="">
                      <div className="inv-item-fields">
                        <label className="ss-field-label" htmlFor={`${uid}-line-${index}-desc`}>
                          {t.toolItemDescription}
                          <input
                            id={`${uid}-line-${index}-desc`}
                            className="ss-field-control inv-line-input inv-line-desc"
                            value={line.description}
                            onChange={(event) => updateLine(index, "description", event.target.value)}
                          />
                        </label>
                        <label className="ss-field-label" htmlFor={`${uid}-line-${index}-qty`}>
                          {t.toolItemQuantity}
                          <input
                            id={`${uid}-line-${index}-qty`}
                            className="ss-field-control inv-line-input"
                            value={line.quantity}
                            onChange={(event) => updateLine(index, "quantity", event.target.value)}
                          />
                        </label>
                        <label className="ss-field-label" htmlFor={`${uid}-line-${index}-unit`}>
                          {t.toolItemUnitPrice}
                          <input
                            id={`${uid}-line-${index}-unit`}
                            className="ss-field-control inv-line-input"
                            inputMode="decimal"
                            value={line.unit_price}
                            onChange={(event) => updateLine(index, "unit_price", event.target.value)}
                          />
                        </label>
                        <label className="ss-field-label" htmlFor={`${uid}-line-${index}-amount`}>
                          {t.toolItemAmount}
                          <input
                            id={`${uid}-line-${index}-amount`}
                            className="ss-field-control inv-line-input"
                            inputMode="decimal"
                            value={line.amount}
                            onChange={(event) => updateLine(index, "amount", event.target.value)}
                          />
                        </label>
                        <button
                          type="button"
                          className="ss-secondary inv-mini"
                          aria-label={t.toolRemoveItem}
                          onClick={() => removeLine(index)}
                        >
                          {t.toolRemoveItem}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
              <button type="button" className="ss-secondary inv-mini" onClick={addLine}>
                {t.toolAddItem}
              </button>
              <div className="inv-result-actions">
                <button type="button" className="ss-secondary inv-mini" onClick={reset}>
                  {t.toolReset}
                </button>
              </div>
            </div>
          </details>
        </div>
      ) : null}
    </div>
  );
}
