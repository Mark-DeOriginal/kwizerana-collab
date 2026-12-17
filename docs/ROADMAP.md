# Product and Engineering Roadmap

Statuses in this document are evidence-based. Detailed P2P status lives in `docs/p2p-marketplace/MILESTONES.md`.

## Release rule

No real-value P2P launch until P0 security, escrow, state-consistency, operational, and legal-readiness gates in `docs/PRODUCTION-READINESS.md` are satisfied.

## Phase 0: Documentation baseline

Status: **in progress**

- Establish `AGENTS.md`, `DESIGN.md`, architecture, dashboard, production-readiness, state-machine, and escrow-security documents.
- Reconcile old plans with code.
- Label functionality implemented, partial, simulated, unsafe, or planned.
- Keep this roadmap and milestones updated in every substantial change.

## Phase 1: P2P correctness and security

Status: **planned; highest priority**

- Freeze and enforce the trade state machine.
- Add schema-level constraints for states and financial invariants.
- Add transactional mutations, row locks, idempotency, and replay protection.
- Decide whether wallet ownership proof is required before launch. Connected addresses are currently linked without a signature challenge.
- Verify Avalanche receipts and escrow events server-side.
- Complete provider webhook delivery, retry handling, and on-demand reconciliation operations.
- Complete durable action idempotency across every trade mutation.
- Remove production escrow simulation.
- Harden authorization, validation, uploads, rate limiting, secrets, and audit logs.
  - Partial evidence: protected application pages are centrally session-gated in `middleware.ts`, with safe post-auth return paths through `/redirect`; the admin dashboard now waits for a no-cache server permission check before mounting protected workspaces, and API authorization remains route-local.
  - Rate integrity fix: runtime P2P seeding now inserts only missing currency pairs and preserves persisted admin/provider rates and their timestamps.
  - Security hardening (partial): simulated escrow is blocked when `NODE_ENV=production` without a contract (client and server); demo hashes are rejected outside local development; auth and Private Send rate limits now use a shared Postgres table; baseline security headers and a CI workflow (typecheck plus contract audit) were added. Transactional trade mutations, event-derived projected states, secure uploads, wallet ownership proof, CSP, and app tests remain.
  - Performance baseline: trade/dashboard polling is visibility-aware, delayed until after initial content, and non-overlapping; hidden tabs now stop their polling timer entirely and overlapping dashboard reloads share one request. Local development uses the current Next.js default Turbopack compiler, with an explicit Webpack fallback script. Duplicate mount fetches and the nested serverless SSE polling loop were removed. Database initialization now uses a persisted schema-version fast path after the first migration check.

Exit: database state cannot be advanced by a fabricated hash or invalid actor, and divergence is detected and recoverable.

## Phase 2: Escrow v2

Status: **implementation candidate; testnet validation and independent audit pending**

- Confirm trust and decentralization model.
- Implemented replacement candidate: explicit cancellation with a 30-minute buyer-protection window, permissionless recovery after that window, fixed settlement recipients, token controls, safe transfers, an owner-configurable successful-trade fee from 0% to 100% (currently 1% on Fuji), multisig-ready roles, and new-lock pause without blocking exits. Automatic expiry no longer prevents a buyer from recording payment.
- Thirteen local scenarios, varied amount/fee invariants, static lint rules, and an internal review pass. The patched replacement is deployed on Avalanche Fuji with exact runtime-bytecode and configuration verification; complete the end-to-end application/reconciliation drill, deeper fuzz/formal work, and stablecoin-fork coverage.
- Integrate verified contract events with the server.
- Deploy and exercise on Avalanche testnet.
- Obtain independent audit before mainnet.

Exit: audited contract and end-to-end testnet settlement with reconciliation.

## Phase 3: Product shell and design system

Status: **planned**

- Capture existing key screens and choose one of three grounded visual directions.
- Formalize tokens, typography, spacing, radius, elevation, state colors, and content style.
- Build shared navigation, dashboard shell, page headers, tables, filters, forms, dialogs, alerts, timelines, and state views.
- Add accessibility baseline and responsive rules.

Exit: reusable primitives support the key archive and P2P flows without one-off visual patterns.

## Phase 4: Member and trade experience

Status: **planned on top of partially implemented features**

