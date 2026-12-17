import { getPrivateSendApiConfig } from "@/lib/private-send/config";
import { getHoudiniOrder } from "@/lib/private-send/houdini";
import { updatePrivateSendOrderStatus } from "@/lib/private-send/records";
import { privateSendLog } from "@/lib/private-send/logging";
import { noStoreJson, privateSendErrorResponse, privateSendUnavailable, rateLimited } from "@/lib/private-send/api";
import { validatePrivateSendReference } from "@/lib/private-send/validation";

export const dynamic = "force-dynamic";

/** Returns provider lifecycle status for one order reference. No addresses. */
export async function GET(request: Request, context: { params: Promise<{ reference: string }> }) {
  const limited = await rateLimited(request, "status", 120, 60_000);
  if (limited) return limited;
  if (!getPrivateSendApiConfig()) return privateSendUnavailable();

  const { reference: rawReference } = await context.params;
  const reference = validatePrivateSendReference(rawReference ?? "");
  if (!reference) {
    return noStoreJson({ error: "Enter a valid order reference." }, 400);
  }

  try {
    const order = await getHoudiniOrder(reference);
    try {
      await updatePrivateSendOrderStatus(order);
    } catch {
      privateSendLog("status_record_failed", { reference, outcome: "RecordError" });
    }
    return noStoreJson({ order });
  } catch (error) {
    return privateSendErrorResponse(error, "status");
  }
}
