"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Copy, Loader2, RefreshCw } from "lucide-react";
import { friendlyError, readJson } from "@/lib/client-request";
import {
  isPrivateSendStatus,
  isTerminalPrivateSendStatus,
  privateSendStatusLabel,
  type PrivateSendStatus
} from "@/lib/private-send/status";

type Token = {
  id: string;
  symbol: string;
  displayName: string;
  networkName: string;
  networkShortName: string;
  memoNeeded: boolean;
};

type Quote = {
  amountIn: number;
  amountOut: number;
  min: number;
  max: number;
  durationMinutes: number;
  quoteId: string | null;
  outQuoteId: string | null;
};

type Order = {
  reference: string;
  depositAddress: string;
  depositTag: string | null;
  expiresAt: string | null;
  statusCode: number;
  status: PrivateSendStatus;
  amountIn: number | null;
  amountOut: number | null;
  inSymbol: string | null;
  outSymbol: string | null;
  etaMinutes: number | null;
};

type Props = {
  config: {
    provider: string;
    depositWindowMinutes: number;
    routeEtaMinutes: { min: number; max: number };
  };
  comingSoon?: boolean;
};

const COMING_SOON_MESSAGE = "Private Send is still being built. Check back soon.";

function tokenLabel(token: Token) {
  const network = token.networkShortName || token.networkName;
  return `${token.symbol} · ${network}`;
}

function formatAmount(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return value.toLocaleString(undefined, { maximumFractionDigits: 8 });
}

function formatDuration(minutes: number | null | undefined) {
  if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes <= 0) return null;
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

