// Invoice parsing helpers: pure functions, no imports, safe in the browser.
// Reads labelled invoice text (the recognised text from a PDF text layer or
// typed/pasted OCR output), flags fields that are missing or low-confidence,
// checks subtotal + tax against the total and builds the fixed CSV.

export type InvoiceFieldId =
  | "vendor"
  | "invoice_number"
  | "invoice_date"
  | "due_date"
  | "currency"
  | "subtotal"
  | "tax"
  | "total";

export const INVOICE_FIELDS: readonly InvoiceFieldId[] = [
  "vendor",
  "invoice_number",
  "invoice_date",
  "due_date",
  "currency",
  "subtotal",
  "tax",
  "total",
];

export type InvoiceLine = { description: string; quantity: string; unit_price: string; amount: string };

export type ParsedInvoice = {
  values: Record<InvoiceFieldId, string>;
  flagged: Record<InvoiceFieldId, boolean>;
  lines: InvoiceLine[];
  /** True when the text carried at least one invoice label we recognised. */
  recognised: boolean;
};

export type TotalsVerdict =
  | { kind: "match"; expected: number }
  | { kind: "mismatch"; expected: number; diff: number }
  | { kind: "incomplete" };

export type CsvRow = Record<string, string>;

export const CSV_COLUMNS = [
  "vendor",
  "invoice_number",
  "invoice_date",
  "due_date",
  "currency",
  "subtotal",
  "tax",
  "total",
  "line_description",
  "line_quantity",
  "line_unit_price",
  "line_amount",
] as const;

export type CsvColumn = (typeof CSV_COLUMNS)[number];

