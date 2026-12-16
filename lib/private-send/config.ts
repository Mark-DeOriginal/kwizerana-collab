import "server-only";

export type PrivateSendMode = "widget" | "api" | "unavailable";

export type PrivateSendPublicConfig = {
  available: boolean;
  provider: string;
  mode: PrivateSendMode;
  widgetUrl: string | null;
  xmrWidgetUrl: string | null;
  depositWindowMinutes: number;
  routeEtaMinutes: { min: number; max: number };
};

export type PrivateSendApiConfig = {
  baseUrl: string;
  apiKey: string;
  apiSecret: string;
  accountId: string;
};

export type PrivateSendReadinessCheck = {
  key: string;
  label: string;
  ready: boolean;
  detail: string;
};

export type PrivateSendReadiness = {
  enabled: boolean;
  provider: string;
  mode: PrivateSendMode;
  checks: PrivateSendReadinessCheck[];
};

// Published up front on the page, as required by the launch plan.
export const PRIVATE_SEND_DEPOSIT_WINDOW_MINUTES = 30;
export const PRIVATE_SEND_ROUTE_ETA_MINUTES = { min: 15, max: 45 };

function enabled(value: string | undefined) {
  return value?.trim().toLowerCase() === "true";
}

function isEnabled() {
  return enabled(process.env.PRIVATE_SEND_ENABLED);
}

function provider() {
  return process.env.PRIVATE_SEND_PROVIDER?.trim().toLowerCase() || "partner";
}

function partnerIds() {
  return {
    partnerId: process.env.PRIVATE_SEND_PARTNER_ID?.trim() || "",
    accountId: process.env.PRIVATE_SEND_ACCOUNT_ID?.trim() || ""
  };
}

function httpsUrl(value: string | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function configuredWidgetUrl(): string | null {
  const baseUrl = httpsUrl(process.env.PRIVATE_SEND_WIDGET_URL);
  const { partnerId, accountId } = partnerIds();

  if (!baseUrl || !partnerId || !accountId) return null;

  try {
    const url = new URL(baseUrl);
    // Partner IDs are attribution identifiers for the embedded widget, not API
    // secrets. Provider API credentials stay server-only and are not used here.
    url.searchParams.set("partnerId", partnerId);
    url.searchParams.set("accountId", accountId);
    url.searchParams.set("anonymous", "true");
    url.searchParams.set("theme", "dark");
    return url.toString();
  } catch {
    return null;
  }
}

function configuredApi(): PrivateSendApiConfig | null {
  const baseUrl = httpsUrl(process.env.PRIVATE_SEND_API_BASE_URL);
  const apiKey = process.env.PRIVATE_SEND_API_KEY?.trim();
  const apiSecret = process.env.PRIVATE_SEND_API_SECRET?.trim();
  const { accountId } = partnerIds();
  if (!baseUrl || !apiKey || !apiSecret || !accountId) return null;
  return { baseUrl: baseUrl.replace(/\/$/, ""), apiKey, apiSecret, accountId };
}

function resolvedMode(api: PrivateSendApiConfig | null, widgetUrl: string | null): PrivateSendMode {
  if (!isEnabled()) return "unavailable";
  const explicit = process.env.PRIVATE_SEND_MODE?.trim().toLowerCase();
  if (explicit === "api") return api ? "api" : "unavailable";
  if (explicit === "widget") return widgetUrl ? "widget" : "unavailable";
  // Auto-detect: prefer the branded API when its credentials are complete,
  // otherwise use the hosted widget if its public configuration is complete.
  if (api) return "api";
  return widgetUrl ? "widget" : "unavailable";
}

/** Returns API credentials only when Private Send is enabled in API mode. */
export function getPrivateSendApiConfig(): PrivateSendApiConfig | null {
  if (!isEnabled()) return null;
  const api = configuredApi();
  if (!api) return null;
  return resolvedMode(api, configuredWidgetUrl()) === "api" ? api : null;
}

function configuredXmrWidgetUrl(): string | null {
  if (!isEnabled()) return null;
  return httpsUrl(process.env.PRIVATE_SEND_XMR_WIDGET_URL);
}

export function getPrivateSendPublicConfig(): PrivateSendPublicConfig {
  const widgetUrl = configuredWidgetUrl();
  const apiConfig = configuredApi();
  const mode = resolvedMode(apiConfig, widgetUrl);

  return {
    available: mode !== "unavailable",
    provider: provider(),
    mode,
    widgetUrl: mode === "widget" ? widgetUrl : null,
    xmrWidgetUrl: configuredXmrWidgetUrl(),
    depositWindowMinutes: PRIVATE_SEND_DEPOSIT_WINDOW_MINUTES,
    routeEtaMinutes: PRIVATE_SEND_ROUTE_ETA_MINUTES
  };
}

/** Operator checklist for the admin panel. Never returns secret values. */
export function getPrivateSendReadiness(): PrivateSendReadiness {
  const widgetUrl = configuredWidgetUrl();
  const apiConfig = configuredApi();
  const mode = resolvedMode(apiConfig, widgetUrl);
  const { partnerId } = partnerIds();

  return {
    enabled: isEnabled(),
    provider: provider(),
    mode,
    checks: [
      { key: "enabled", label: "Feature flag", ready: isEnabled(), detail: "PRIVATE_SEND_ENABLED must be true." },
      { key: "widget_url", label: "Widget URL", ready: Boolean(httpsUrl(process.env.PRIVATE_SEND_WIDGET_URL)), detail: "HTTPS widget URL from the partner." },
      { key: "partner_id", label: "Partner ID", ready: Boolean(partnerId), detail: "Referral partner ID for widget attribution." },
      { key: "account_id", label: "Account ID", ready: Boolean(partnerIds().accountId), detail: "Referral account ID for revenue share." },
      { key: "api_base_url", label: "API base URL", ready: Boolean(httpsUrl(process.env.PRIVATE_SEND_API_BASE_URL)), detail: "HTTPS API base URL from the partner portal." },
      { key: "api_key", label: "API key", ready: Boolean(process.env.PRIVATE_SEND_API_KEY?.trim()), detail: "Server-only provider API key." },
      { key: "api_secret", label: "API secret", ready: Boolean(process.env.PRIVATE_SEND_API_SECRET?.trim()), detail: "Server-only provider API secret." },
      { key: "xmr_lane", label: "XMR lane widget URL", ready: Boolean(httpsUrl(process.env.PRIVATE_SEND_XMR_WIDGET_URL)), detail: "Optional. HTTPS aggregator widget URL for Monero." }
    ]
  };
}
