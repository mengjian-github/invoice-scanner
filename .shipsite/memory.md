# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-31 · D1 databases exist now: invoicescanner-net (4b2e4312-7a4d-40e2-9e22-b8e4ca1b6c29) and invoicescanner-net-preview (525a2083-a111-4a3b-8d2c-8e518284142b); wrangler.toml records both. migrations/0001_init.sql still needs `w — why: The D1 create calls used the hour's terminal allowance before migrations could be applied; the next run must apply both if still unapplied (check `wrangler d1 migrations list`). (from run_738fceef-e90)
- 2026-12-31 · Invoice Scanner 的视觉母题是“复写单据台”：复写粉场 #F392A6 + 纸白工单 #FFFBF4 + 车红 #9C1236，签名元素是“合计双划线”，旗标是金丝雀黄 #F6D75A/ #F9E39B。 — why: 母题取自无碳复写发票的粉色记账联与会计“合计下双划线”，三个颜色就是三联纸的颜色；后续页面不得换一套色或加圆角卡片。 (from run_c02ed136-c67)

## Open issues
- 2026-12-31 · Rechecked live Stripe for prj_34487a1c-93b at ver_b2bebda4-bdf: still zero live prices/products/coupons/promo codes for all 4 approved tiers; production Worker still lacks PAYMENT_SECRET_KEY (/api/pay/status keysBound=fa — why: Task forbids creating/modifying prices, products, discounts, webhooks; binding restore requires all checks passing from exact verified live matches. Live catalog check fails, so gap left unconfirmed. (from run_fdbe4c9a-ca1)
- 2026-12-31 · Live Stripe account has zero products/prices/coupons/promo codes tagged shipsite_project_id=prj_34487a1c-93b (all 4 approved tiers missing); production Worker lacks PAYMENT_SECRET_KEY/PAYMENT_PROVIDER so /api/pay/status  — why: Check of live Stripe API (201 products, 242 prices, 38 coupons, 28 promo codes) found none for this project; check_site_setup findings confirm missing live and test prices and unbound keys; task forbids creating/modifying prices, products or discounts and only (from run_b2bebda4-bdf)
- 2026-12-31 · Pending at hand-in (blocked only by cf_included_quota on every run_command/verify_live): run `npx wrangler d1 migrations apply DB --env preview --remote` and `--env production --remote`, then `verify_live` (dev deploy un — why: Quota exhausted at the end of run 31; tree itself passes run_build_check (turn 30). (from run_738fceef-e90)
- 2026-12-31 · wrangler.toml still carries PENDING_DB_ID / PENDING_PREVIEW_DB_ID for the DB binding; the D1 databases were never created and migrations/0001_init.sql is unapplied, so the first deploy will fail until `npx wrangler d1 cr — why: run_command was refused with cf_included_quota on every turn of the build run, so no wrangler CLI command (d1 list/create, deploy, verify_live) could execute. (from run_738fceef-e90)

## Lessons
_(none yet)_
