// Site API: contact form, site events, batch workspace, Stripe payments.
import { findTier, PAID_TIERS, PRICING_PLANS, entryOffer, tierPriceCents } from "./plans.mjs";

const PRICING_ENTRY_OFFER_ID = entryOffer().id;
import { handleShipsiteAuth } from "../lib/shipsite-auth.mjs";

const encoder = new TextEncoder();
const rateBuckets = new Map();

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

function html(body, status = 200) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Invoice Scanner</title><style>body{font-family:system-ui,sans-serif;background:#FFFBF4;color:#2a1118;margin:0;display:grid;place-items:center;min-height:100vh;padding:24px}p{max-width:44ch;line-height:1.5}a{color:#9C1236}</style></head><body><main>${body}</main></body></html>`, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function hex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomId(prefix, n = 12) {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return prefix + hex(bytes);
}

function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  let bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.start > windowMs) {
    bucket = { start: now, count: 0 };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets) if (now - v.start > windowMs) rateBuckets.delete(k);
  }
  return bucket.count <= limit;
}

function clientIp(request) {
  return request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

async function readJson(request, maxBytes = 512 * 1024) {
  const declared = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(declared) && declared > maxBytes) return { error: "payload_too_large", status: 413 };
  let raw;
  try { raw = await request.text(); } catch { return { error: "invalid_body", status: 400 }; }
  if (encoder.encode(raw).length > maxBytes) return { error: "payload_too_large", status: 413 };
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "invalid_json", status: 400 };
    return { value };
  } catch { return { error: "invalid_json", status: 400 }; }
}

function currentMonth(now = new Date()) {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

// ---- identity -------------------------------------------------------------

async function currentUser(request, env) {
  if (typeof env.DB === "undefined" || !env.DB) return null;
  try {
    const url = new URL(request.url);
    const meRequest = new Request(`${url.origin}/api/auth/me`, { method: "GET", headers: request.headers });
    const response = await handleShipsiteAuth(meRequest, env);
    if (!response || !response.ok) return null;
    const data = await response.json();
    if (!data || data.signedIn !== true) return null;
    const id = data.user?.id || data.user?.sub || data.email || data.user?.email;
    if (!id) return null;
    return { id: String(id), email: data.user?.email || data.email || null };
  } catch { return null; }
}

async function entitlementFor(env, user) {
  if (!env.DB || !user) return { plan: "free", tierId: "free", billingPeriod: null, status: "free" };
  try {
    const rows = [
      user.id ? await env.DB.prepare("SELECT tier_id,billing_period,status,current_period_end,order_id FROM shipsite_entitlements WHERE subject=?").bind(user.id).first() : null,
      user.email ? await env.DB.prepare("SELECT tier_id,billing_period,status,current_period_end,order_id FROM shipsite_entitlements WHERE email=?").bind(user.email).first() : null,
    ].filter(Boolean);
    const active = rows.find((row) => !/^(canceled|refunded|inactive|expired)$/i.test(String(row.status || "active"))) || null;
    if (!active) return { plan: "free", tierId: "free", billingPeriod: null, status: "free" };
    const tier = findTier(active.tier_id);
    const family = tier ? tier.family || String(active.tier_id).split("-")[0] : "free";
    return { plan: family, tierId: active.tier_id, billingPeriod: active.billing_period, status: active.status, orderId: active.order_id || null };
  } catch { return { plan: "free", tierId: "free", billingPeriod: null, status: "free" }; }
}

// Server-only post-payment use event (funnel step 8). Carries the same
// order_id digest (SHA-256 of the Stripe Checkout session id) as the
// purchase and checkout_started events, so a paid action is attributed to the
// purchase session that unlocked it. Only the paid batch path reaches this.
async function recordPaidTask(env, ent) {
  if (!env?.DB || !ent || ent.plan === "free") return;
  let orderDigest = null;
  let offerId = "";
  if (ent.orderId) {
    try {
      const ord = await env.DB.prepare("SELECT checkout_session_id,offer_id FROM shipsite_orders WHERE id=?").bind(ent.orderId).first();
      if (ord?.checkout_session_id) orderDigest = await orderIdDigest(ord.checkout_session_id);
      if (ord?.offer_id) offerId = cleanToken(ord.offer_id);
    } catch { /* attribution is best effort */ }
  }
  await recordServerEvent(env, "paid_task", {
    plan: ent.tierId,
    provider: "stripe",
    ...(orderDigest ? { order_id: orderDigest } : {}),
    ...(offerId ? { offer_id: offerId } : {}),
    ...(paymentEnv(env).mode === "test" ? { test: true } : {}),
  });
}

// ---- usage ----------------------------------------------------------------

async function usageRow(env, subject, month) {
  if (!env.DB) return { invoices: 0, duplicates: 0, exports: 0 };
  try {
    const row = await env.DB.prepare("SELECT invoices,duplicates,exports FROM shipsite_batch_usage WHERE subject=? AND month=?").bind(subject, month).first();
    return row || { invoices: 0, duplicates: 0, exports: 0 };
  } catch { return { invoices: 0, duplicates: 0, exports: 0 }; }
}

async function bumpUsage(env, subject, month, field, by) {
  const now = new Date().toISOString();
  const col = field === "duplicates" ? "duplicates" : field === "exports" ? "exports" : "invoices";
  await env.DB.prepare(
    `INSERT INTO shipsite_batch_usage (subject,month,invoices,duplicates,exports,updated_at) VALUES (?,?,?,?,?,?)
     ON CONFLICT(subject,month) DO UPDATE SET ${col} = ${col} + excluded.${col}, updated_at = excluded.updated_at`
  ).bind(subject, month, col === "invoices" ? by : 0, col === "duplicates" ? by : 0, col === "exports" ? by : 0, now).run();
}

// ---- contact & events -----------------------------------------------------

async function handleContact(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
  if (!rateLimit(`contact:${clientIp(request)}`, 5, 10 * 60 * 1000)) return json({ error: "rate_limited" }, 429);
  const parsed = await readJson(request);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const body = parsed.value;
  const email = typeof body.email === "string" ? body.email.trim().slice(0, 254) : "";
  const message = typeof body.message === "string" ? body.message.trim().slice(0, 5000) : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "invalid_email" }, 400);
  if (message.length < 2) return json({ error: "message_required" }, 400);
  const id = randomId("msg_", 8);
  const payload = {
    email,
    message,
    name: typeof body.name === "string" ? body.name.trim().slice(0, 120) : "",
    topic: typeof body.topic === "string" ? body.topic.trim().slice(0, 80) : "",
  };
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);
  try {
    await env.DB.prepare("INSERT INTO shipsite_contact_messages (id,path,payload,created_at) VALUES (?,?,?,?)")
      .bind(id, typeof body.path === "string" ? body.path.slice(0, 200) : "/contact/", JSON.stringify(payload), new Date().toISOString()).run();
    return json({ ok: true, id }, 201);
  } catch { return json({ error: "storage_failed" }, 503); }
}

