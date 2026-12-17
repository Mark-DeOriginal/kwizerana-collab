import "server-only";

import { NextResponse } from "next/server";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { PrivateSendProviderError, PrivateSendUnavailableError } from "@/lib/private-send/houdini";
import { privateSendLog, redactPrivateSendText } from "@/lib/private-send/logging";

const NO_STORE = { "Cache-Control": "no-store" };

export function noStoreJson(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(data, { status, headers: { ...NO_STORE, ...headers } });
}

export async function rateLimited(request: Request, scope: string, limit: number, windowMs: number): Promise<NextResponse | null> {
  const ip = getClientIp(request);
  const result = await rateLimit(`private-send:${scope}:${ip}`, limit, windowMs);
  if (result.ok) return null;
  return noStoreJson(
    { error: "Too many requests. Wait a moment and try again." },
    429,
    { "Retry-After": String(result.retryAfterSeconds) }
  );
}

export function privateSendUnavailable(): NextResponse {
  return noStoreJson({ error: "Private Send is not available right now." }, 503);
}

export function privateSendErrorResponse(error: unknown, route: string): NextResponse {
  privateSendLog("request_failed", {
    route,
    outcome: error instanceof Error ? error.name : "UnknownError"
  });
  if (error instanceof PrivateSendUnavailableError) return privateSendUnavailable();
  if (error instanceof PrivateSendProviderError) {
    return noStoreJson({ error: redactPrivateSendText(error.message) }, 502);
  }
  return noStoreJson({ error: "Private Send could not complete this request. Try again." }, 500);
}
