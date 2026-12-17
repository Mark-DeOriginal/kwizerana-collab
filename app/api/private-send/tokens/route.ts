import { getPrivateSendApiConfig } from "@/lib/private-send/config";
import { listHoudiniTokens } from "@/lib/private-send/houdini";
import { noStoreJson, privateSendErrorResponse, privateSendUnavailable, rateLimited } from "@/lib/private-send/api";

export const dynamic = "force-dynamic";

/** Lists provider assets for the branded Private Send form. Server-only credentials. */
export async function GET(request: Request) {
  const limited = await rateLimited(request, "tokens", 60, 60_000);
  if (limited) return limited;
  if (!getPrivateSendApiConfig()) return privateSendUnavailable();

  try {
    return noStoreJson({ tokens: await listHoudiniTokens() });
  } catch (error) {
    return privateSendErrorResponse(error, "tokens");
  }
}