// ---- site events ----------------------------------------------------------
// Measurement contract (owner-accounts.md "Events"): accepted browser events go
// to shipsite_events as evt_ + 16 lower hex; server-only events are written by
// this Worker as evs_ + 16 lower hex. Legacy shipsite_site_events rows stay
// untouched.
const SERVER_EVENT_NAMES = new Set([
  "purchase", "refund", "paid_task", "checkout_started",
  "checkout_completed", "checkout_error", "checkout_expired", "payment_failed",
]);
// Attribution values carried from the page through checkout metadata.
const EVENT_REF_RE = /^[0-9a-f]{16}$/;
const EVENT_TOKEN_RE = /^[a-z0-9][a-z0-9_.-]{0,39}$/;
const EVENT_MOMENTS = new Set(["wait", "limit", "result", "export", "return", "page"]);

function cleanToken(value) {
  return typeof value === "string" && EVENT_TOKEN_RE.test(value) ? value : "";
}

function cleanMoment(value) {
  return typeof value === "string" && EVENT_MOMENTS.has(value) ? value : "";
}

function cleanRef(value) {
  return typeof value === "string" && EVENT_REF_RE.test(value) ? value : "";
}

function eventAttribution(meta, fallbackOfferId) {
  const out = {};
  const offer = cleanToken(meta?.shipsite_offer) || cleanToken(fallbackOfferId);
  if (offer) out.offer_id = offer;
  const variant = cleanToken(meta?.shipsite_variant);
  if (variant) out.variant = variant;
  const moment = cleanMoment(meta?.shipsite_moment);
  if (moment) out.moment = moment;
  const ref = cleanRef(meta?.shipsite_ref);
  if (ref) out.ref = ref;
  return out;
}

function probeFlag(request) {
  const raw = request.headers.get("x-shipsite-probe");
  if (!raw) return {};
  const v = raw.trim().toLowerCase();
  return v === "0" || v === "false" ? {} : { probe: 1 };
}
// lib/site-config.json runtimePrivacy.analytics is "aggregate": never retain
// sid, attempt_id or a checkout reference in stored events.
const EVENTS_AGGREGATE_ONLY = true;

function eventHex(bytes) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return hex(buf);
}

async function orderIdDigest(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(String(value)));
  const bytes = new Uint8Array(digest);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function cleanEventProps(input, max = 16) {
  const out = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return out;
  for (const [key, value] of Object.entries(input)) {
    if (Object.keys(out).length >= max) break;
    if (!/^[a-z][a-z0-9_]{0,31}$/.test(key)) continue;
    if (typeof value === "string") out[key] = value.slice(0, 120);
    else if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
    else if (typeof value === "boolean") out[key] = value;
  }
  return out;
}

async function insertSiteEvent(env, { id, name, path, props, occurredAt, sid = null }) {
  if (!env?.DB) return false;
  try {
    await env.DB.prepare(
      "INSERT INTO shipsite_events (id,name,path,props,occurred_at,sid) VALUES (?,?,?,?,?,?)"
    ).bind(id, name, path, JSON.stringify(props).slice(0, 2000), occurredAt, sid).run();
    return true;
  } catch {
    return false;
  }
}

async function recordServerEvent(env, name, props, { path = "/", occurredAt } = {}) {
  const clean = cleanEventProps(props);
  if (env?.SHIPSITE_EVENT_VERSION && !clean.site_version_id) {
    clean.site_version_id = String(env.SHIPSITE_EVENT_VERSION).slice(0, 120);
  }
  return insertSiteEvent(env, {
    id: "evs_" + eventHex(8),
    name,
    path,
    props: clean,
    occurredAt: occurredAt || new Date().toISOString(),
    sid: null,
  });
}

async function handleSiteEvents(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
  if (!rateLimit(`events:${clientIp(request)}`, 200, 60 * 1000)) return json({ error: "rate_limited" }, 429);
  const parsed = await readJson(request, 64 * 1024);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const body = parsed.value;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) return json({ error: "name_required" }, 400);
  if (!/^[a-z][a-z0-9_]{1,39}$/.test(name)) return json({ error: "invalid_name" }, 400);
  if (SERVER_EVENT_NAMES.has(name)) return json({ error: "server_event_name" }, 400);
  const path = typeof body.path === "string" ? body.path.slice(0, 200) : "/";
  const rawProps = body.props && typeof body.props === "object" && !Array.isArray(body.props) ? { ...body.props } : {};
  // Never retain identifiers or checkout references in stored event props.
  delete rawProps.sid; delete rawProps.attempt_id; delete rawProps.checkout_ref;
  const props = cleanEventProps(rawProps);
  const occurredAt = new Date().toISOString();
  await insertSiteEvent(env, {
    id: "evt_" + eventHex(8),
    name,
    path,
    props,
    occurredAt,
    sid: EVENTS_AGGREGATE_ONLY ? null : (typeof body.sid === "string" ? body.sid.slice(0, 80) : null),
  });
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

