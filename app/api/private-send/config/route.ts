import { NextResponse } from "next/server";
import { getPrivateSendPublicConfig } from "@/lib/private-send/config";

export const dynamic = "force-dynamic";

/**
 * Delivers only the public widget configuration. Provider API credentials and
 * incomplete configuration details never leave the server.
 */
export async function GET() {
  return NextResponse.json(getPrivateSendPublicConfig(), {
    headers: { "Cache-Control": "no-store" }
  });
}
