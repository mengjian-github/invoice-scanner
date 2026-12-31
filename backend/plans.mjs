// Pricing contract for Invoice Scanner (content of pricing.md, contract_version monetization/1.3).
// One product per tier and period; every price is USD.

export const PRICING = {
  model: "paid_product",
  currency: "usd",
  entryOffer: {
    id: "pro-monthly-intro",
    tierId: "pro-monthly",
    label: "Pro $4 first month, then $9/month",
  },
  tiers: [
    {
      id: "free",
      name: "Free",
      price: 0,
      period: "forever",
      interval: null,
      limits: { invoicesPerBatch: 1, batchesPerMonth: 0, invoicesPerMonth: 0, duplicateChecksPerMonth: 0, mergedExportsPerMonth: 0 },
      entitlements: [
        "One invoice at a time, read in your browser",
        "Eight editable fields and line items",
        "Totals check before download",
        "CSV export, no account or signup",
      ],
    },
    {
      id: "pro-monthly",
      name: "Pro",
      price: 9,
      introPrice: 4,
      period: "month",
      interval: "month",
      limits: { maxFilesPerBatch: 50, invoicesPerMonth: 250, duplicateChecksPerMonth: 250, mergedExportsPerMonth: 250 },
      entitlements: [
        "250 batch invoices a month, batches up to 50 files",
        "250 duplicate invoice checks a month",
        "250 merged Excel exports a month",
        "Merged workbook across the whole batch",
      ],
    },
    {
      id: "pro-yearly",
      name: "Pro",
      price: 85,
      monthlyEquivalent: 7.08,
      period: "year",
      interval: "year",
      limits: { maxFilesPerBatch: 50, invoicesPerMonth: 250, duplicateChecksPerMonth: 250, mergedExportsPerMonth: 250 },
      entitlements: [
        "250 batch invoices a month, batches up to 50 files",
        "250 duplicate invoice checks a month",
        "250 merged Excel exports a month",
        "Merged workbook across the whole batch",
      ],
    },
    {
      id: "studio-monthly",
      name: "Studio",
      price: 19,
      period: "month",
      interval: "month",
      limits: { maxFilesPerBatch: 100, invoicesPerMonth: 1000, duplicateChecksPerMonth: 1000, mergedExportsPerMonth: 1000 },
      entitlements: [
        "1000 batch invoices a month, batches up to 100 files",
        "1000 duplicate invoice checks a month",
        "1000 merged Excel exports a month",
        "Merged workbook across the whole batch",
      ],
    },
    {
      id: "studio-yearly",
      name: "Studio",
      price: 180,
      monthlyEquivalent: 15,
      period: "year",
      interval: "year",
      limits: { maxFilesPerBatch: 100, invoicesPerMonth: 1000, duplicateChecksPerMonth: 1000, mergedExportsPerMonth: 1000 },
      entitlements: [
        "1000 batch invoices a month, batches up to 100 files",
        "1000 duplicate invoice checks a month",
        "1000 merged Excel exports a month",
        "Merged workbook across the whole batch",
      ],
    },
  ],
};

export function findTier(id) {
  return PRICING.tiers.find((tier) => tier.id === id) || null;
}

export function paidTiers() {
  return PRICING.tiers.filter((tier) => tier.price > 0);
}

export const PRICING_PLANS = PRICING.tiers;
export const PAID_TIERS = PRICING.tiers.filter((tier) => tier.price > 0);

// The entry offer lives in the pricing contract; never type a price elsewhere.
export function entryOffer() {
  const tier = findTier(PRICING.entryOffer.tierId);
  const intro = tier?.introPrice ?? tier?.price ?? 0;
  const regular = tier?.price ?? 0;
  return {
    id: PRICING.entryOffer.id,
    tierId: PRICING.entryOffer.tierId,
    label: PRICING.entryOffer.label,
    button: `Start Pro for $${intro}`,
    terms: `$${intro} first month, then $${regular}/month. Cancel anytime.`,
    href: `/api/pay/checkout?plan=${encodeURIComponent(PRICING.entryOffer.tierId)}&offer=${encodeURIComponent(PRICING.entryOffer.id)}`,
  };
}

// First charge in cents for a tier (intro price when the tier carries one).
export function tierPriceCents(tier) {
  const amount = tier && tier.introPrice != null ? tier.introPrice : tier?.price ?? 0;
  return Math.round(Number(amount) * 100);
}

export function limitForTier(id, key) {
  const tier = findTier(id) || findTier("free");
  return Number(tier?.limits?.[key] ?? 0);
}

// Map a paid tier id to its entitlement tier (pro / studio) for feature limits.
export function planFamily(tierId) {
  if (!tierId || tierId === "free") return "free";
  if (tierId.startsWith("studio")) return "studio";
  if (tierId.startsWith("pro")) return "pro";
  return "free";
}