// ---- batch ----------------------------------------------------------------

const FP_RE = /^[a-f0-9]{64}$/;

async function handleBatch(request, env, pathname) {
  const user = await currentUser(request, env);
  if (!user) return json({ error: "not_signed_in" }, 401);
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);
  const subject = user.id;
  const month = currentMonth();
  const ent = await entitlementFor(env, user);
  const limit = limitForTier(ent.tierId);
  const tier = findTier(ent.tierId);

  if (pathname === "/api/batch/usage" && request.method === "GET") {
    if (!rateLimit(`usage:${subject}`, 60, 60 * 1000)) return json({ error: "rate_limited" }, 429);
    const row = await usageRow(env, subject, month);
    return json({
      plan: ent.plan,
      tierId: ent.tierId,
      usedThisMonth: Number(row.invoices || 0),
      limit: limit.batchInvoices,
      maxFilesPerBatch: limit.maxFilesPerBatch,
      duplicatesUsed: Number(row.duplicates || 0),
      duplicatesLimit: limit.duplicateChecks,
      exportsUsed: Number(row.exports || 0),
      exportsLimit: limit.mergedExports,
    });
  }

  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: pathname === "/api/batch/usage" ? "GET" : "POST" });

  if (pathname === "/api/batch/process") {
    if (!rateLimit(`process:${subject}`, 20, 60 * 1000)) return json({ error: "rate_limited" }, 429);
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const { batchId, invoices } = parsed.value;
    if (typeof batchId !== "string" || !batchId.trim()) return json({ error: "batch_id_required" }, 400);
    if (!Array.isArray(invoices)) return json({ error: "invoices_required" }, 400);
    if (invoices.length > limit.maxFilesPerBatch) return json({ error: "too_many_files", max: limit.maxFilesPerBatch }, 400);
    if (invoices.length === 0) return json({ error: "invoices_required" }, 400);
    for (const inv of invoices) {
      if (!inv || typeof inv !== "object" || !FP_RE.test(String(inv.fingerprint || ""))) return json({ error: "invalid_fingerprint" }, 400);
    }
    // idempotency: repeated batchId returns the same accepted count without charging again
    const seen = await env.DB.prepare("SELECT invoice_count, fingerprint_count FROM shipsite_batches WHERE subject=? AND batch_id=? LIMIT 1").bind(subject, batchId).first();
    const row = await usageRow(env, subject, month);
    if (seen) {
      return json({ batchId, accepted: seen.invoice_count, usedThisMonth: Number(row.invoices || 0), limit: limit.batchInvoices });
    }
    if (Number(row.invoices || 0) + invoices.length > limit.batchInvoices) {
      return json({ error: "quota_exhausted", detail: "Batch allowance for this month is used up; the checked batch is kept.", usedThisMonth: Number(row.invoices || 0), limit: limit.batchInvoices }, 402);
    }
    const now = new Date().toISOString();
    const fingerprintHash = invoices.map((i) => String(i.fingerprint)).sort().join(",").slice(0, 4000);
    for (const inv of invoices) {
      const id = randomId("bat_", 8);
      await env.DB.prepare("INSERT INTO shipsite_batches (id,subject,batch_id,invoice_count,fingerprints,created_at) VALUES (?,?,?,?,?,?)")
        .bind(id, subject, batchId, 1, String(inv.fingerprint), now).run();
    }
    await bumpUsage(env, subject, month, "invoices", invoices.length);
    await recordPaidTask(env, ent);
    const updated = await usageRow(env, subject, month);
    return json({ batchId, accepted: invoices.length, usedThisMonth: Number(updated.invoices || 0), limit: limit.batchInvoices });
  }

  if (pathname === "/api/batch/duplicates") {
    if (!rateLimit(`dupes:${subject}`, 30, 60 * 1000)) return json({ error: "rate_limited" }, 429);
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const { batchId, fingerprints } = parsed.value;
    if (typeof batchId !== "string" || !batchId.trim()) return json({ error: "batch_id_required" }, 400);
    if (!Array.isArray(fingerprints) || fingerprints.length === 0) return json({ error: "fingerprints_required" }, 400);
    if (fingerprints.length > 100) return json({ error: "too_many_files", max: 100 }, 400);
    if (!fingerprints.every((fp) => FP_RE.test(String(fp)))) return json({ error: "invalid_fingerprint" }, 400);
    const row = await usageRow(env, subject, month);
    if (Number(row.duplicates || 0) + fingerprints.length > limit.duplicateChecks) {
      return json({ error: "quota_exhausted", usedThisMonth: Number(row.duplicates || 0), limit: limit.duplicateChecks }, 402);
    }
    const duplicates = [];
    for (const fp of fingerprints) {
      const hit = await env.DB.prepare("SELECT batch_id, created_at FROM shipsite_batches WHERE subject=? AND fingerprints=? AND batch_id<>? ORDER BY created_at ASC LIMIT 1").bind(subject, fp, batchId).first();
      if (hit) duplicates.push({ fingerprint: fp, firstBatchId: hit.batch_id, firstSeen: hit.created_at });
    }
    await bumpUsage(env, subject, month, "duplicates", fingerprints.length);
    return json({ batchId, duplicates });
  }

  if (pathname === "/api/batch/export") {
    if (!rateLimit(`export:${subject}`, 10, 60 * 1000)) return json({ error: "rate_limited" }, 429);
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const { batchIds, format } = parsed.value;
    if (!Array.isArray(batchIds) || batchIds.length === 0 || batchIds.length > 20) return json({ error: "batch_not_found" }, 404);
    if (!["xlsx", "json"].includes(format)) return json({ error: "invalid_format" }, 400);
    const row = await usageRow(env, subject, month);
    if (Number(row.exports || 0) + 1 > limit.mergedExports) return json({ error: "quota_exhausted", usedThisMonth: Number(row.exports || 0), limit: limit.mergedExports }, 402);
    const placeholders = batchIds.map(() => "?").join(",");
    const found = await env.DB.prepare(`SELECT batch_id, COUNT(*) AS n FROM shipsite_batches WHERE subject=? AND batch_id IN (${placeholders}) GROUP BY batch_id`).bind(subject, ...batchIds).all();
    const rows = found.results || [];
    if (rows.length !== new Set(batchIds).size) return json({ error: "batch_not_found" }, 404);
    const invoiceCount = rows.reduce((sum, r) => sum + Number(r.n || 0), 0);
    const jobId = randomId("exp_", 6);
    const manifest = { jobId, batchIds, format, invoiceCount, generatedAt: new Date().toISOString() };
    await env.DB.prepare("INSERT INTO shipsite_exports (id,subject,batch_id,manifest,created_at) VALUES (?,?,?,?,?)")
      .bind(jobId, subject, batchIds.join(","), JSON.stringify(manifest), manifest.generatedAt).run();
    await bumpUsage(env, subject, month, "exports", 1);
    return json({ jobId, format, invoiceCount, signedUrl: `/api/batch/export/${jobId}` });
  }

  return json({ error: "not_found" }, 404);
}

