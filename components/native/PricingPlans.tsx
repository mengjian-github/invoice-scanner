"use client";

import { useState } from "react";
import { siteConfig } from "../../lib/site-config";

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

export function PricingPlans() {
  const [period, setPeriod] = useState<"monthly" | "yearly">("monthly");
  const plans = period === "monthly" ? MONTHLY : YEARLY;
  const salesOpen = siteConfig.publicSalesAllowed !== false;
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
      <div className="ss-plans">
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
                {plan.id === "free" ? "Start free" : `Choose ${plan.name}`}
              </a>
            ) : plan.id === "free" ? (
              <a className="ss-secondary ss-plan-cta" href="/#tool">Scan one invoice free</a>
            ) : null}
            {plan.note ? <p className="ss-plan-note">{plan.note}</p> : null}
          </article>
        ))}
      </div>
    </div>
  );
}