- Refine market discovery and price transparency.
- Rebuild order entry and trade detail around authoritative state.
- Capture the buyer's Avalanche receiving wallet before vendor approval, allow it to be changed only while the order is still awaiting approval, and keep the funded escrow recipient immutable.
- Persist the Avalanche wallet connected from the dashboard as the user's primary default and hydrate awaiting-approval trades from that saved address.
- Keep requested trades visible until participant cancellation; never translate an escrow recovery deadline into an unverified off-chain terminal state.
- Keep cancelled or expired funded trades in Active Trades until the escrow refund is confirmed; clearly distinguish refund required from refund pending.
- Distinguish the request initiator from buyer/seller asset roles: initiators cancel their request, while receiving counterparties decline it.
- Treat a counterparty decline as a terminal unfunded transition for both participants, retain the stated reason, and remove all approval, funding, and proceed-anyway actions.
- Apply initiator permissions after funding as well, and keep receipt submission consistent across buy and sell trades while enforcing the escrow actor on-chain and server-side.
- Keep Buy and Sell acceptance semantics distinct: Buy vendors review and fund escrow, while Sell vendors first confirm fiat liquidity and only then may the initiating crypto seller fund escrow.
- Keep managed storefront payment methods separate by country while allowing the owning administrator to manage them from one dashboard; historical trades retain deactivated methods.
- Complete receipts, chat, notification, cancellation, refund, review, and dispute journeys.
- Preserve recipient-specific lifecycle activity for both participants without duplicate delivery of the same transition.
- Add member dashboard routes for orders, wallets, payment methods, security, and reputation.

Exit: realistic end-to-end buy and sell journeys pass happy-path and failure-path tests on testnet.

## Phase 5: Vendor operations

Status: **planned on top of partially implemented features**

- Split ads, inventory, pricing, orders, availability, analytics, and tier progress into focused routes.
- Continue standardizing independent pending/success/error feedback across vendor mutations; inventory and shared fee saves now use explicit saving and saved states.
- Replace declared inventory trust with clear verification/proof semantics.
- Enforce advertiser eligibility and risk rules.
- Add queue prioritization and operational alerts.

Exit: vendors can operate safely without relying on hidden admin intervention.

## Phase 6: Admin operations

Status: **planned on top of partially implemented features**

- Build trade monitoring and escrow reconciliation queues.
- Create a complete dispute evidence and resolution workspace.
- Make arbitration settlement durable: persist the funding deployment, require matching on-chain settlement evidence before terminal notifications, and add retryable submitted/confirmed/reconciled projections for wallet-success/API-failure recovery.
- Consolidate role/permission checks.
- Add immutable audit logs, rate/provider health, job status, and configuration warnings.
- Retain influencer submission and ranking administration as a distinct module.

Exit: exceptions can be identified, assigned, resolved, and audited.

## Phase 7: Influencer archive refinement

Status: **implemented foundation; refinement planned**

- Improve information architecture, filter/search clarity, comparison, freshness, provenance, and profile detail.
- Improve submission/review states and provider failure handling.
- Align metadata and navigation with the broader Kwizerana platform.

## Phase 8: Launch readiness

Status: **planned**

- Automated tests and CI gates.
- Versioned database migrations and rollback plans.
- Observability, alerting, backups, restoration drills, runbooks, and incident response.
- Performance, accessibility, privacy, abuse, and security testing.
- Legal/regulatory review for supported jurisdictions and payment methods.
- Controlled beta with limits and testnet-to-mainnet rollout gates.

## Separate track: Private Send (partner-powered privacy routing)

Status: **foundation built, disabled by default; no live route verified**

- Separate from P2P escrow and not part of escrow settlement. See `docs/private-send/PRIVATE-SEND-PLAN.md` and `docs/private-send/IMPLEMENTATION-TRACKER.md`.
- Built: feature-gated `/private-send` page, hosted widget lanes (Houdini and optional XMR), branded API form and server routes (assets, quote, order, status), privacy-safe order records, admin revenue reconciliation, and a readiness checklist.
- Blocked on: partner agreement and credentials, API v2 verification, commission and payout terms, supported-country policy, legal review, and a provider-approved test order.
- Native eERC track (Fuji first) is separate and has not started.