async function handleBatchExportDownload(request, env, jobId) {
  const user = await currentUser(request, env);
  if (!user) return json({ error: "not_signed_in" }, 401);
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);
  const row = await env.DB.prepare("SELECT manifest FROM shipsite_exports WHERE id=? AND subject=?").bind(jobId, user.id).first();
  if (!row) return json({ error: "export_not_found" }, 404);
  const manifest = JSON.parse(row.manifest || "{}");
  if (manifest.format === "json") {
    return new Response(JSON.stringify(manifest, null, 2), {
      status: 200,
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${jobId}.json"`, "Cache-Control": "no-store" },
    });
  }
  const lines = ["jobId,batchIds,invoiceCount,generatedAt", `${manifest.jobId},"${(manifest.batchIds || []).join("|")}",${manifest.invoiceCount},${manifest.generatedAt}`];
  return new Response(lines.join("\n"), {
    status: 200,
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${jobId}.csv"`, "Cache-Control": "no-store" },
  });
}

// ---- payments -------------------------------------------------------------

function paymentEnv(env) {
  const preview = env.SHIPSITE_ENVIRONMENT !== "production";
  const key = preview
    ? env.PAYMENT_TEST_SECRET_KEY || ""
    : env.PAYMENT_SECRET_KEY || "";
  return { key, preview, mode: /^(sk|rk)_live_/.test(key) ? "live" : "test", ready: Boolean(key) };
}

async function stripeRequest(env, path, params, method = "POST") {
  const { key } = paymentEnv(env);
  if (!key) return { ok: false, status: 503, data: { error: { message: "payment_not_connected" } } };
  const body = method === "GET" ? undefined : new URLSearchParams();
  if (body && params) {
    const add = (name, value) => {
      if (value === undefined || value === null) return;
      if (Array.isArray(value)) value.forEach((v, i) => add(`${name}[${i}]`, v));
      else if (typeof value === "object") for (const [k, v] of Object.entries(value)) add(`${name}[${k}]`, v);
      else body.append(name, String(value));
    };
    for (const [k, v] of Object.entries(params)) add(k, v);
  }
  let url = `https://api.stripe.com/v1${path}`;
  if (method === "GET" && params) url += "?" + new URLSearchParams(params).toString();
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${key}`, ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    body,
  });
  let data = {};
  try { data = await response.json(); } catch { /* ignore */ }
  return { ok: response.ok, status: response.status, data };
}

async function verifyStripeSignature(header, rawBody, secret) {
  if (typeof header !== "string" || typeof secret !== "string" || !secret) return false;
  const fields = header.split(",").map((p) => p.trim());
  const t = fields.find((p) => p.startsWith("t="))?.slice(2);
  const sigs = fields.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!t || !sigs.length) return false;
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(`${t}.${rawBody}`));
  const expected = hex(new Uint8Array(mac));
  return sigs.some((sig) => sig.length === expected.length && sig.toLowerCase() === expected);
}

async function recordEvent(env, eventId, eventType) {
  if (!env.DB) return;
  try {
    await env.DB.prepare("INSERT OR IGNORE INTO shipsite_pay_events (event_id,event_type,processed_at) VALUES (?,?,?)")
      .bind(eventId, eventType, new Date().toISOString()).run();
  } catch { /* best effort */ }
}

async function grantEntitlement(env, { subject, userId, email, tierId, billingPeriod, orderId, subscriptionId, periodEnd, status }) {
  if (!env.DB) return;
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO shipsite_entitlements (subject,user_id,email,tier_id,billing_period,status,order_id,provider_subscription_id,current_period_end,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(subject) DO UPDATE SET user_id=excluded.user_id,email=excluded.email,tier_id=excluded.tier_id,billing_period=excluded.billing_period,status=excluded.status,order_id=excluded.order_id,provider_subscription_id=excluded.provider_subscription_id,current_period_end=excluded.current_period_end,updated_at=excluded.updated_at`
  ).bind(subject, userId || null, email || null, tierId, billingPeriod || "monthly", status || "active", orderId || null, subscriptionId || null, periodEnd || null, now).run();
}

function tierIdFromPrice(env, priceId) {
  if (!priceId) return null;
  const map = {
    [env.PAYMENT_PRICE_PRO_MONTHLY || ""]: "pro-monthly",
    [env.PAYMENT_PRICE_PRO_YEARLY || ""]: "pro-yearly",
    [env.PAYMENT_PRICE_STUDIO_MONTHLY || ""]: "studio-monthly",
    [env.PAYMENT_PRICE_STUDIO_YEARLY || ""]: "studio-yearly",
  };
  return map[priceId] || null;
}

