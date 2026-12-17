# P2P Milestones and Current Status

Last reconciled with the repository: 2026-09-29. Status terms follow `AGENTS.md`. “Implemented” does not mean production-verified.

## Accounts and security

| Capability | Status | Evidence / remaining work |
|---|---|---|
| Email/password, Google, email verification | Implemented | P2P auth routes, NextAuth, signed verification |
| TOTP 2FA, backup codes, anti-phishing | Implemented | Recovery and high-risk enforcement remain |
| Session/device management | Planned | Add device list, revocation, alerts, recent-auth policy |
| Distributed rate limiting | Partial | Auth and Private Send routes now use a shared Postgres `app_rate_limits` table (falls back to local memory only when the database is unreachable). Wallet, trade, chat, upload, and admin endpoints still need coverage. |
| Wallet account linking | Partial | Connected addresses are saved without ownership proof; reassess this security tradeoff before production |

## Market, ads, pricing, and payments

| Capability | Status | Evidence / remaining work |
|---|---|---|
| Offer discovery, fiat/crypto data | Implemented | Market UI, offer and currency APIs |
| Admin-triggered rate refresh | Partial | Manual dashboard update is implemented; resilience/monitoring required |
| Payment methods and ad CRUD | Implemented | Account, dashboard, and trade forms render method-specific fields (email, phone, handle, bank account, IBAN/BIC) from one shared definition; API validation mirrors the UI and legacy identifiers remain readable. |
| Floating/vendor-margin pricing | Partial | Precision, snapshots, deviation controls needed |
| Payment-method binding | Partial | Ownership/applicability validation needs hardening |
| Inventory | Partial | Managed vendor profiles now reference one owner-level inventory pool and shared directional fees; marketplace reads and completed-trade deductions use that pool. Balances remain vendor-declared and are not cryptographically verified. |
| One-click matching | Planned | No verified implementation found |

## Vendors and reputation

| Capability | Status | Evidence / remaining work |
|---|---|---|
| Vendor profile, application, admin review | Implemented | Vendor/admin routes and UI |
| Voluntary vendor closure | Implemented | Ordinary vendors can stop vendor activity from the dashboard only after active trades, funded escrow, and open disputes are cleared. Listings are deactivated while account history, ratings, payment methods, and reapplication remain available; admin/default/managed vendors are blocked in UI and API. |
| Managed vendor payment methods | Implemented | The owner dashboard can select each managed country storefront and add, edit, or deactivate its receiving methods. Server authorization limits this to the owner relationship; inactive methods disappear from offers while historical trades retain their snapshot. |
| Vendor inventory settlement | Implemented, needs testnet evidence | Advertising-vendor inventory is reserved idempotently when crypto funding is confirmed, consumed on buyer settlement, and restored once after a verified normal or arbitrated seller refund. Pre-reservation trades use a completion compatibility path. |
| Tier eligibility/enforcement | Partial | Data/services exist; full policy enforcement needs verification |
| Vendor fee configuration | Implemented | Buy/sell fee fields and interfaces |
| Escrow fee configuration | Implemented/testnet | The admin treasury reads the live contract fee and lets the connected escrow owner update future deposits from 0% to 100%. Wallet writes request the configured Avalanche network. |
| Reviews and rating summaries | Implemented | The dashboard trade modal remains open after buyer claim so the completed-state vendor rating panel is shown. Trade-linked activity entries reopen the same modal, including completed trades, so an unrated customer can return to the rating step; anti-gaming remains. |
| Completion statistics | Partial | Dashboard, vendor profiles, and offer cards now derive owner-scoped completed trades, true rolling 30-day completion/USDT+USDC volume, distinct customers, release time, and combined ratings from trade/review records. Production still requires event-derived settlement projections and indexed rollups at scale. |
| Fraud/wash-trade detection | Planned | No robust implementation found |

## Trade lifecycle

| Capability | Status | Evidence / remaining work |
|---|---|---|
| Trade creation and snapshot | Partial | Connected buyer wallets are captured during order creation; awaiting-approval orders have a server-validated receiving-wallet step; initiator/counterparty identity controls cancel-versus-decline permissions independently of buyer/seller roles, and a decline is terminal for both parties with its reason retained. Atomicity, precise math, and eligibility still need hardening. |
| Seller accept/fund | Partial/testnet | Buy orders let the advertising crypto seller review and fund escrow after the destination exists. Sell orders now require the fiat-paying vendor to accept and confirm liquidity before the initiating crypto seller can fund. The server enforces both sequences and checks the lock event; submitted/confirmed projection separation remains. |
| Buyer payment submission | Implemented | Buy and sell flows share the same enabled receipt action; authorization is enforced by the escrow transaction and verified server-side instead of a brittle client-side address gate. Secure upload controls remain required. |
| Seller release and buyer claim | Partial/unsafe | Hardened contract ABI and immediate receipt/event checks exist; submitted/confirmed states and testnet reconciliation still need completion |
| Cancel/expiry/refund | Partial/testnet | Cancelled or expired trades with funded escrow remain in the seller's Active Trades until a confirmed refund. Fiat buyers can either protect a payment and dispute with a receipt, or confirm after a countdown that no payment was sent and close the trade without a wallet action. The seller's refund remains governed by the contract's 30-minute payment-protection window. Application event persistence and full end-to-end testing remain. |
| Chat and trade export | Implemented | Retention/rate/abuse controls remain |
| Notifications/email | Partial | Trade creation, vendor acceptance, escrow funding, payment submission, release, completion, cancellation, decline, refund, and dispute activity now use recipient-specific customer/vendor copy. Durable delivery queue, retry telemetry, and notification deep links still need completion. |
| Formal state machine | Documented target | Implementation migration pending |

