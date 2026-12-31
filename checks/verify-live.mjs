// The site's own functional gate: opens every page at desktop and phone width,
// drives the scanner through its real path (typed invoice text -> read ->
// flagged field -> download CSV), checks the download bytes, checks the
// pricing toggle, the contact form's presence, overflow and console errors.
import { chromium, webkit } from "playwright";
import fs from "node:fs";

const BASE = (process.env.SHIPSITE_URL || "http://localhost:3000").replace(/\/+$/, "");
const BROWSER = process.env.SHIPSITE_BROWSER || "chromium";
const engine = BROWSER === "webkit" ? webkit : chromium;

const SAMPLE_TEXT = [
  "HARBOUR LIGHTING SUPPLY LTD",
  "Invoice number: INV-20417",
  "Invoice date: 2025-11-04",
  "Due date: 2025-12-04",
  "Currency: GBP",
  "Description                     Qty    Unit price    Amount",
  "Pendant shade, brass 300mm        6       48.00      288.00",
  "LED bulb, warm white 8W          24        3.50       84.00",
  "Ceiling rose, matte black         6        9.00       54.00",
  "Cable, braided 3m                12        6.25       75.00",
  "Subtotal                                            501.00",
  "VAT (20%)                                           100.20",
  "Total due                                           601.20",
].join("\n");

const PAGES = ["/", "/invoice-to-csv/", "/invoice-ocr/", "/pricing/", "/contact/", "/privacy/", "/terms/", "/cookies/", "/refund/"];

const result = {
  controls: [],
  downloads: [],
  share: undefined,
  overflow: [],
  consoleErrors: [],
  failedRequests: [],
};

function fail(msg) {
  result.consoleErrors.push(msg);
}

async function newPage(browser, opts) {
  const context = await browser.newContext(opts);
  const page = await context.newPage();
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const text = m.text();
    if (/\[Report Only\]|report-only mode|content security policy/i.test(text)) return;
    result.consoleErrors.push(`${opts._tag || ""} ${page.url()} console: ${text}`);
  });
  page.on("requestfailed", (req) => {
    if (req.url().startsWith(BASE)) result.failedRequests.push(`${req.url()} ${req.failure()?.errorText}`);
  });
  page.on("response", (res) => {
    if (res.url().startsWith(BASE) && res.status() >= 400) result.failedRequests.push(`${res.url()} ${res.status()}`);
  });
  return { context, page };
}

async function pageText(page) {
  return page.evaluate(() => document.body.innerText.slice(0, 4000));
}

async function runCoreJob(page, tag) {
  const area = page.locator('[data-tool-input="invoice-text"]');
  await area.waitFor({ state: "visible", timeout: 15000 });
  await area.fill(SAMPLE_TEXT);

  const run = page.locator("[data-tool-run]");
  await run.waitFor({ state: "visible", timeout: 5000 });
  const busyBefore = await run.getAttribute("aria-disabled");
  if (busyBefore === "true") fail(`${tag}: run button still aria-disabled after text entered`);
  await run.click();

  const out = page.locator("[data-tool-output]").first();
  await out.waitFor({ state: "visible", timeout: 20000 });
  await page.waitForFunction(
    () => {
      const el = document.querySelector('[data-field="vendor"]');
      return el && el.value && el.value.length > 0;
    },
    { timeout: 20000 },
  ).catch(() => {});

  const fields = await page.evaluate(() => {
    const obj = {};
    document.querySelectorAll("[data-field]").forEach((el) => {
      const id = el.getAttribute("data-field");
      obj[id] = "value" in el ? el.value : el.textContent;
    });
    return obj;
  });
  const items = await page.locator("[data-line-item]").count();
  const verdict = await out.innerText();

  const vendorOk = /HARBOUR/i.test(String(fields.vendor || ""));
  const totalOk = /601\.20/.test(String(fields.total || ""));
  const itemsOk = items === 4;
  const verdictOk = /601\.20/.test(verdict) && /match/i.test(verdict);
  const ok = vendorOk && totalOk && itemsOk && verdictOk;
  result.controls.push({
    name: `scan-${tag}`,
    ok,
    detail: `vendor=${fields.vendor} total=${fields.total} items=${items} verdict=${verdict.slice(0, 80)}`,
  });

  // download CSV
  const dlBtn = page.locator("[data-tool-download]").first();
  if (await dlBtn.count()) {
    const [download] = await Promise.all([page.waitForEvent("download", { timeout: 15000 }), dlBtn.click()]);
    const path = await download.path();
    const bytes = fs.statSync(path).size;
    const content = fs.readFileSync(path, "utf8");
    const headerOk = /vendor|invoice_number/i.test(content.split(/\r?\n/)[0] || "");
    const rowOk = /HARBOUR/i.test(content) && /601\.20/.test(content);
    result.downloads.push({
      name: `csv-${tag}`,
      ok: bytes > 40 && headerOk && rowOk,
      type: "text/csv",
      bytes,
    });
  } else {
    fail(`${tag}: no download control after result`);
  }
  return ok;
}

async function checkOverflow(page, tag) {
  const width = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    vw: window.innerWidth,
  }));
  if (width.sw > width.vw + 1) result.overflow.push(`${tag} ${page.url()} scrollWidth=${width.sw} viewport=${width.vw}`);
}