function formatRemaining(milliseconds: number) {
  if (milliseconds <= 0) return "0:00";
  const totalSeconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function statusTone(status: PrivateSendStatus) {
  if (status === "delivered") return "border-moss/30 bg-moss/5 text-moss";
  if (status === "expired" || status === "paused" || status === "refunded") return "border-coral/30 bg-coral/5 text-coral";
  return "border-ocean/30 bg-ocean/5 text-ocean";
}

export function PrivateSendApi({ config, comingSoon = false }: Props) {
  const providerName = config.provider === "houdini" ? "Houdini" : "our routing partner";

  const [tokens, setTokens] = useState<Token[]>([]);
  const [tokensLoading, setTokensLoading] = useState(!comingSoon);
  const [tokensError, setTokensError] = useState("");

  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [amount, setAmount] = useState("");
  const [addressTo, setAddressTo] = useState("");
  const [receiverTag, setReceiverTag] = useState("");

  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState("");

  const [order, setOrder] = useState<Order | null>(null);
  const [exchangeLoading, setExchangeLoading] = useState(false);
  const [exchangeError, setExchangeError] = useState("");
  const [statusError, setStatusError] = useState("");
  const [statusRefreshing, setStatusRefreshing] = useState(false);
  const [copied, setCopied] = useState<"" | "address" | "reference">("");
  const [now, setNow] = useState(() => Date.now());

  const loadTokens = useCallback(async () => {
    if (comingSoon) {
      setTokensLoading(false);
      return;
    }
    setTokensLoading(true);
    setTokensError("");
    try {
      const response = await fetch("/api/private-send/tokens", { cache: "no-store" });
      const payload = (await readJson<{ tokens?: Token[]; error?: string }>(response)) ?? {};
      if (!response.ok || !payload.tokens) throw new Error(payload.error ?? "Assets could not be loaded.");
      const list = [...payload.tokens].sort((a, b) => a.symbol.localeCompare(b.symbol) || a.networkName.localeCompare(b.networkName));
      setTokens(list);
      setFromId((current) => current || list[0]?.id || "");
      setToId((current) => current || list.find((token) => token.id !== (list[0]?.id ?? ""))?.id || "");
    } catch (error: unknown) {
      setTokensError(friendlyError(error, "Assets could not be loaded."));
    } finally {
      setTokensLoading(false);
    }
  }, [comingSoon]);

  useEffect(() => {
    void loadTokens();
  }, [loadTokens]);

  const fromToken = tokens.find((token) => token.id === fromId) ?? null;
  const toToken = tokens.find((token) => token.id === toId) ?? null;

  useEffect(() => {
    if (!order?.expiresAt || isTerminalPrivateSendStatus(order.status)) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [order?.expiresAt, order?.status]);

  const refreshStatus = useCallback(async () => {
    const reference = order?.reference;
    if (!reference) return;
    setStatusRefreshing(true);
    try {
      const response = await fetch(`/api/private-send/status/${encodeURIComponent(reference)}`, { cache: "no-store" });
      const payload = (await readJson<{ order?: Order; error?: string }>(response)) ?? {};
      const next = payload.order;
      if (!response.ok || !next) throw new Error(payload.error ?? "Status could not be refreshed.");
      setOrder((current) =>
        current && current.reference === reference
          ? { ...current, ...next, depositAddress: current.depositAddress, depositTag: current.depositTag }
          : current
      );
      setStatusError("");
    } catch (error: unknown) {
      setStatusError(friendlyError(error, "Status could not be refreshed."));
    } finally {
      setStatusRefreshing(false);
    }
  }, [order?.reference]);

  useEffect(() => {
    const reference = order?.reference;
    const status = order?.status;
    if (!reference || !status || isTerminalPrivateSendStatus(status)) return;
    const timer = setInterval(() => void refreshStatus(), 10_000);
    return () => clearInterval(timer);
  }, [order?.reference, order?.status, refreshStatus]);

  function clearQuote() {
    setQuote(null);
    setQuoteError("");
  }

  function handleFromChange(value: string) {
    setFromId(value);
    clearQuote();
  }

  function handleToChange(value: string) {
    setToId(value);
    clearQuote();
  }

  function handleAmountChange(value: string) {
    setAmount(value.replace(/[^\d.]/g, ""));
    clearQuote();
  }

  async function requestQuote() {
    if (comingSoon) {
      setQuoteError(COMING_SOON_MESSAGE);
      setExchangeError("");
      return;
    }
    if (!amount.trim() || !fromId || !toId) {
      setQuoteError("Enter an amount and choose both assets.");
      return;
    }
    setQuoteLoading(true);
    setQuoteError("");
    setExchangeError("");
    try {
      const params = new URLSearchParams({ amount: amount.trim(), from: fromId, to: toId });
      const response = await fetch(`/api/private-send/quote?${params.toString()}`, { cache: "no-store" });
      const payload = (await readJson<{ quote?: Quote; error?: string }>(response)) ?? {};
      if (!response.ok || !payload.quote) throw new Error(payload.error ?? "No route is available for this pair.");
      setQuote(payload.quote);
    } catch (error: unknown) {
      setQuote(null);
      setQuoteError(friendlyError(error, "No route is available for this pair."));
    } finally {
      setQuoteLoading(false);
    }
  }

  async function createOrder() {
    if (comingSoon) {
      setExchangeError(COMING_SOON_MESSAGE);
      return;
    }
    if (!quote) {
      setExchangeError("Get a quote before you create an order.");
      return;
    }
    const recipient = addressTo.trim();
    if (recipient.length < 3) {
      setExchangeError("Enter the recipient address for the destination network.");
      return;
    }
    setExchangeLoading(true);
    setExchangeError("");
    try {
      const timezone = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined;
      const response = await fetch("/api/private-send/exchange", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: amount.trim(),
          from: fromId,
          to: toId,
          addressTo: recipient,
          receiverTag: receiverTag.trim() || undefined,
          timezone,
          quoteId: quote.quoteId || undefined,
          outQuoteId: quote.outQuoteId || undefined
        })
      });
      const payload = (await readJson<{ order?: Order; error?: string }>(response)) ?? {};
      if (!response.ok || !payload.order) throw new Error(payload.error ?? "The order could not be created.");
      setOrder(payload.order);
      setAddressTo("");
      setReceiverTag("");
      clearQuote();
      setStatusError("");
      setNow(Date.now());
    } catch (error: unknown) {
      setExchangeError(friendlyError(error, "The order could not be created."));
    } finally {
      setExchangeLoading(false);
    }
  }

  async function copyValue(value: string, kind: "address" | "reference") {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      // Clipboard access can be blocked by the browser. The value stays visible.
    }
  }

  function startNewOrder() {
    setOrder(null);
    setStatusError("");
    setExchangeError("");
    clearQuote();
  }

  const status = order && isPrivateSendStatus(order.status) ? order.status : "waiting_for_deposit";
  const isTerminal = isTerminalPrivateSendStatus(status);
  const expiresAtMs = order?.expiresAt ? new Date(order.expiresAt).getTime() : NaN;
  const remainingMs = Number.isFinite(expiresAtMs) ? expiresAtMs - now : NaN;
  const routeTime = formatDuration(quote?.durationMinutes);
  const orderEta = formatDuration(order?.etaMinutes);

  return (
    <div className="space-y-8 p-6 sm:p-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-moss">Private Send</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight">Create a private route</h2>
        <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
          Routes are provided by {providerName}. Kwizerana keeps only your order reference and status. Your recipient address is not saved.
        </p>
        <p className="mt-2 text-xs text-muted">
          Deposit deadline: about {config.depositWindowMinutes} minutes after order creation. Route time: usually {config.routeEtaMinutes.min} to {config.routeEtaMinutes.max} minutes.
        </p>
      </div>

      {order ? (
        <div className="space-y-5">
          <div className={`border p-5 ${statusTone(status)}`}>
            <p className="text-xs font-semibold uppercase tracking-wide">Order status</p>
            <p className="mt-1 text-lg font-semibold" role="status">{privateSendStatusLabel(status)}</p>
            {status === "expired" && (
              <p className="mt-2 text-sm">The provider deposit window closed. Do not send funds to this order. Create a new order if you still want this route.</p>
            )}
            {status === "paused" && (
              <p className="mt-2 text-sm">The provider paused this order. Contact support and give your order reference. Do not open a second order for the same send.</p>
            )}
            {status === "waiting_for_deposit" && Number.isFinite(remainingMs) && (
              <p className="mt-2 text-sm font-semibold">
                {remainingMs > 0 ? `Send your deposit within ${formatRemaining(remainingMs)}.` : "The deposit deadline has passed. Refresh the status in a moment."}
              </p>
            )}
            {statusError && <p className="mt-2 text-sm font-semibold text-coral" role="alert">{statusError}</p>}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void refreshStatus()}
                disabled={statusRefreshing}
                className="flex h-9 items-center gap-2 border border-line bg-white px-3 text-xs font-semibold text-ink transition-colors hover:border-ocean disabled:cursor-not-allowed disabled:opacity-50"
              >
                {statusRefreshing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Refresh status
              </button>
              {!isTerminal && <span className="text-xs text-muted">Status updates automatically every 10 seconds.</span>}
              {isTerminal && (
                <button
                  type="button"
                  onClick={startNewOrder}
                  className="flex h-9 items-center gap-2 bg-ink px-3 text-xs font-semibold text-white transition-colors hover:bg-ocean"
                >
                  Start a new order
                </button>
              )}
            </div>
          </div>

          <dl className="grid gap-4 border border-line bg-panel/40 p-5 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Order reference</dt>
              <dd className="mt-1 flex items-center gap-2 font-mono text-xs break-all">
                {order.reference}
                <button type="button" onClick={() => void copyValue(order.reference, "reference")} className="text-muted hover:text-ink" aria-label="Copy order reference">
                  {copied === "reference" ? <Check className="h-3.5 w-3.5 text-moss" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </dd>
            </div>
            {order.status === "waiting_for_deposit" && order.depositAddress && (
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Deposit address</dt>
                <dd className="mt-1 flex items-center gap-2 font-mono text-xs break-all">
                  {order.depositAddress}
                  <button type="button" onClick={() => void copyValue(order.depositAddress, "address")} className="text-muted hover:text-ink" aria-label="Copy deposit address">
                    {copied === "address" ? <Check className="h-3.5 w-3.5 text-moss" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </dd>
                {order.depositTag && <dd className="mt-1 font-mono text-xs">Tag / memo: {order.depositTag}</dd>}
              </div>
            )}
            {(order.inSymbol || order.amountIn !== null) && (
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted">You send</dt>
                <dd className="mt-1">{formatAmount(order.amountIn)} {order.inSymbol ?? ""}</dd>
              </div>
            )}
            {(order.outSymbol || order.amountOut !== null) && (
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Recipient gets (estimated)</dt>
                <dd className="mt-1">{formatAmount(order.amountOut)} {order.outSymbol ?? ""}</dd>
              </div>
            )}
            {orderEta && (
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Estimated route time</dt>
                <dd className="mt-1">{orderEta}</dd>
              </div>
            )}
            {Number.isFinite(expiresAtMs) && order.status === "waiting_for_deposit" && (
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Deposit deadline</dt>
                <dd className="mt-1">{new Date(expiresAtMs).toLocaleString()}</dd>
              </div>
            )}
          </dl>

          <p className="flex items-start gap-2 text-xs leading-5 text-muted">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-coral" aria-hidden="true" />
            Send only the asset and amount shown above. Kwizerana does not save your recipient address, so you must enter it again for a new order.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {tokensLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted" aria-busy="true">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading supported assets…
            </div>
          ) : tokensError ? (
            <div className="border border-coral/30 bg-coral/5 px-4 py-3 text-sm text-coral" role="alert">
              <p>{tokensError}</p>
              <button type="button" onClick={() => void loadTokens()} className="mt-2 text-xs font-semibold underline">Try again</button>
            </div>
          ) : tokens.length < 2 && !comingSoon ? (
            <p className="text-sm text-muted">No private route assets are available right now. Try again later.</p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="font-semibold">You send</span>
                  <select
                    value={fromId}
                    onChange={(event) => handleFromChange(event.target.value)}
                    className="mt-1 h-11 w-full border border-line bg-white px-3 text-sm outline-none focus:border-ocean"
                  >
                    {tokens.length === 0 ? (
                      <option value="">Select an asset</option>
                    ) : tokens.map((token) => (
                      <option key={token.id} value={token.id}>{tokenLabel(token)}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="font-semibold">Recipient gets</span>
                  <select
                    value={toId}
                    onChange={(event) => handleToChange(event.target.value)}
                    className="mt-1 h-11 w-full border border-line bg-white px-3 text-sm outline-none focus:border-ocean"
                  >
                    {tokens.length === 0 ? (
                      <option value="">Select an asset</option>
                    ) : tokens.map((token) => (
                      <option key={token.id} value={token.id}>{tokenLabel(token)}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block text-sm">
                <span className="font-semibold">Amount you send{fromToken ? ` (${fromToken.symbol})` : ""}</span>
                <input
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => handleAmountChange(event.target.value)}
                  placeholder="0.00"
                  className="mt-1 h-11 w-full border border-line bg-white px-3 text-sm outline-none focus:border-ocean"
                />
              </label>

              <div>
                <button
                  type="button"
                  onClick={() => void requestQuote()}
                  disabled={quoteLoading}
                  className="flex h-11 items-center justify-center gap-2 bg-ink px-5 text-sm font-semibold text-white transition-colors hover:bg-ocean disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {quoteLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                  Get quote
                </button>
                {quoteError && <p className={`mt-3 text-sm font-semibold ${comingSoon ? "text-ocean" : "text-coral"}`} role={comingSoon ? "status" : "alert"}>{quoteError}</p>}
              </div>

              {quote && (
                <div className="border border-line bg-panel/40 p-5 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Quote</p>
                  <p className="mt-2 text-lg font-semibold">
                    {formatAmount(quote.amountIn)} {fromToken?.symbol ?? ""} → about {formatAmount(quote.amountOut)} {toToken?.symbol ?? ""}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-muted">
                    Limits: {formatAmount(quote.min)} to {formatAmount(quote.max)} {fromToken?.symbol ?? ""}.
                    {routeTime ? ` Route time: about ${routeTime}.` : ""} Quotes can change until the order is created.
                  </p>
                </div>
              )}

              <div className="grid gap-4">
                <label className="block text-sm">
                  <span className="font-semibold">Recipient address{toToken ? ` (${toToken.networkName})` : ""}</span>
                  <input
                    value={addressTo}
                    onChange={(event) => setAddressTo(event.target.value)}
                    placeholder="Destination wallet address"
                    autoComplete="off"
                    spellCheck={false}
                    className="mt-1 h-11 w-full border border-line bg-white px-3 font-mono text-xs outline-none focus:border-ocean"
                  />
                  <span className="mt-1 block text-xs text-muted">Used for this order only. It is not saved and not shown again.</span>
                </label>
                {toToken?.memoNeeded && (
                  <label className="block text-sm">
                    <span className="font-semibold">Recipient tag or memo</span>
                    <input
                      value={receiverTag}
                      onChange={(event) => setReceiverTag(event.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      className="mt-1 h-11 w-full border border-line bg-white px-3 font-mono text-xs outline-none focus:border-ocean"
                    />
                    <span className="mt-1 block text-xs text-muted">This network needs a tag or memo. An order without it may not be delivered.</span>
                  </label>
                )}
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => void createOrder()}
                  disabled={exchangeLoading || (!quote && !comingSoon)}
                  className="flex h-11 items-center justify-center gap-2 bg-ocean px-5 text-sm font-semibold text-white transition-colors hover:bg-ink disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {exchangeLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                  Create order
                </button>
                {!quote && !comingSoon && <p className="mt-2 text-xs text-muted">Get a quote first. You will see the deposit address and deadline before you send funds.</p>}
                {exchangeError && <p className={`mt-3 text-sm font-semibold ${comingSoon ? "text-ocean" : "text-coral"}`} role={comingSoon ? "status" : "alert"}>{exchangeError}</p>}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
