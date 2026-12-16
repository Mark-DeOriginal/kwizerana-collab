import "server-only";

import { getPrivateSendApiConfig } from "@/lib/private-send/config";
import type { PrivateSendStatus } from "@/lib/private-send/status";

export type { PrivateSendStatus };

export type PrivateSendToken = {
  id: string;
  symbol: string;
  displayName: string;
  networkName: string;
  networkShortName: string;
  memoNeeded: boolean;
};

export type PrivateSendQuote = {
  amountIn: number;
  amountOut: number;
  min: number;
  max: number;
  durationMinutes: number;
  quoteId: string | null;
  outQuoteId: string | null;
};

export type PrivateSendOrder = {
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

export class PrivateSendUnavailableError extends Error {}
export class PrivateSendProviderError extends Error {}

type HoudiniToken = {
  id?: unknown;
  symbol?: unknown;
  displayName?: unknown;
  name?: unknown;
  network?: { name?: unknown; shortName?: unknown; memoNeeded?: unknown };
};

type HoudiniQuote = {
  amountIn?: unknown;
  amountOut?: unknown;
  min?: unknown;
  max?: unknown;
  duration?: unknown;
  quoteId?: unknown;
  outQuoteId?: unknown;
};

type HoudiniOrder = {
  houdiniId?: unknown;
  senderAddress?: unknown;
  senderTag?: unknown;
  expires?: unknown;
  status?: unknown;
  inAmount?: unknown;
  outAmount?: unknown;
  inSymbol?: unknown;
  outSymbol?: unknown;
  eta?: unknown;
};

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asFiniteNumber(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

export function privateSendStatusFromCode(value: unknown): { code: number; status: PrivateSendStatus } {
  const code = Math.trunc(asFiniteNumber(value) ?? 0);
  if (code === 4) return { code, status: "delivered" };
  if (code === 5) return { code, status: "expired" };
  if (code === 7) return { code, status: "refunded" };
  if (code === 6 || code === 8 || code === -1) return { code, status: "paused" };
  if (code === 1) return { code, status: "deposit_received" };
  if (code === 2 || code === 3) return { code, status: "processing" };
  return { code, status: "waiting_for_deposit" };
}

async function houdini<T>(path: string, init: RequestInit = {}): Promise<T> {
  const config = getPrivateSendApiConfig();
  if (!config) throw new PrivateSendUnavailableError("Private Send is not configured.");

  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `${config.apiKey}:${config.apiSecret}`,
        "Content-Type": "application/json",
        ...(init.headers ?? {})
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000)
    });
  } catch {
    throw new PrivateSendProviderError("The routing partner could not be reached.");
  }

  if (!response.ok) {
    throw new PrivateSendProviderError("The routing partner could not prepare this route.");
  }

  try {
    return await response.json() as T;
  } catch {
    throw new PrivateSendProviderError("The routing partner returned an invalid response.");
  }
}

function apiAccountId() {
  const config = getPrivateSendApiConfig();
  if (!config) throw new PrivateSendUnavailableError("Private Send is not configured.");
  return config.accountId;
}

export async function listHoudiniTokens(): Promise<PrivateSendToken[]> {
  const response = await houdini<HoudiniToken[]>("/tokens?page=1&pageSize=1000");
  if (!Array.isArray(response)) throw new PrivateSendProviderError("The routing partner returned an invalid asset list.");

  return response.flatMap((token) => {
    const id = asString(token.id);
    const symbol = asString(token.symbol);
    if (!id || !symbol) return [];
    return [{
      id,
      symbol,
      displayName: asString(token.displayName) ?? asString(token.name) ?? symbol,
      networkName: asString(token.network?.name) ?? "Unknown network",
      networkShortName: asString(token.network?.shortName) ?? "",
      memoNeeded: token.network?.memoNeeded === true
    }];
  });
}

export async function getHoudiniQuote(input: { amount: string; from: string; to: string }): Promise<PrivateSendQuote> {
  const parameters = new URLSearchParams({ amount: input.amount, from: input.from, to: input.to, anonymous: "true" });
  const response = await houdini<HoudiniQuote[] | { quotes?: HoudiniQuote[] }>(`/quote?${parameters.toString()}`);
  const quotes = Array.isArray(response) ? response : response.quotes;
  const quote = Array.isArray(quotes) ? quotes[0] : undefined;
  if (!quote) throw new PrivateSendProviderError("No private route is currently available for this pair.");

  const amountIn = asFiniteNumber(quote.amountIn);
  const amountOut = asFiniteNumber(quote.amountOut);
  const min = asFiniteNumber(quote.min);
  const max = asFiniteNumber(quote.max);
  if (amountIn === null || amountOut === null || min === null || max === null) {
    throw new PrivateSendProviderError("The routing partner returned an incomplete quote.");
  }
  return {
    amountIn,
    amountOut,
    min,
    max,
    durationMinutes: asFiniteNumber(quote.duration) ?? 0,
    quoteId: asString(quote.quoteId),
    outQuoteId: asString(quote.outQuoteId)
  };
}

export async function createHoudiniOrder(input: {
  amount: string;
  from: string;
  to: string;
  addressTo: string;
  receiverTag?: string;
  timezone?: string;
  ip: string;
  userAgent: string;
  quoteId?: string;
  outQuoteId?: string;
}): Promise<PrivateSendOrder> {
  const response = await houdini<HoudiniOrder>("/exchange", {
    method: "POST",
    body: JSON.stringify({
      amount: input.amount,
      from: input.from,
      to: input.to,
      addressTo: input.addressTo,
      receiverTag: input.receiverTag || undefined,
      anonymous: true,
      walletId: apiAccountId(),
      ip: input.ip,
      userAgent: input.userAgent,
      timezone: input.timezone || undefined,
      inQuoteId: input.quoteId || undefined,
      outQuoteId: input.outQuoteId || undefined
    })
  });
  return mapOrder(response, true);
}

export async function getHoudiniOrder(reference: string): Promise<PrivateSendOrder> {
  const response = await houdini<HoudiniOrder>(`/status?${new URLSearchParams({ id: reference }).toString()}`);
  return mapOrder(response, false, reference);
}

function mapOrder(order: HoudiniOrder, includeDepositAddress: boolean, fallbackReference?: string): PrivateSendOrder {
  const reference = asString(order.houdiniId) ?? fallbackReference ?? null;
  const depositAddress = asString(order.senderAddress);
  if (!reference || (includeDepositAddress && !depositAddress)) {
    throw new PrivateSendProviderError("The routing partner returned an incomplete order.");
  }
  const status = privateSendStatusFromCode(order.status);
  return {
    reference,
    depositAddress: includeDepositAddress ? depositAddress ?? "" : "",
    depositTag: includeDepositAddress ? asString(order.senderTag) : null,
    expiresAt: asString(order.expires),
    statusCode: status.code,
    status: status.status,
    amountIn: asFiniteNumber(order.inAmount),
    amountOut: asFiniteNumber(order.outAmount),
    inSymbol: asString(order.inSymbol),
    outSymbol: asString(order.outSymbol),
    etaMinutes: asFiniteNumber(order.eta)
  };
}
