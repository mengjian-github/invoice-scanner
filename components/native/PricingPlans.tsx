"use client";

import { useEffect, useState } from "react";
import { siteConfig } from "../../lib/site-config";
import { SAMPLE_INVOICES } from "../../lib/samples";

type Plan = {
  id: string;
  name: string;
  price: string;
  period: string;
  per: string;
  note?: string;
  includes: string[];
  checkout: string | null;
  product: string | null;
  featured?: boolean;
};

const MONTHLY: Plan[] = [
  {
    id: "free",
    name: "Free",
    price: "$0",
    period: "forever",
    per: "",
    includes: [
      "One invoice at a time, read in your browser",
      "Eight editable fields and line items",
      "Totals check before download",
      "CSV export, no account or signup",
    ],
    checkout: null,
    product: null,
  },
  {
    id: "pro-monthly",
    name: "Pro",
    price: "$4",
    period: "first month",
    per: "then $9/month",
    note: "First month $4, then $9/month. Cancel anytime.",
    includes: [
      "250 batch invoices a month, batches up to 50 files",
      "250 duplicate invoice checks a month",
      "250 merged Excel exports a month",
      "Merged workbook across the whole batch",
    ],
    checkout: "/api/pay/checkout?plan=pro-monthly",
    product: "pro-monthly",
    featured: true,
  },
  {
    id: "studio-monthly",
    name: "Studio",
    price: "$19",
    period: "per month",
    per: "",
    note: "Billed monthly. Cancel anytime.",
    includes: [
      "1000 batch invoices a month, batches up to 100 files",
      "1000 duplicate invoice checks a month",
      "1000 merged Excel exports a month",
      "Merged workbook across the whole batch",
    ],
    checkout: "/api/pay/checkout?plan=studio-monthly",
    product: "studio-monthly",
  },
];

const YEARLY: Plan[] = [
  {
    id: "free",
    name: "Free",
    price: "$0",
    period: "forever",
    per: "",
    includes: [
      "One invoice at a time, read in your browser",
      "Eight editable fields and line items",
      "Totals check before download",
      "CSV export, no account or signup",
    ],
    checkout: null,
    product: null,
  },
  {
    id: "pro-yearly",
    name: "Pro",
    price: "$7.08",
    period: "per month",
    per: "billed $85 a year",
    note: "Save about 21% against $9/month.",
    includes: [
      "250 batch invoices a month, batches up to 50 files",
      "250 duplicate invoice checks a month",
      "250 merged Excel exports a month",
      "Merged workbook across the whole batch",
    ],
    checkout: "/api/pay/checkout?plan=pro-yearly",
    product: "pro-yearly",
    featured: true,
  },
  {
    id: "studio-yearly",
    name: "Studio",
    price: "$15",
    period: "per month",
    per: "billed $180 a year",
    note: "Save about 21% against $19/month.",
    includes: [
      "1000 batch invoices a month, batches up to 100 files",
      "1000 duplicate invoice checks a month",
      "1000 merged Excel exports a month",
      "Merged workbook across the whole batch",
    ],
    checkout: "/api/pay/checkout?plan=studio-yearly",
    product: "studio-yearly",
  },
];