export async function fulfillStripeEvent(event, env) {
  const type = String(event?.type || "");
  const object = event?.data?.object || {};
  if (!env.DB) return { received: false, error: "storage_unavailable" };
  if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
    const session = object;
    if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") return { received: true, pending: true };
    const projectId = env.SHIPSITE_PROJECT_ID || "";
    const taggedProject = session.metadata?.shipsite_project_id;
    if (taggedProject && projectId && taggedProject !== projectId) return { received: false, error: "project_mismatch" };
    const orderId = session.metadata?.order_id ? String(session.metadata.order_id) : null;
    const sessionId = String(session.id || "");
    let order = orderId
      ? await env.DB.prepare("SELECT * FROM shipsite_orders WHERE id=?").bind(orderId).first()
      : null;
    if (!order && sessionId) order = await env.DB.prepare("SELECT * FROM shipsite_orders WHERE checkout_session_id=?").bind(sessionId).first();
    if (!order) return { received: true, ignored: "order_not_found" };
    if (order.project_id && projectId && order.project_id !== projectId) return { received: false, error: "project_mismatch" };
    if (order.status === "paid") {
      await recordEvent(env, event.id, type);
      return { received: true, duplicate: true };
    }
    const amountTotal = typeof session.amount_total === "number" ? Math.round(session.amount_total) : null;
    if (amountTotal !== null && order.amount_cents && amountTotal < order.amount_cents) return { received: false, error: "amount_mismatch" };
    if (session.currency && order.currency && String(session.currency).toLowerCase() !== String(order.currency).toLowerCase()) return { received: false, error: "currency_mismatch" };
    const now = new Date().toISOString();
    await env.DB.prepare("UPDATE shipsite_orders SET status='paid', user_id=COALESCE(user_id,?), user_email=COALESCE(user_email,?), customer_email=COALESCE(customer_email,?), provider_subscription_id=COALESCE(provider_subscription_id,?), provider_customer_id=COALESCE(provider_customer_id,?), updated_at=? WHERE id=?")
      .bind(session.client_reference_id || null, session.customer_details?.email || null, session.customer_details?.email || null, session.subscription || null, session.customer || null, now, order.id).run();
    const subject = order.user_id || session.client_reference_id || order.user_email || session.customer_details?.email || order.customer_email || `order:${order.id}`;
    await grantEntitlement(env, {
      subject,
      userId: order.user_id || session.client_reference_id || null,
      email: session.customer_details?.email || order.user_email || order.customer_email || null,
      tierId: order.tier_id,
      billingPeriod: order.billing_period,
      orderId: order.id,
      subscriptionId: session.subscription || null,
      status: "active",
    });
    const paidCents = amountTotal !== null ? amountTotal : order.amount_cents;
    const paidUsd = Math.round(Number(paidCents || 0)) / 100;
    const meta = session.metadata || {};
    const attribution = eventAttribution(meta, order.offer_id);
    const orderDigest = sessionId ? await orderIdDigest(sessionId) : null;
    const testFlag = paymentEnv(env).mode === "test" ? { test: true } : {};
    await recordServerEvent(env, "checkout_completed", {
      plan: order.tier_id,
      amount_usd: paidUsd,
      ...testFlag,
    });
    await recordServerEvent(env, "purchase", {
      plan: order.tier_id,
      amount_usd: paidUsd,
      provider: "stripe",
      order_id: orderDigest,
      ...attribution,
      ...testFlag,
    });
    await recordEvent(env, event.id, type);
    return { received: true };
  }
  if (type === "customer.subscription.updated" || type === "customer.subscription.deleted") {
    const sub = object;
    const subId = String(sub.id || "");
    const order = await env.DB.prepare("SELECT * FROM shipsite_orders WHERE provider_subscription_id=?").bind(subId).first();
    if (!order) return { received: true, ignored: "order_not_found" };
    const active = ["active", "trialing", "past_due"].includes(String(sub.status || ""));
    const status = type.endsWith("deleted") || !active ? "canceled" : "active";
    const periodEnd = sub.current_period_end ? new Date(Number(sub.current_period_end) * 1000).toISOString() : null;
    await env.DB.prepare("UPDATE shipsite_orders SET status=?, updated_at=? WHERE id=?")
      .bind(status === "active" ? "paid" : "canceled", new Date().toISOString(), order.id).run();
    const subject = order.user_id || order.user_email || order.customer_email || `order:${order.id}`;
    await grantEntitlement(env, {
      subject, userId: order.user_id || null, email: order.user_email || order.customer_email || null,
      tierId: order.tier_id, billingPeriod: order.billing_period, orderId: order.id, subscriptionId: subId, periodEnd, status,
    });
    await recordEvent(env, event.id, type);
    return { received: true };
  }
  if (type === "charge.refunded") {
    const charge = object;
    const refundId = charge.id ? `refund:${charge.id}` : event.id;
    const invoiceId = charge.invoice || null;
    let order = null;
    if (invoiceId) {
      const inv = await stripeRequest(env, `/invoices/${encodeURIComponent(invoiceId)}`, null, "GET");
      const subId = inv.data?.subscription || null;
      if (subId) order = await env.DB.prepare("SELECT * FROM shipsite_orders WHERE provider_subscription_id=?").bind(subId).first();
    }
    if (order) {
      await env.DB.prepare("UPDATE shipsite_orders SET status='refunded', updated_at=? WHERE id=?").bind(new Date().toISOString(), order.id).run();
      const subject = order.user_id || order.user_email || order.customer_email || `order:${order.id}`;
      await grantEntitlement(env, {
        subject, userId: order.user_id || null, email: order.user_email || order.customer_email || null,
        tierId: "free", billingPeriod: null, orderId: order.id, subscriptionId: order.provider_subscription_id || null, status: "refunded",
      });
      const refundCents = Number.isFinite(Number(charge.amount_refunded)) ? Number(charge.amount_refunded) : order.amount_cents;
      await recordServerEvent(env, "refund", {
        plan: order.tier_id,
        amount_usd: Math.round(Number(refundCents || 0)) / 100,
        provider: "stripe",
        order_id: order.checkout_session_id ? await orderIdDigest(order.checkout_session_id) : null,
        ...(order.offer_id ? { offer_id: order.offer_id } : {}),
        ...(paymentEnv(env).mode === "test" ? { test: true } : {}),
      });
    }
    await recordEvent(env, refundId, type);
    return { received: true };
  }
  return { received: true, ignored: type };
}

