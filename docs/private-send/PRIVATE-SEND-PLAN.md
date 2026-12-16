# Kwizerana Private Send

## Status

**Partial, disabled by default.** The application contains the separate launch surface, the widget and API configurations, server-only provider routes, privacy-safe order records, an admin revenue reconciliation panel, and a privacy-safe configuration boundary. Nothing is live: the feature stays unavailable until `PRIVATE_SEND_ENABLED=true` and complete partner configuration are set. No live quote, route, or revenue is shown or produced until the partner agreement, credentials, supported-region policy, and end-to-end verification are complete. See `docs/private-send/IMPLEMENTATION-TRACKER.md` for the work checklist and manual verification steps.

## Product boundary

Private Send is a partner-powered cross-chain routing product. It is not P2P escrow, does not settle P2P trades, and must not be described as a Kwizerana-operated anonymity protocol.

The first launch uses a provider widget. A future first-party API UI may use the provider API through server-only route handlers. Native eERC remains a separate Avalanche testnet track and is not coupled to this feature.

## Phase 0: partner widget and API foundation

Implemented scope:

- `/private-send` route with clear partner, privacy, and availability states.
- Server-only configuration gate. Nothing renders or runs unless it is explicitly enabled and its required configuration is valid. `PRIVATE_SEND_MODE` selects `widget`, `api`, or auto-detection.
- A no-referrer embedded widget frame when a validated HTTPS widget URL, partner ID, and account ID are configured. An optional second HTTPS iframe serves the XMR lane.
- Branded API mode: server routes for assets, quote, order creation, and order status. Provider credentials stay server-only. Routes are rate limited by IP.
- Recipient address is used for the order request only. It is never stored, returned again, or logged. Logs use allow-listed fields and redact addresses.
- Order records store only the provider reference, status, and timestamps. No deposit address, recipient address, or user link is saved.
- Privacy-safe revenue schema and admin reconciliation panel for provider-confirmed commission; entries move pending -> confirmed -> paid and are never inferred from a quote or page view.
- Admin readiness checklist showing which configuration values are set, without values.
- Navigation link shows only when the feature is available.

Required before enabling:

- Partner approval, allowed production domain, widget base URL, `partnerId`, `accountId`, referral/commission terms, and payout instructions.
- Written supported-country and geo-restriction policy, provider support/escalation contact, and legal approval for the intended launch jurisdictions.
- A provider-approved test transaction proving attribution, lifecycle status, pending/earned commission, USDC payout conditions, and support-reference handling.
- Public terms, risk disclosure, and privacy disclosure reviewed against the actual provider agreement.

## Configuration

All values below are server-only. Do not prefix them with `NEXT_PUBLIC_`.

```text
PRIVATE_SEND_ENABLED=false
PRIVATE_SEND_PROVIDER=houdini
PRIVATE_SEND_MODE=
PRIVATE_SEND_WIDGET_URL=https://provider.example/widget
PRIVATE_SEND_PARTNER_ID=...
PRIVATE_SEND_ACCOUNT_ID=...
PRIVATE_SEND_XMR_WIDGET_URL=
PRIVATE_SEND_API_BASE_URL=
PRIVATE_SEND_API_KEY=
PRIVATE_SEND_API_SECRET=
```

`PRIVATE_SEND_ENABLED=true` alone is insufficient. Widget mode also needs a valid HTTPS widget URL, partner ID, and account ID. API mode needs an HTTPS API base URL, key, secret, and account ID. When `PRIVATE_SEND_MODE` is empty, the app chooses API mode if its credentials are complete, otherwise widget mode if its values are complete, otherwise unavailable.

## Revenue integrity

Partner commission is external provider revenue, distinct from P2P escrow fees. The reconciliation model uses only provider references and provider-confirmed amounts/statuses:

`pending_provider_confirmation -> confirmed -> paid`

Do not show an amount as Kwizerana revenue from client-side activity. Revenue entries can be created only by a verified provider report/webhook or an authorized reconciliation operation after the partner contract specifies the evidence source.

## Next implementation gate: provider verification

The branded provider API routes and admin reconciliation are built but not verified live. Before enabling:

1. Confirm the exact API v2 endpoint paths, auth header format, and field names against the partner reference. The current client follows the plan draft.
2. Confirm status code meanings and plain-language labels, including support and AML hold cases.
3. Verify callback/webhook signatures if the provider supports them; otherwise reconcile against the partner portal using a documented operator process.
4. Test success, expiry, pause/compliance hold, invalid recipient, interrupted session, attribution, payout, and disabled-feature paths with a provider-approved test order.

## Native eERC track

Native eERC begins separately on Fuji with converter-mode USDC, direct wallet transactions, registration, deposit, encrypted balance recovery, transfer, and withdrawal. It must not be connected to P2P escrow or a relayer until the explicit security, governance, audit, legal, and operational gates are complete.