const LABELS: Array<[InvoiceFieldId, RegExp]> = [
  ["vendor", /^(?:vendor|supplier|seller|from|billed\s+by)\s*:\s*(.*)$/i],
  ["invoice_number", /^(?:invoice\s*(?:number|no\.?|num\.?|#)|invoice\s+#|inv\.?\s*(?:number|no\.?|#)|number)\s*:\s*(.*)$/i],
  ["invoice_date", /^(?:invoice\s*date|date\s*of\s*invoice|issue\s*date|issued|date)\s*:\s*(.*)$/i],
  ["due_date", /^(?:due\s*date|payment\s*due|due)\s*:\s*(.*)$/i],
  ["currency", /^(?:currency|curr\.?)\s*:\s*(.*)$/i],
  ["subtotal", /^(?:sub\s*-?\s*total|net\s*amount|net)\s*:\s*(.*)$/i],
  ["tax", /^(?:tax|vat|gst|sales\s*tax)\s*:\s*(.*)$/i],
  ["total", /^(?:grand\s*total|invoice\s*total|total\s*due|amount\s*due|total)\s*:\s*(.*)$/i],
];

/** A low-confidence reading ends in "?" (OCR output convention); strip it and flag the field. */
function readValue(raw: string): { value: string; lowConfidence: boolean } {
  let value = raw.trim();
  let lowConfidence = false;
  if (/\?\s*$/.test(value)) {
    lowConfidence = true;
    value = value.replace(/\s*\?\s*$/, "").trim();
  }
  return { value, lowConfidence };
}

export function parseInvoice(text: string): ParsedInvoice {
  const values = Object.fromEntries(INVOICE_FIELDS.map((id) => [id, ""])) as Record<InvoiceFieldId, string>;
  const flagged = Object.fromEntries(INVOICE_FIELDS.map((id) => [id, false])) as Record<InvoiceFieldId, boolean>;
  const lines: InvoiceLine[] = [];
  let recognised = false;

  const rows = text.split(/\r?\n/);
  for (const row of rows) {
    const line = row.trim();
    if (!line) continue;

    const item = /^(?:item|line\s*item|detail|line)\s*:\s*(.*)$/i.exec(line);
    if (item) {
      recognised = true;
      const parts = item[1].split("|").map((part) => part.trim());
      if (parts.length >= 4) {
        lines.push({ description: parts[0], quantity: parts[1], unit_price: parts[2], amount: parts[3] });
      } else if (parts.length === 3) {
        lines.push({ description: parts[0], quantity: parts[1], unit_price: "", amount: parts[2] });
      } else if (parts[0]) {
        lines.push({ description: parts[0], quantity: "", unit_price: "", amount: "" });
      }
      continue;
    }

    for (const [id, pattern] of LABELS) {
      const match = pattern.exec(line);
      if (!match) continue;
      recognised = true;
      const { value, lowConfidence } = readValue(match[1]);
      values[id] = value;
      if (lowConfidence) flagged[id] = true;
      break;
    }
  }

  // A field left empty is flagged for the visitor to check or fill in.
  for (const id of INVOICE_FIELDS) {
    if (!values[id]) flagged[id] = true;
  }

  return { values, flagged, lines, recognised };
}

export function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/[^0-9.,\-]/g, "").trim();
  if (!cleaned) return null;
  // 1,234.56 (comma thousands) or 1.234,56 (dot thousands, comma decimal) or 1234,56
  let normal = cleaned;
  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  if (lastComma > lastDot) {
    normal = cleaned.replace(/\./g, "").replace(",", ".");
  } else {
    normal = cleaned.replace(/,/g, "");
  }
  const value = Number(normal);
  return Number.isFinite(value) ? value : null;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function money(value: number): string {
  return value.toFixed(2);
}

export function checkTotals(values: Record<InvoiceFieldId, string>): TotalsVerdict {
  const subtotal = parseAmount(values.subtotal);
  const tax = parseAmount(values.tax);
  const total = parseAmount(values.total);
  if (subtotal === null || tax === null || total === null) return { kind: "incomplete" };
  const expected = roundMoney(subtotal + tax);
  const diff = roundMoney(Math.abs(total - expected));
  if (diff < 0.005) return { kind: "match", expected };
  return { kind: "mismatch", expected, diff };
}

/** One CSV row per line item; header fields repeat on each row. No line items: one row with the header fields only. */
export function csvRows(values: Record<InvoiceFieldId, string>, lines: InvoiceLine[]): CsvRow[] {
  const head: Record<string, string> = {
    vendor: values.vendor,
    invoice_number: values.invoice_number,
    invoice_date: values.invoice_date,
    due_date: values.due_date,
    currency: values.currency,
    subtotal: values.subtotal,
    tax: values.tax,
    total: values.total,
  };
  if (lines.length === 0) {
    return [{ ...head, line_description: "", line_quantity: "", line_unit_price: "", line_amount: "" }];
  }
  return lines.map((line) => ({
    ...head,
    line_description: line.description,
    line_quantity: line.quantity,
    line_unit_price: line.unit_price,
    line_amount: line.amount,
  }));
}

export function csvCell(value: string): string {
  if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function toCsv(rows: CsvRow[]): string {
  const header = CSV_COLUMNS.join(",");
  const body = rows.map((row) => CSV_COLUMNS.map((column) => csvCell(row[column] ?? "")).join(","));
  return [header, ...body].join("\r\n") + "\r\n";
}

// ---- PDF text layer (in-browser, no dependency) ----

const utf8 = new TextDecoder("utf-8");
const latin1 = new TextDecoder("latin1");

async function inflate(bytes: Uint8Array, raw: boolean): Promise<Uint8Array | null> {
  const Stream = (globalThis as unknown as { DecompressionStream?: typeof DecompressionStream }).DecompressionStream;
  if (!Stream) return null;
  try {
    const stream = new Blob([bytes as unknown as BlobPart]).stream().pipeThrough(new Stream(raw ? "deflate-raw" : "deflate"));
    const buffer = await new Response(stream).arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

function decodePdfString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    i += 1;
    if (next === undefined) break;
    if (next === "n") out += "\n";
    else if (next === "r") out += "\r";
    else if (next === "t") out += "\t";
    else if (next === "b") out += "\b";
    else if (next === "f") out += "\f";
    else if (next === "(" || next === ")" || next === "\\") out += next;
    else if (next === "\n") out += "";
    else if (next === "\r") {
      if (raw[i + 1] === "\n") i += 1;
    } else if (/[0-7]/.test(next)) {
      let oct = next;
      while (oct.length < 3 && /[0-7]/.test(raw[i + 1] ?? "")) {
        oct += raw[i + 1];
        i += 1;
      }
      out += String.fromCharCode(parseInt(oct, 8));
    } else out += next;
  }
  return out;
}

function textFromContent(content: string): string {
  let out = "";
  const tokens = /\((?:\\.|[^\\()])*\)\s*(?:Tj|'|")|\[(?:[^\]]*)\]\s*TJ|<([0-9A-Fa-f\s]+)>\s*Tj|(T\*|Td|TD|ET)/g;
  let match: RegExpExecArray | null;
  while ((match = tokens.exec(content)) !== null) {
    if (match[1]) {
      out += "\n";
      continue;
    }
    if (match[2]) {
      const hex = match[2].replace(/\s+/g, "");
      let decoded = "";
      for (let i = 0; i + 1 < hex.length; i += 2) decoded += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
      out += decoded;
      continue;
    }
    const chunk = match[0];
    if (chunk.startsWith("[")) {
      const strings = chunk.match(/\((?:\\.|[^\\()])*\)/g) ?? [];
      for (const s of strings) out += decodePdfString(s.slice(1, -1));
    } else if (chunk.startsWith("(")) {
      const inner = chunk.slice(1, chunk.lastIndexOf(")"));
      out += decodePdfString(inner);
      if (/\s(?:'|")\s*$/.test(chunk)) out += "\n";
    }
  }
  return out;
}

/** Extract the text layer from a PDF's uncompressed or Flate-compressed content streams. */
export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const head = latin1.decode(bytes.subarray(0, 8));
  if (!head.startsWith("%PDF")) throw new Error("not-pdf");
  const whole = latin1.decode(bytes);
  const parts: string[] = [];
  const streamRe = /stream\r?\n?/g;
  let match: RegExpExecArray | null;
  while ((match = streamRe.exec(whole)) !== null) {
    const start = match.index + match[0].length;
    const end = whole.indexOf("endstream", start);
    if (end < 0) break;
    const slice = bytes.subarray(start, end);
    const dictStart = Math.max(0, whole.lastIndexOf("<<", match.index) - 0);
    const dict = whole.slice(dictStart, match.index);
    let content: string | null = null;
    if (/FlateDecode/.test(dict)) {
      const inflated = (await inflate(slice, false)) ?? (await inflate(slice, true));
      if (inflated) content = latin1.decode(inflated);
    } else if (!/\/Image|\/DCTDecode|\/JPXDecode/.test(dict)) {
      content = latin1.decode(slice);
    }
    if (content && /(?:Tj|TJ)/.test(content)) {
      const text = textFromContent(content);
      if (text.trim()) parts.push(text);
    }
    streamRe.lastIndex = end;
  }
  return parts.join("\n").replace(/\n{2,}/g, "\n").trim();
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function decodeBase64Text(base64: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return utf8.decode(bytes);
}