## Escrow and chain integration

| Capability | Status | Evidence / remaining work |
|---|---|---|
| Simulated escrow in production | Partial | Client and server now reject simulated escrow when `NODE_ENV=production` without a configured contract; demo hashes are rejected outside local development. Needs a production-mode smoke test. |
| Avalanche wallet connection | Implemented | RainbowKit/wagmi |
| Prototype ERC-20 contract | Implemented prototype | Lock/release/claim/refund only |
| Production escrow | Implemented candidate, unsafe for production | Explicit cancellation recovery, deadline-safe buyer payment protection, fixed recipients, fee accounting, allowlist, liability protection, and governed arbitration pass thirteen local scenarios. Patched runtime bytecode is deployed and configuration-verified on Fuji; independent audit and launch gates remain. |
| Receipt/event verification | Partial, P0 | Immediate receipt and expected-event verification exists for escrow mutations; durable confirmation/reorg processing remains required before real funds. |
| Confirmation/reorg policy | Planned, P0 | Required before real funds |
| Event reconciliation | Partial, P0 | Immediate verification, request-time checks, recovery of a mined release when the browser loses its transaction hash, manual admin recheck, authenticated webhook processing, and an immutable idempotent confirmed-event journal exist. Automatic historical backfill, provider retries, submitted/confirmed separation, and reorg handling remain. |
| Contract tests/testnet/audit | Partial, P0 | Thirteen local scenarios, varied amount/fee invariants, Solhint static rules, a documented internal review, and exact Fuji runtime-bytecode/configuration verification pass. Deep fuzz/formal work, stablecoin fork tests, multisig governance, end-to-end evidence, and an independent audit remain. |

## Disputes

| Capability | Status | Evidence / remaining work |
|---|---|---|
| Participant and admin dispute flows | Implemented | Routes/services/UI exist |
| Evidence workspace | Partial | Both participants can review buyer/seller evidence and submit notes or compressed receipt/screenshot evidence while a case is open; participant evidence views check for updates every five seconds without repeatedly downloading unchanged images, and admins see both evidence sets. Object storage, malware scanning, retention controls, evidence immutability, and audit events remain required. |
| On-chain resolution | Partial, unsafe for production | Configured chain-backed disputes require an arbitrator transaction and a matching verified `Claimed` or `Refunded` event before database resolution or participant notifications. The funding contract address is persisted per trade so stale or missing runtime configuration cannot silently fall back to simulation. Durable submitted/confirmed states, automatic retry/reconciliation, reorg handling, multisig governance, and an independent audit remain required. |
| Split resolution | Unsupported | Prototype contract cannot split funds |
| Appeals/SLA/escalation | Planned | Policy and workflow required |

## Dashboards and administration

| Capability | Status | Evidence / remaining work |
|---|---|---|
| Member/vendor dashboard | Implemented, needs redesign | Large multi-workflow page; see `../DASHBOARD-PLAN.md` |
| Admin dashboard | Implemented, needs redesign | Permission dependencies now require dashboard access before admin management or dispute management can be granted or honored. A server-confirmed gate prevents revoked permissions from briefly rendering dashboard workspaces. Exception queues and auditability still needed. |
| Escrow reconciliation queue | Planned, P0 | Required before real-value operation |
| Immutable admin audit log | Planned, P0 | Required for financial/permission actions |
| Provider/event health | Planned | Surface RPC, rate, email, and webhook delivery failures |

## Platform quality

| Capability | Status | Evidence / remaining work |
|---|---|---|
| Shared visual identity | Partial | Existing palette; shared P2P select and action menus now render above clipped workflow containers, core dashboard save actions expose independent saving/saved states, and admin workspaces preserve their layout with accessible skeleton loading states. Broader system consistency work remains. |
| Responsive/accessibility | Partial | Core flows need keyboard, focus, screen-reader, zoom validation |
| Request performance | Partial | Trade-page duplicate startup requests and redundant dashboard SSE/poll loops are removed; polling pauses in hidden tabs, background offer refreshes do not replace visible content with loading UI, and schema readiness has a versioned fast path. Production request tracing and load testing remain. |
| Automated tests and CI | Partial | `.github/workflows/ci.yml` runs typecheck and contract lint/tests. Application tests, lint, and production build are not yet in CI. |
| Versioned migrations | Planned | Runtime schema initialization currently used |
| Observability/runbooks | Planned | Required before production |
| Legal/privacy/risk readiness | Planned | Counsel and operating policies required |

## Immediate sequence

1. P0 trade integrity and chain verification.
2. Escrow v2 specification, tests, testnet, and audit.
3. Reconciliation, audit logging, durable rate limiting, and secure uploads.
4. Shared design system and dashboard restructuring.
5. End-to-end P2P UX and accessibility.
6. Operational and legal launch gates.