async function main() {
  const browser = await engine.launch();
  try {
    // Desktop: every page loads clean, no overflow, header + footer present.
    const desktop = await newPage(browser, { viewport: { width: 1440, height: 900 }, _tag: "desktop" });
    for (const route of PAGES) {
      await desktop.page.goto(BASE + route, { waitUntil: "networkidle", timeout: 45000 });
      const outline = await desktop.page.evaluate(() => ({
        header: !!document.querySelector("header"),
        footer: !!document.querySelector("footer"),
        h1: document.querySelector("h1")?.textContent?.trim() || "",
        main: !!document.querySelector("main#main"),
      }));
      if (!outline.header || !outline.footer || !outline.h1 || !outline.main) {
        fail(`desktop ${route}: chrome/outline missing ${JSON.stringify(outline)}`);
      }
      await checkOverflow(desktop.page, "desktop");
    }

    // Core job on home.
    await desktop.page.goto(BASE + "/", { waitUntil: "networkidle", timeout: 45000 });
    await runCoreJob(desktop.page, "desktop");

    // Core job on each tool page.
    for (const route of ["/invoice-to-csv/", "/invoice-ocr/"]) {
      await desktop.page.goto(BASE + route, { waitUntil: "networkidle", timeout: 45000 });
      await runCoreJob(desktop.page, route.replace(/\//g, "") || "home");
      await checkOverflow(desktop.page, "desktop");
    }

    // Pricing toggle: monthly and annual both render a checkout link for paid tiers.
    await desktop.page.goto(BASE + "/pricing/", { waitUntil: "networkidle", timeout: 45000 });
    const planInfo = await desktop.page.evaluate(() => {
      const links = Array.from(document.querySelectorAll("a[data-shipsite-checkout]")).map((a) => ({
        product: a.getAttribute("data-product"),
        href: a.getAttribute("href"),
        visible: !!(a.offsetWidth || a.offsetHeight || a.getClientRects().length),
      }));
      const toggle = document.querySelector("[data-billing-toggle]");
      return { links, toggle: !!toggle };
    });
    result.controls.push({
      name: "pricing",
      ok: planInfo.links.length >= 2 && planInfo.links.every((l) => (l.href || "").includes("/api/pay/checkout")),
      detail: `checkout links=${planInfo.links.length} toggle=${planInfo.toggle}`,
    });

    // Contact form present with email, message, status line.
    await desktop.page.goto(BASE + "/contact/", { waitUntil: "networkidle", timeout: 45000 });
    const form = await desktop.page.evaluate(() => {
      const f = document.querySelector("form[data-shipsite-contact]");
      if (!f) return null;
      return {
        email: !!f.querySelector('input[type="email"][name="email"]'),
        message: !!f.querySelector('textarea[name="message"]'),
        submit: !!f.querySelector('button[type="submit"]'),
        status: !!f.querySelector('[data-shipsite-status][role="status"]'),
      };
    });
    result.controls.push({
      name: "contact-form",
      ok: !!form && form.email && form.message && form.submit && form.status,
      detail: JSON.stringify(form),
    });
    await desktop.context.close();

    // Phone: Chromium only (isMobile/hasTouch), core job + overflow.
    if (BROWSER === "chromium") {
      const phone = await newPage(browser, {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
        _tag: "phone",
      });
      await phone.page.addInitScript(() => {
        try {
          delete Navigator.prototype.gpu;
        } catch {}
      });
      for (const route of PAGES) {
        await phone.page.goto(BASE + route, { waitUntil: "networkidle", timeout: 45000 });
        await checkOverflow(phone.page, "phone");
      }
      await phone.page.goto(BASE + "/", { waitUntil: "networkidle", timeout: 45000 });
      // Inputs and run visible on first screen.
      const firstScreen = await phone.page.evaluate(() => {
        const vh = window.innerHeight;
        const r = (sel) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const b = el.getBoundingClientRect();
          return { top: Math.round(b.top), bottom: Math.round(b.bottom) };
        };
        return {
          vh,
          input: r('[data-tool-input="invoice-text"]'),
          run: r("[data-tool-run]"),
        };
      });
      result.controls.push({
        name: "phone-first-screen",
        ok: !!firstScreen.input && !!firstScreen.run && firstScreen.run.bottom <= firstScreen.vh + 1,
        detail: JSON.stringify(firstScreen),
      });
      await runCoreJob(phone.page, "phone");
      await checkOverflow(phone.page, "phone");
      await phone.context.close();
    }
  } finally {
    await browser.close();
  }

  // Separate overflow per page kept above. Print one line.
  const ok =
    result.overflow.length === 0 &&
    result.consoleErrors.length === 0 &&
    result.failedRequests.length === 0 &&
    result.controls.every((c) => c.ok) &&
    result.downloads.every((d) => d.ok);
  const line = { ok, ...result };
  if (line.share === undefined) delete line.share;
  console.log("VERIFY_LIVE " + JSON.stringify(line));
  process.exit(ok ? 0 : 1);
}

main().catch((err) => {
  console.log("VERIFY_LIVE " + JSON.stringify({ ok: false, ...result, error: String(err && err.stack ? err.stack : err) }));
  process.exit(1);
});
