// Sample invoice texts the scanner demo can load on request. Kept in the
// site's own tree (never taken from a customer's file): the visitor presses
// "Try this sample" and the real tool parses the text.

export type InvoiceSample = { id: string; label: string; text: string };

export const SAMPLE_INVOICES: InvoiceSample[] = [
  {
    id: "sample-harbour",
    label: "Sample supplier invoice",
    text: [
      "HARBOUR LIGHTING SUPPLY LTD",
      "Unit 4, Quay Works, Bristol BS1 6TR",
      "",
      "INVOICE",
      "Invoice number: INV-20417",
      "Invoice date: 2025-11-04",
      "Due date: 2025-12-04",
      "",
      "Bill to: Northgate Studio Ltd",
      "",
      "Description                     Qty    Unit price    Amount",
      "Pendant shade, brass 300mm        6       48.00      288.00",
      "LED bulb, warm white 8W          24        3.50       84.00",
      "Ceiling rose, matte black         6        9.00       54.00",
      "Cable, braided 3m                12        6.25       75.00",
      "",
      "Subtotal                                            501.00",
      "VAT (20%)                                           100.20",
      "Total due                                           601.20",
      "Currency: GBP",
    ].join("\n"),
  },
  {
    id: "sample-ridgeway",
    label: "Sample service invoice",
    text: [
      "RIDGEWAY ACCOUNTING SERVICES",
      "12 Market Street, Leeds LS1 5DL",
      "",
      "INVOICE",
      "Invoice No: RA-0093",
      "Date: 2026-01-12",
      "Payment due: 2026-02-11",
      "",
      "Description                     Qty    Unit price    Amount",
      "Monthly bookkeeping              1      180.00      180.00",
      "VAT return preparation           1       95.00       95.00",
      "Payroll, 4 employees             4       15.00       60.00",
      "",
      "Subtotal                                            335.00",
      "Tax                                                 67.00",
      "Total                                               402.00",
      "Currency: GBP",
    ].join("\n"),
  },
];