function siteOrigin(env, request) {
  const configured = env.NEXT_PUBLIC_SITE_URL || "";
  if (configured && /^https?:\/\//.test(configured)) return configured.replace(/\/+$/, "");
  return new URL(request.url).origin;
}

async function handlePay(request, env, url, pathname) {
  const pay = paymentEnv(env);

  if (pathname === "/api/pay/plan" && request.method === "GET") {
    return json({
      plans: PRICING_PLANS,
      paidTiers: PAID_TIERS,
      entryOffer: entryOffer(),
    });
  }

  if (pathname === "/api/pay/status" && request.method === "GET") {
    return json({
      ready: pay.ready,
      keysBound: pay.ready,
      mode: pay.ready ? pay.mode : "setup",
      project: env.SHIPSITE_PROJECT_ID || "",
      products: {
        "pro-monthly": env.PAYMENT_PRICE_PRO_MONTHLY || null,
        "pro-yearly": env.PAYMENT_PRICE_PRO_YEARLY || null,
        "studio-monthly": env.PAYMENT_PRICE_STUDIO_MONTHLY || null,
        "studio-yearly": env.PAYMENT_PRICE_STUDIO_YEARLY || null,
      },
    });
  }

  if (pathname === "/api/pay/webhook") {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
    const raw = await request.text();
    const secret = env.PAYMENT_WEBHOOK_SECRET || env.STRIPE_WEBHOOK_SECRET || "";
    const signature = request.headers.get("stripe-signature") || "";
    // Verify the signature on the original request before anything else. With no
    // signing secret the delivery is unverifiable: stop without granting access,
    // recording a delivery or acknowledging success, and answer 400 (a refusal),
    // never a 5xx the provider would retry.
    const verified = secret ? await verifyStripeSignature(signature, raw, secret) : false;
    if (!verified) return json({ error: "invalid_signature" }, 400);
    let event;
    try { event = JSON.parse(raw); } catch { return json({ error: "invalid_json" }, 400); }
    if (!event || typeof event !== "object" || typeof event.id !== "string") return json({ error: "invalid_event" }, 400);
    const seen = env.DB ? await env.DB.prepare("SELECT event_id FROM shipsite_pay_events WHERE event_id=?").bind(event.id).first().catch(() => null) : null;
    if (seen) return json({ received: true, duplicate: true });
    let outcome;
    try { outcome = await fulfillStripeEvent(event, env); } catch { return json({ error: "fulfillment_failed" }, 503); }
    if (!outcome || outcome.received !== true || outcome.error) return json({ error: outcome?.error || "fulfillment_unconfirmed" }, 503);
    return json({ received: true });
  }

  if (pathname === "/api/pay/checkout" && request.method === "GET") {
    if (!pay.ready) return json({ error: "payment_not_connected" }, 503);
    const plan = url.searchParams.get("plan") || "";
    const tier = findTier(plan);
    if (!tier || tier.id === "free") return json({ error: "invalid_plan" }, 400);
    const origin = siteOrigin(env, request);
    const user = await currentUser(request, env);
    const orderId = randomId("ord_", 10);
    const now = new Date().toISOString();
    const amountCents = tierPriceCents(tier);
    const currency = "usd";
    const billingPeriod = tier.period === "year" ? "yearly" : "monthly";
    if (env.DB) {
      try {
        await env.DB.prepare(
          `INSERT INTO shipsite_orders (id,provider,mode,project_id,tier_id,billing_period,amount_cents,currency,status,user_id,user_email,customer_email,offer_id,created_at,updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
        ).bind(orderId, "stripe", pay.mode, env.SHIPSITE_PROJECT_ID || "", tier.id, billingPeriod, amountCents, currency, "pending", user?.id || null, user?.email || null, user?.email || null, tier.offerId || null, now, now).run();
      } catch { return json({ error: "order_persist_failed" }, 503); }
    }
    const priceEnvKey = `PAYMENT_PRICE_${tier.id.toUpperCase().replace(/-/g, "_")}`;
    const configuredPrice = env[priceEnvKey] || "";
    const attribution = eventAttribution({
      shipsite_offer: url.searchParams.get("offer") || "",
      shipsite_variant: url.searchParams.get("variant") || "",
      shipsite_moment: url.searchParams.get("moment") || "",
      shipsite_ref: url.searchParams.get("sfr") || "",
    }, tier.offerId || "");
    const attributionMeta = {};
    if (attribution.offer_id) attributionMeta.shipsite_offer = attribution.offer_id;
    if (attribution.variant) attributionMeta.shipsite_variant = attribution.variant;
    if (attribution.moment) attributionMeta.shipsite_moment = attribution.moment;
    if (attribution.ref) attributionMeta.shipsite_ref = attribution.ref;
    const params = {
      mode: "subscription",
      success_url: `${origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/pricing/?canceled=1`,
      client_reference_id: user?.id || orderId,
      customer_email: user?.email || undefined,
      allow_promotion_codes: "true",
      metadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID || "", shipsite_tier_id: tier.id, order_id: orderId, ...attributionMeta },
      subscription_data: { metadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID || "", shipsite_tier_id: tier.id, order_id: orderId, ...attributionMeta } },
    };
    const regularCents = Math.round(Number(tier.price) * 100);
    if (configuredPrice) {
      params.line_items = [{ price: configuredPrice, quantity: 1 }];
    } else {
      params.line_items = [{
        quantity: 1,
        price_data: {
          currency,
          unit_amount: regularCents,
          recurring: { interval: tier.period === "year" ? "year" : "month", interval_count: 1 },
          product_data: {
            name: `Invoice Scanner ${tier.name}`,
            metadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID || "", shipsite_tier_id: tier.id },
          },
        },
      }];
    }
    // First-period intro offer: the first invoice is discounted once via a
    // single-use coupon; the subscription renews at the regular price.
    const wantsIntro = tier.introPrice != null && Math.round(Number(tier.introPrice) * 100) < regularCents
      && url.searchParams.get("offer") === PRICING_ENTRY_OFFER_ID;
    let checkoutCents = regularCents;
    if (wantsIntro) {
      const introCents = Math.round(Number(tier.introPrice) * 100);
      checkoutCents = introCents;
      const coupon = await stripeRequest(env, "/coupons", {
        duration: "once",
        amount_off: regularCents - introCents,
        currency,
        name: `Invoice Scanner ${tier.name} first-month intro`,
        metadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID || "", shipsite_tier_id: tier.id, order_id: orderId },
      });
      if (!coupon.ok || !coupon.data?.id) return json({ error: "checkout_unavailable" }, 502);
      // The intro is for first-time customers only: attach it through a
      // promotion code restricted to a customer's first payment, so someone who
      // cancels and buys again does not get the intro price twice.
      const promoCode = `INTRO${orderId.replace(/[^A-Za-z0-9]/g, "").slice(-8).toUpperCase()}`;
      const promo = await stripeRequest(env, "/promotion_codes", {
        coupon: coupon.data.id,
        code: promoCode,
        restrictions: { first_time_transaction: true },
        metadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID || "", shipsite_tier_id: tier.id, order_id: orderId },
      });
      if (!promo.ok || !promo.data?.id) return json({ error: "checkout_unavailable" }, 502);
      params.discounts = [{ promotion_code: promo.data.id }];
      delete params.allow_promotion_codes;
      params.subscription_data.metadata.offer_id = PRICING_ENTRY_OFFER_ID;
      await (env.DB
        ? env.DB.prepare("UPDATE shipsite_orders SET amount_cents=?, offer_id=?, updated_at=? WHERE id=?")
            .bind(introCents, PRICING_ENTRY_OFFER_ID, new Date().toISOString(), orderId).run().catch(() => {})
        : Promise.resolve());
    }
    const created = await stripeRequest(env, "/checkout/sessions", params);
    if (!created.ok || !created.data?.url) return json({ error: "checkout_unavailable", detail: created.data?.error?.message || null }, 502);
    const sessionId = created.data.id;
    if (env.DB && sessionId) {
      await env.DB.prepare("UPDATE shipsite_orders SET checkout_session_id=?, updated_at=? WHERE id=?").bind(sessionId, new Date().toISOString(), orderId).run().catch(() => {});
    }
    // checkout_started is server-only and recorded after the provider session exists.
    if (sessionId) {
      await recordServerEvent(env, "checkout_started", {
        plan: tier.id,
        amount_usd: Math.round(Number(checkoutCents || 0)) / 100,
        provider: "stripe",
        order_id: await orderIdDigest(sessionId),
        ...attribution,
        ...(pay.mode === "test" ? { test: true } : {}),
      });
    }
    return new Response(null, { status: 303, headers: { Location: created.data.url, "Cache-Control": "no-store" } });
  }

  if (pathname === "/api/pay/return" && request.method === "GET") {
    const sessionId = url.searchParams.get("session_id") || "";
    const origin = siteOrigin(env, request);
    if (!sessionId) return html("<p>No checkout session was found. <a href=\"/pricing/\">Back to pricing</a></p>", 400);
    if (!pay.ready) return html("<p>Payments are not connected yet. <a href=\"/pricing/\">Back to pricing</a></p>", 503);
    const retrieved = await stripeRequest(env, `/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=subscription`, null, "GET");
    if (!retrieved.ok || !retrieved.data?.id) return html("<p>We could not confirm this checkout. <a href=\"/pricing/\">Back to pricing</a></p>", 502);
    const session = retrieved.data;
    if (session.metadata?.shipsite_project_id && env.SHIPSITE_PROJECT_ID && session.metadata.shipsite_project_id !== env.SHIPSITE_PROJECT_ID) {
      return html("<p>This payment does not belong to this site. <a href=\"/pricing/\">Back to pricing</a></p>", 400);
    }
    if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") {
      return html("<p>Your payment is still processing. Refresh this page in a moment or check your email for confirmation. <a href=\"/pricing/\">Back to pricing</a></p>", 202);
    }
    const synthesized = {
      id: `retrieve:${session.id}`,
      type: "checkout.session.completed",
      data: { object: session },
    };
    const outcome = await fulfillStripeEvent(synthesized, env).catch(() => null);
    if (!outcome || outcome.received !== true || outcome.error) {
      return html("<p>We could not activate your plan automatically. Contact us from the contact page and we will fix it. <a href=\"/contact/\">Contact</a></p>", 503);
    }
    const tier = findTier(session.metadata?.shipsite_tier_id || "");
    const target = tier && tier.family ? "/invoice-to-csv/?paid=1" : "/?paid=1";
    return new Response(null, { status: 303, headers: { Location: origin + target, "Cache-Control": "no-store" } });
  }

  if (pathname === "/api/pay/portal" && request.method === "GET") {
    if (!pay.ready) return json({ error: "payment_not_connected" }, 503);
    const user = await currentUser(request, env);
    if (!user || !env.DB) return new Response(null, { status: 303, headers: { Location: `${siteOrigin(env, request)}/pricing/`, "Cache-Control": "no-store" } });
    const row = await env.DB.prepare("SELECT provider_customer_id FROM shipsite_orders WHERE (user_id=? OR user_email=? OR customer_email=?) AND provider_customer_id IS NOT NULL ORDER BY updated_at DESC LIMIT 1")
      .bind(user.id, user.email || "", user.email || "").first().catch(() => null);
    if (!row?.provider_customer_id) return new Response(null, { status: 303, headers: { Location: `${siteOrigin(env, request)}/pricing/`, "Cache-Control": "no-store" } });
    const portal = await stripeRequest(env, "/billing_portal/sessions", {
      customer: row.provider_customer_id,
      return_url: `${siteOrigin(env, request)}/pricing/`,
    });
    if (!portal.ok || !portal.data?.url) return json({ error: "portal_unavailable" }, 502);
    return new Response(null, { status: 303, headers: { Location: portal.data.url, "Cache-Control": "no-store" } });
  }

  return json({ error: "not_found" }, 404);
}

// ---- auth fallback (when the platform broker is not bound) ----------------

async function handleAuthFallback(request, env, pathname) {
  if (pathname === "/api/auth/me" && request.method === "GET") {
    return json({ signedIn: false }, 200);
  }
  if (pathname === "/api/auth/config" && request.method === "GET") {
    return json({ sign_in_ready: false, provider: "google" }, 200);
  }
  if (pathname === "/api/auth/google/start" && request.method === "GET") {
    return json({ error: "sign_in_not_configured" }, 503);
  }
  if (pathname === "/api/auth/logout") {
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  }
  return null;
}

// ---- router ---------------------------------------------------------------

// Idempotent schema guard: mirrors migrations/0001_init.sql so a Worker whose
// database has not had `wrangler d1 migrations apply` run yet still answers
// contact, events, batch and checkout requests. Runs at most once per isolate
// (or again after a failure) and is a no-op once the tables exist.
const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (id TEXT PRIMARY KEY, path TEXT, payload TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS shipsite_orders (id TEXT PRIMARY KEY, provider TEXT NOT NULL, mode TEXT NOT NULL, project_id TEXT NOT NULL, tier_id TEXT NOT NULL, billing_period TEXT NOT NULL, amount_cents INTEGER NOT NULL, currency TEXT NOT NULL DEFAULT 'usd', status TEXT NOT NULL DEFAULT 'pending', user_id TEXT, user_email TEXT, customer_email TEXT, checkout_session_id TEXT, provider_subscription_id TEXT, provider_customer_id TEXT, offer_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_shipsite_orders_session ON shipsite_orders(checkout_session_id);
CREATE INDEX IF NOT EXISTS idx_shipsite_orders_email ON shipsite_orders(customer_email);
CREATE TABLE IF NOT EXISTS shipsite_entitlements (subject TEXT PRIMARY KEY, user_id TEXT, email TEXT, tier_id TEXT NOT NULL, billing_period TEXT, status TEXT NOT NULL, order_id TEXT, provider_subscription_id TEXT, current_period_end TEXT, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS shipsite_pay_events (event_id TEXT PRIMARY KEY, event_type TEXT, processed_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS shipsite_batch_usage (subject TEXT NOT NULL, month TEXT NOT NULL, invoices INTEGER NOT NULL DEFAULT 0, duplicates INTEGER NOT NULL DEFAULT 0, exports INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL, PRIMARY KEY (subject, month));
CREATE TABLE IF NOT EXISTS shipsite_batches (id TEXT PRIMARY KEY, subject TEXT NOT NULL, batch_id TEXT NOT NULL, invoice_count INTEGER NOT NULL, fingerprints TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_shipsite_batches_subject ON shipsite_batches(subject, batch_id);
CREATE TABLE IF NOT EXISTS shipsite_exports (id TEXT PRIMARY KEY, subject TEXT NOT NULL, batch_id TEXT NOT NULL, manifest TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS shipsite_site_events (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, path TEXT, props TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS shipsite_events (id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT, props TEXT, occurred_at TEXT NOT NULL, sid TEXT);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_name_time ON shipsite_events(name, occurred_at);
`;
const schemaReady = new WeakMap();

async function ensureSchema(env) {
  const db = env?.DB;
  if (!db) return;
  if (schemaReady.get(db)) return;
  schemaReady.set(db, true);
  try {
    await db.exec(SCHEMA_SQL);
  } catch {
    schemaReady.delete(db);
  }
}

export async function handleApi(request, env, ctx) {
  let url;
  try { url = new URL(request.url); } catch { return null; }
  const pathname = url.pathname.replace(/\/+$/, "") || "/";
  if (!pathname.startsWith("/api/")) return null;

  if (pathname.startsWith("/api/_site/") || pathname.startsWith("/api/batch/") || pathname.startsWith("/api/pay/")) {
    await ensureSchema(env);
  }

  if (pathname === "/api/_site/contact") return handleContact(request, env);
  if (pathname === "/api/_site/events") return handleSiteEvents(request, env);

  const authResponse = await handleAuthFallback(request, env, pathname);
  if (authResponse) return authResponse;

  if (pathname.startsWith("/api/batch/")) {
    const exportMatch = pathname.match(/^\/api\/batch\/export\/([A-Za-z0-9_]+)$/);
    if (exportMatch) return handleBatchExportDownload(request, env, exportMatch[1]);
    if (["/api/batch/process", "/api/batch/duplicates", "/api/batch/export", "/api/batch/usage"].includes(pathname)) {
      return handleBatch(request, env, pathname);
    }
    return json({ error: "not_found" }, 404);
  }

  if (pathname.startsWith("/api/pay/")) {
    if (pathname === "/api/pay/relay") return null;
    return handlePay(request, env, url, pathname);
  }

  return null;
}
