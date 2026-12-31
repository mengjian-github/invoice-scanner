// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.

/** Every string the site's code uses, in the primary language. */
const primary = {
  // Chrome
  skipLink: "Skip to content",
  siteNavLabel: "Main",
  siteMenu: "Menu",
  siteBrandHome: "Invoice Scanner home",
  footerNote: "Invoices are read in your browser. No file is uploaded.",
  footerContact: "Contact",
  footerLegal: "Legal",
  footerTools: "Tools",
  footerGuides: "Guides",
  faqTitle: "Questions",

  // Workbench: inputs
  toolFileLabel: "Invoice file (PDF, JPG or PNG)",
  toolFileHint: "PDF, JPG or PNG, up to 20 MB. Read on this device.",
  toolChooseFile: "Choose invoice file",
  toolDropHere: "Drop the invoice here, or choose a file",
  toolTextLabel: "Recognised invoice text",
  toolTextHint: "One labelled line per field, then one “Item: description | quantity | unit price | amount” line per row.",
  toolTextPlaceholder: "Vendor: Northline Office Supply\nInvoice number: 00417\nInvoice date: 2026-03-04\nDue date: 2026-04-03\nCurrency: USD\nSubtotal: 1240.00\nTax: 99.20\nTotal: 1339.20\nItem: A4 copy paper, box of 5 | 4 | 38.00 | 152.00",
  toolFileReady: "{name} · {size}",
  toolRemoveFile: "Remove file",
  toolStartNotReady: "Add an invoice or paste its text",
  toolStartRead: "Read the invoice",
  toolStartAgain: "Read again",
  toolWorking: "Reading invoice…",
  toolStatusIdle: "Add an invoice file or paste its recognised text, then press Read the invoice.",
  toolStatusFile: "{name} is ready to read.",
  toolStatusWorking: "Reading {name}…",
  toolStatusResult: "{rows} data rows · {columns} columns. {verdict}",
  toolStatusReadyText: "Reading the text above.",

  // Workbench: errors
  toolErrorUnsupported: "{name} is not supported. Use a PDF, JPG or PNG invoice.",
  toolErrorTooLarge: "{name} is over 20 MB. Use a smaller file or paste the recognised text instead.",
  toolErrorNoText: "No text layer was found in {name}. Paste the recognised invoice text in the box instead.",
  toolErrorRead: "{name} could not be read. Check that it is a complete PDF, or paste the recognised text instead.",
  toolErrorEmpty: "Add an invoice file or paste its text first.",
  toolErrorNotInvoice: "No invoice fields were recognised in this text. Labels like “Vendor:” and “Total:” are needed.",

  // Workbench: fields and result
  toolFieldsTitle: "Fields",
  toolFieldVendor: "Vendor",
  toolFieldInvoiceNumber: "Invoice number",
  toolFieldInvoiceDate: "Invoice date",
  toolFieldDueDate: "Due date",
  toolFieldCurrency: "Currency",
  toolFieldSubtotal: "Subtotal",
  toolFieldTax: "Tax",
  toolFieldTotal: "Total",
  toolFlag: "Check this field",
  toolItemsTitle: "Line items",
  toolItemDescription: "Description",
  toolItemQuantity: "Qty",
  toolItemUnitPrice: "Unit price",
  toolItemAmount: "Amount",
  toolNoItems: "No line items were read. Add one “Item:” line to the text box and read again.",
  toolAddItem: "Add line item",
  toolRemoveItem: "Remove line item",
  toolVerdictMatch: "Subtotal {subtotal} + tax {tax} matches the total {total}.",
  toolVerdictMismatch: "Subtotal {subtotal} + tax {tax} does not match the total {total}. Off by {diff}.",
  toolVerdictIncomplete: "Enter a subtotal, a tax amount and a total to check the arithmetic.",
  toolColumnMapTitle: "CSV columns",
  toolColumnMapNote: "{rows} data rows · {columns} columns",
  toolDownloadCsv: "Download CSV",
  toolReset: "Start over",
  toolTextPrepared: "The text below is what this browser read from {name}. Check it before reading the fields.",
  toolSampleAction: "Try a sample invoice",
  toolSampleLabel: "Sample invoice, read by the tool",
  toolUndo: "Undo",
  toolEditText: "Edit text",
  toolPrivacyLine: "Files stay on this device; nothing is uploaded.",
  toolOutputTitle: "Result",
  toolResultEmpty: "Fields and the totals check appear here once the invoice is read.",

  // Contact form
  contactName: "Your name",
  contactEmail: "Your email",
  contactMessage: "Message",
  contactMessagePlaceholder: "What are you writing about?",
  contactSend: "Send message",
  contactSending: "Sending…",
  contactSent: "Thanks — your message was stored. We reply to the email you gave.",
  contactFailed: "The message could not be stored just now. Please try again in a moment.",
  contactInvalid: "Add your email address and a message before sending.",
  contactEmailLabel: "Email address for the reply",
};

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). */
const translations: Record<string, Partial<UiStrings>> = {};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
