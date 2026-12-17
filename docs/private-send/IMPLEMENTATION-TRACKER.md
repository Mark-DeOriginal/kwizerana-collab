# Private Send implementation tracker

Last updated: 2026-12-16

This file tracks the technical work. The product plan is in
`docs/private-send/PRIVATE-SEND-PLAN.md`. The source plan is
`Kwizerana Private Send build plan for Mark.pdf` (Dec 15, 2026).

Private Send is a partner-powered routing product. It is separate from P2P
escrow. It is **disabled by default** and must stay disabled until the partner
details and launch checks below are complete.

## Current status

**Foundation complete, disabled by default. No live route has been verified.**

| Area | Status | Notes |
| --- | --- | --- |
| Feature flag and config gate | Done | `lib/private-send/config.ts`. Fails closed. Modes: `widget`, `api`, `unavailable`. |
| Public page `/private-send` | Done | `app/private-send/page.tsx`, `components/private-send/PrivateSendPanel.tsx`. While disabled, it shows the form preview and says "Private Send is still being built" when a button is used. |
| Partner widget lane (iframe) | Done (not tested live) | Needs HTTPS widget URL, `partnerId`, `accountId`. `anonymous=true`, `theme=dark`, no referrer. |
| XMR lane (Trocador or similar) | Ready (not tested live) | Renders a second HTTPS iframe when `PRIVATE_SEND_XMR_WIDGET_URL` is set. |
| Branded API UI (tokens, quote, order, status) | Done (not tested live) | `components/private-send/PrivateSendApi.tsx`. |
| Provider API routes | Done (not tested live) | `/api/private-send/{tokens,quote,exchange,status/[reference]}`. Server-only credentials. Rate limited. |
| Privacy-safe records | Done | `private_send_orders` stores provider reference, status, timestamps only. No wallet addresses, no user link. |
| Log redaction | Done | `lib/private-send/logging.ts`. Allow-listed fields, address redaction. |
| Revenue reconciliation | Done | `private_send_revenue_entries`: pending provider confirmation -> confirmed -> paid. |
| Admin panel | Done | Admin dashboard tab "Private Send": readiness checklist, revenue summary, order counts, entry recording and status advance. |
| Navigation link | Done | "Private Send" link is always shown in the top bar (desktop and mobile) and footer. The page shows the "not available yet" state while the feature is disabled. |
| Automated tests | Not started | No app-level test setup exists in this repo. Manual checklist below. |
| Live provider verification | Blocked | Needs partner credentials and a provider-approved test transaction. |
| Native eERC track (Phases 1-3) | Not started | Separate track. See plan. Does not touch P2P escrow. |

## Files added or changed

- `lib/private-send/status.ts`: shared status type, plain-language labels, terminal check.
- `lib/private-send/config.ts`: feature gate, widget URL builder, API config, readiness checks.
- `lib/private-send/houdini.ts`: server-only provider client (tokens, quote, exchange, status).
- `lib/private-send/validation.ts`: input validators.
- `lib/private-send/records.ts`: order reference/status persistence, status counts, revenue summary.
- `lib/private-send/revenue.ts`: revenue entry list, record, and forward-only status advance.
- `lib/private-send/logging.ts`: privacy-safe logging.
- `lib/private-send/api.ts`: route helpers (no-store JSON, rate limit, safe errors).
- `lib/private-send/admin-auth.ts`: admin access check for Private Send admin routes.
- `app/private-send/page.tsx`: page.
- `app/api/private-send/config/route.ts`: public config.
- `app/api/private-send/tokens/route.ts`: asset list (API mode).
- `app/api/private-send/quote/route.ts`: quote (API mode).
- `app/api/private-send/exchange/route.ts`: create order (API mode).
- `app/api/private-send/status/[reference]/route.ts`: order status (API mode).
- `app/api/admin/private-send/revenue/route.ts`: admin GET/POST/PATCH for revenue reconciliation.
- `components/private-send/PrivateSendPanel.tsx`: page shell, widget lanes, loading and unavailable states.
- `components/private-send/PrivateSendApi.tsx`: branded form with quote, deposit, deadline, and status states.
- `components/private-send/PrivateSendAdminPanel.tsx`: admin tab content.
- `app/admin-dashboard/page.tsx`: added "Private Send" tab.
- `components/TopBar.tsx`: "Private Send" nav link (desktop and mobile).
- `components/Footer.tsx`: "Private Send" link in Explore links.
- `lib/db.ts`: added `private_send_orders` and `private_send_revenue_entries` (schema version 6).
- `.env.example`: added `PRIVATE_SEND_MODE`, `PRIVATE_SEND_XMR_WIDGET_URL`, comments.
- `docs/private-send/PRIVATE-SEND-PLAN.md`: status and configuration text updated.
- `docs/ROADMAP.md`: added Private Send track note.

## Configuration reference

