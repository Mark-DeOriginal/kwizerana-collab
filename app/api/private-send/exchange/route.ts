import { getClientIp } from "@/lib/rate-limit";
import { getPrivateSendApiConfig } from "@/lib/private-send/config";
import { createHoudiniOrder } from "@/lib/private-send/houdini";
import { recordPrivateSendOrder } from "@/lib/private-send/records";
import { privateSendLog } from "@/lib/private-send/logging";
import { noStoreJson, privateSendErrorResponse, privateSendUnavailable, rateLimited } from "@/lib/private-send/api";
import {
  validateAmount,
  validateOptionalText,
  validateRecipient,
  validateTokenId
} from "@/lib/private-send/validation";

export const dynamic = "force-dynamic";

/**
 * Creates a provider order and returns the one-time deposit address to the
 * caller. The recipient address is used for this request only. It is never
 * stored, returned again, or logged.
 */
export async function POST(request: Request) {
  const limited = await rateLimited(request, "exchange", 10, 60_000);
  if (limited) return limited;
  if (!getPrivateSendApiConfig()) return privateSendUnavailable();

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return noStoreJson({ error: "Invalid request body." }, 400);
  }
  if (!body || typeof body !== "object") {
    return noStoreJson({ error: "Invalid request body." }, 400);
  }

  const amount = validateAmount(body.amount);
  const from = validateTokenId(body.from);
  const to = validateTokenId(body.to);
  const addressTo = validateRecipient(body.addressTo);
  const receiverTag = validateOptionalText(body.receiverTag, 128);
  const timezone = validateOptionalText(body.timezone, 64);
  const quoteId = validateOptionalText(body.quoteId, 160);
  const outQuoteId = validateOptionalText(body.outQuoteId, 160);

  if (!amount || !from || !to || !addressTo || receiverTag === null || timezone === null || quoteId === null || outQuoteId === null) {
    return noStoreJson({ error: "Check the amount, both assets, and the recipient address." }, 400);
  }
  if (from === to) {
    return noStoreJson({ error: "Choose two different assets." }, 400);
  }

  try {
    const order = await createHoudiniOrder({
      amount,
      from,
      to,
      addressTo,
      receiverTag,
      timezone,
      quoteId,
      outQuoteId,
      ip: getClientIp(request),
      userAgent: (request.headers.get("user-agent") ?? "").slice(0, 256)
    });

    try {
      await recordPrivateSendOrder(order);
    } catch {
      // The order exists at the provider. Do not fail the response, but log a
      // privacy-safe marker so an operator can reconcile it.
      privateSendLog("order_record_failed", { reference: order.reference, outcome: "RecordError" });
    }

    privateSendLog("order_created", {
      reference: order.reference,
      status: order.status,
      statusCode: order.statusCode
    });
    return noStoreJson({ order }, 201);
  } catch (error) {
    return privateSendErrorResponse(error, "exchange");
  }
}