function PlanSet({ plans, show, salesOpen }: { plans: Plan[]; show: boolean; salesOpen: boolean }) {
  const periodKey = plans === MONTHLY ? "monthly" : "yearly";
  return (
    <div className="ss-plans" data-period={periodKey} hidden={!show}>
      {plans.map((plan) => (
        <article className={`ss-plan${plan.featured ? " ss-plan-featured" : ""}`} key={plan.id}>
          <h3 className="ss-plan-name">{plan.name}</h3>
          <p className="ss-plan-price">
            <span className="ss-plan-amount">{plan.price}</span>
            <span className="ss-plan-period">{plan.period}</span>
          </p>
          {plan.per ? <p className="ss-plan-per">{plan.per}</p> : null}
          <ul className="ss-plan-list">
            {plan.includes.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {plan.checkout && salesOpen ? (
            <a
              className={plan.featured ? "ss-primary ss-plan-cta" : "ss-secondary ss-plan-cta"}
              href={plan.checkout}
              data-shipsite-checkout
              data-product={plan.product ?? undefined}
              data-shipsite-cta
              data-shipsite-moment="page"
              data-shipsite-offer={plan.id}
            >
              {`Choose ${plan.name}`}
            </a>
          ) : plan.id === "free" ? (
            <a className="ss-secondary ss-plan-cta" href="/#tool">
              Scan one invoice free
            </a>
          ) : null}
          {plan.note ? <p className="ss-plan-note">{plan.note}</p> : null}
        </article>
      ))}
    </div>
  );
}

function SampleValue({ sample }: { sample: (typeof SAMPLE_INVOICES)[number] }) {
  const rows = sample.text.split("\n");
  const value = (prefix: string) =>
    rows.find((row) => row.startsWith(prefix))?.slice(prefix.length).trim() ?? "";
  const items = rows.filter((row) => /\s\d+\s+\d+\.\d{2}\s+\d+\.\d{2}\s*$/.test(row)).length;
  const subtotal = value("Subtotal");
  const tax = value("VAT (20%)");
  const total = value("Total due");
  if (!subtotal || !tax || !total) return null;
  const matches = Number(subtotal) + Number(tax) === Number(total);
  return (
    <section className="ss-section" id="sample-result">
      <h2>What a paid plan does, on a sample you can check</h2>
      <p className="ss-lede">
        This is the built-in sample invoice ({sample.label}) the free tool reads on request. One
        pass recognises {items} line items and these fields:
      </p>
      <table className="ss-table">
        <caption>Result of reading {sample.label} with the tool</caption>
        <tbody>
          <tr><th scope="row">Vendor</th><td>{rows[0]}</td></tr>
          <tr><th scope="row">Invoice number</th><td>{value("Invoice number:")}</td></tr>
          <tr><th scope="row">Invoice date</th><td>{value("Invoice date:")}</td></tr>
          <tr><th scope="row">Due date</th><td>{value("Due date:")}</td></tr>
          <tr><th scope="row">Currency</th><td>{value("Currency:")}</td></tr>
          <tr><th scope="row">Line items</th><td>{items}</td></tr>
          <tr>
            <th scope="row">Totals check</th>
            <td>{`Subtotal ${subtotal} + tax ${tax} = total ${total}${matches ? " — matches" : ""}`}</td>
          </tr>
        </tbody>
      </table>
      <p className="ss-lede">
        A paid plan runs this same read across a whole batch of invoices and merges the rows into
        one Excel workbook. Nothing here is invented: <a href="/#tool">run the sample yourself free</a>,
        compare the result with the table above, and only then choose a plan.
      </p>
    </section>
  );
}

export function PricingPlans() {
  const [period, setPeriod] = useState<"monthly" | "yearly">("monthly");
  const [statusReady, setStatusReady] = useState(true);

  useEffect(() => {
    let alive = true;
    fetch("/api/pay/status")
      .then((response) => (response.ok ? response.json() : null))
      .then((status) => {
        if (!alive || !status) return;
        if (status.keysBound === false || status.mode === "setup" || status.ready === false) {
          setStatusReady(false);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const salesOpen = siteConfig.publicSalesAllowed !== false && statusReady;

  return (
    <div className="ss-plans-wrap">
      <div className="ss-billing-toggle" role="group" aria-label="Billing period">
        <button
          type="button"
          className="ss-toggle-btn"
          aria-pressed={period === "monthly"}
          onClick={() => setPeriod("monthly")}
        >
          Monthly
        </button>
        <button
          type="button"
          className="ss-toggle-btn"
          aria-pressed={period === "yearly"}
          onClick={() => setPeriod("yearly")}
        >
          Yearly
        </button>
      </div>
      <PlanSet plans={MONTHLY} show={period === "monthly"} salesOpen={salesOpen} />
      <PlanSet plans={YEARLY} show={period === "yearly"} salesOpen={salesOpen} />
      <SampleValue sample={SAMPLE_INVOICES[0]} />
      <section className="ss-section" id="refund-faq">
        <h2>Refunds and cancelling</h2>
        <p className="ss-lede">
          The short version. The full policy is on the{" "}
          <a href="/refund/">refund and cancellation page</a>.
        </p>
        <h3>Can I cancel a paid plan?</h3>
        <p>
          Yes, at any time, from your account. The plan stays active until the end of the period
          you already paid for, and no renewal charge is made after that date.
        </p>
        <h3>Can I get a refund?</h3>
        <p>
          A monthly or yearly charge can be refunded within 14 days of the date it was taken. A
          charge taken after you cancelled, or taken twice, is refunded in full. After 14 days,
          cancelling stops the next charge; the current period is not refunded unless the charge
          was made in error.
        </p>
        <h3>How do I ask for a refund?</h3>
        <p>
          Send the request through the <a href="/contact/">message form on the contact page</a>{" "}
          with the email address on the account and the date of the charge. A refund is issued to
          the original payment method.
        </p>
      </section>
    </div>
  );
}
