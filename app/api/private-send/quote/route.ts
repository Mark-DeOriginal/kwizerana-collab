import { getPrivateSendApiConfig } from "@/lib/private-send/config";
import { getHoudiniQuote } from "@/lib/private-send/houdini";
import { noStoreJson, privateSendErrorResponse, privateSendUnavailable, rateLimited } from "@/lib/private-send/api";
import { validateAmount, validateTokenId } from "@/lib/private-send/validation";

export const dynamic = "force-dynamic";

/** Returns a provider quote. A quote is never stored and never creates revenue. */
export async function GET(request: Request) {
  const limited = await rateLimited(request, "quote", 60, 60_000);
  if (limited) return limited;
  if (!getPrivateSendApiConfig()) return privateSendUnavailable();

  const { searchParams } = new URL(request.url);
  const amount = validateAmount(searchParams.get("amount"));
  const from = validateTokenId(searchParams.get("from"));
  const to = validateTokenId(searchParams.get("to"));

  if (!amount || !from || !to) {
    return noStoreJson({ error: "Enter a valid amount and choose both assets." }, 400);
  }
  if (from === to) {
    return noStoreJson({ error: "Choose two different assets." }, 400);
  }

  try {
    const quote = await getHoudiniQuote({ amount, from, to });
    return noStoreJson({ quote });
  } catch (error) {
    return privateSendErrorResponse(error, "quote");
  }
}