All values are server-only. Do not use `NEXT_PUBLIC_`.

| Variable | What it does |
| --- | --- |
| `PRIVATE_SEND_ENABLED` | Master switch. `true` is required for any route or widget. Default `false`. |
| `PRIVATE_SEND_PROVIDER` | Provider label. Default `houdini`. |
| `PRIVATE_SEND_MODE` | `widget`, `api`, or empty (auto-detect). |
| `PRIVATE_SEND_WIDGET_URL` | HTTPS base URL of the hosted widget (from partner). |
| `PRIVATE_SEND_PARTNER_ID` | Referral partner ID (widget attribution). |
| `PRIVATE_SEND_ACCOUNT_ID` | Referral account ID (revenue share). Also used as API account ID. |
| `PRIVATE_SEND_XMR_WIDGET_URL` | Optional HTTPS aggregator widget URL for Monero. |
| `PRIVATE_SEND_API_BASE_URL` | HTTPS provider API base URL. |
| `PRIVATE_SEND_API_KEY` | Provider API key. |
| `PRIVATE_SEND_API_SECRET` | Provider API secret. |

Mode rules:

- `widget`: needs `PRIVATE_SEND_WIDGET_URL`, `PRIVATE_SEND_PARTNER_ID`, `PRIVATE_SEND_ACCOUNT_ID`.
- `api`: needs `PRIVATE_SEND_API_BASE_URL`, `PRIVATE_SEND_API_KEY`, `PRIVATE_SEND_API_SECRET`, `PRIVATE_SEND_ACCOUNT_ID`.
- Auto (empty): `api` if its credentials are complete, else `widget` if its values are complete, else `unavailable`.
- Any mode still needs `PRIVATE_SEND_ENABLED=true`.

## What to get from the partner / boss

Ask for these before enabling the feature:

1. **Partner approval and agreement.** Signed terms that allow embedding on kwizerana.com and the P2P swap site.
2. **Widget details.** Exact widget base URL, `partnerId`, `accountId`. Confirm `anonymous=true` and `theme=dark` are supported.
3. **API details (for the branded form).** API v2 base URL, API key, API secret, account/wallet ID. Confirm the exact endpoint paths, auth header format, and field names for tokens, quote, exchange, and status. The current client follows the plan draft and must be checked against the API v2 reference.
4. **Status mapping.** Confirm what status codes 0-8 and negative codes mean, especially support/AML hold cases and their wording.
5. **Commission and payout.** Referral share percent, which asset pays it (USDC), payment schedule, minimum payout, payout address or account, and how we get statements or reports.
6. **Allowed countries and geo-restrictions.** Written list of supported and blocked jurisdictions. This needs legal approval for our launch countries.
7. **Support process.** Provider support contact, response times, and what order details we may share with them.
8. **XMR lane.** Aggregator choice (Trocador or OrangeFren or other), widget URL, referral/commission terms, and allowed use.
9. **Callback or webhook.** Whether the provider offers signed callbacks. If not, confirm the manual reconciliation process using the partner portal.
10. **Terms, risk, and privacy text.** Provider-approved wording for our disclosures, or confirmation that our draft can be reviewed by counsel.
11. **Test transaction.** Provider-approved small test order to prove attribution, status flow, commission record, and support reference handling.

## Manual verification checklist (after config is supplied)

Do not enable on production until all pass.

- [ ] `PRIVATE_SEND_ENABLED=false`: page shows the form preview and a "still being built" message on button use; all `/api/private-send/*` routes except `config` return 503; admin readiness shows off.
- [ ] `PRIVATE_SEND_ENABLED=true` with incomplete values: still unavailable. No secrets in `/api/private-send/config`.
- [ ] Widget mode: iframe loads with `partnerId`, `accountId`, `anonymous=true`, `theme=dark`; no referrer sent.
- [ ] API mode: tokens load; quote returns limits and route time; order returns deposit address, tag if needed, and deadline.
- [ ] Deposit deadline and 15-45 minute route time show before funds are sent.
- [ ] Status poll updates every 10 seconds and stops at terminal statuses (delivered, expired, paused, refunded).
- [ ] Expired and paused states show clear text and the order reference.
- [ ] Database has no recipient or deposit addresses; logs have no addresses or secrets.
- [ ] Admin records a revenue entry, advances pending -> confirmed -> paid, and cannot move backward.
- [ ] Rate limits return 429 with `Retry-After` when exceeded.
- [ ] Unauthenticated or non-admin calls to `/api/admin/private-send/revenue` return 403.
- [ ] No analytics or third-party trackers on `/private-send`.

## Open risks

- API v2 field names and status codes are unverified until the partner confirms them.
- Provider error text is shown in redacted form; wording may need review.
- Rate limiting is in-memory per process (same as the rest of the app). Multi-instance deployments need a shared store.
- Legal and geo-restriction policy is not written yet.
- Native eERC work has not started and stays separate from this feature.
