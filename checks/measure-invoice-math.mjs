// Independent measurement of the invoice scanner's result on an unseen invoice.
// Runs against the deployed site (SHIPSITE_URL): fills the text input, runs the
// tool, then recomputes the arithmetic from the rendered line items and fields
// and checks the downloaded CSV against the same numbers.
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = (process.env.SHIPSITE_URL || "").replace(/\/$/, "");
if (!BASE) {
  console.error("SHIPSITE_URL is not set");
  process.exit(1);
}

const INVOICE = [
  "Vendor: Cedarline Supply",
  "Invoice Number: CS-77410",
  "Invoice Date: 2025-02-03",
  "Due Date: 2025-03-05",
  "Currency: USD",
  "Item: Copper fittings | 4 | 12.50 | 50.00",
  "Item: Pipe sealant | 2 | 8.25 | 16.50",
  "Item: Delivery charge | 1 | 9.75 | 9.75",
  "Subtotal: 76.25",
  "Tax: 6.10",
  "Total: 82.35",
].join("\n");

const EXPECT = { lines: [50, 16.5, 9.75], subtotal: 76.25, tax: 6.1, total: 82.35 };

const measures = [];
const record = (name, ok, value, unit, detail) => {
  measures.push({ name, ok, value, unit, detail });
  console.log(`MEASURE ${JSON.stringify({ name, ok, value, unit, detail })}`);
};
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const num = (s) => Number(String(s).replace(/[^0-9.\-]/g, ""));

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await context.newPage();

try {
  await page.goto(BASE + "/", { waitUntil: "networkidle", timeout: 45000 });
  const textarea = page.locator('[data-tool-input="invoice-text"]').first();
  await textarea.fill(INVOICE);
  await page.locator("[data-tool-run]").first().click();
  await page.locator("[data-tool-output]").first().waitFor({ state: "visible", timeout: 15000 });

  const fields = {};
  for (const id of ["vendor", "invoice_number", "subtotal", "tax", "total"]) {
    fields[id] = await page.locator(`[data-field="${id}"]`).first().inputValue();
  }
  const lineAmounts = await page.evaluate(() =>
    Array.from(document.querySelectorAll("[data-line-item]")).map((li) => {
      const inputs = li.querySelectorAll("input");
      return inputs.length >= 4 ? inputs[3].value : "";
    }),
  );

  const lineSum = round2(lineAmounts.map(num).reduce((a, b) => a + b, 0));
  record(
    "line items sum to subtotal",
    lineAmounts.length === 3 && Math.abs(lineSum - num(fields.subtotal)) < 0.005,
    lineSum,
    "USD",
    `expected ${EXPECT.subtotal}, subtotal field ${fields.subtotal}`,
  );

  const computedTotal = round2(num(fields.subtotal) + num(fields.tax));
  record(
    "subtotal + tax equals total",
    Math.abs(computedTotal - num(fields.total)) < 0.005 && Math.abs(computedTotal - EXPECT.total) < 0.005,
    computedTotal,
    "USD",
    `expected ${EXPECT.total}, total field ${fields.total}`,
  );

  record(
    "vendor and number read from unseen text",
    fields.vendor === "Cedarline Supply" && fields.invoice_number === "CS-77410",
    true,
    "",
    `${fields.vendor} / ${fields.invoice_number}`,
  );

  // The verdict must follow an edit to the total (changed control in the result).
  const before = (await page.locator("[data-tool-output]").first().innerText()).trim();
  await page.locator('[data-field="total"]').first().fill("83.00");
  await page.waitForTimeout(150);
  const after = (await page.locator("[data-tool-output]").first().innerText()).trim();
  record(
    "total verdict follows an edited total",
    before !== after && after.includes("82.35"),
    after.slice(0, 80),
    "",
    `before: ${before.slice(0, 60)}`,
  );

  // Restore and open the CSV download, check bytes and values against the input.
  await page.locator('[data-field="total"]').first().fill("82.35");
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 15000 }),
    page.locator("[data-tool-download]").first().click(),
  ]);
  const file = await download.path();
  const csv = fs.readFileSync(file, "utf8");
  const rows = csv.trim().split(/\r?\n/);
  const header = rows[0].split(",");
  const cols = ["vendor", "invoice_number", "invoice_date", "due_date", "currency", "subtotal", "tax", "total", "line_description", "line_quantity", "line_unit_price", "line_amount"];
  record(
    "CSV header carries the documented columns",
    cols.every((c, i) => header[i] === c) && header.length === cols.length,
    header.length,
    "columns",
    header.join(","),
  );
  const body = rows.slice(1);
  const cell = (row, name) => row[cols.indexOf(name)];
  const parsed = body.map((r) => r.split(","));
  const okRows =
    body.length === 3 &&
    parsed.every((r) => cell(r, "vendor") === "Cedarline Supply" && cell(r, "invoice_number") === "CS-77410") &&
    parsed.some((r) => cell(r, "line_amount") === "16.50") &&
    parsed.every((r) => cell(r, "total") === "82.35");
  record("CSV rows repeat header fields and carry each line", okRows, body.length, "rows", body[0] ?? "");
} catch (err) {
  record("measure script completed", false, 0, "", String(err && err.message ? err.message : err).slice(0, 160));
} finally {
  await browser.close();
}

process.exit(measures.every((m) => m.ok) ? 0 : 1);
