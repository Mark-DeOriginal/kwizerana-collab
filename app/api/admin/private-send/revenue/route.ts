import { NextResponse } from "next/server";
import { canAccessPrivateSendAdmin } from "@/lib/private-send/admin-auth";
import { getPrivateSendReadiness } from "@/lib/private-send/config";
import { getPrivateSendOrderCounts, getPrivateSendRevenueSummary } from "@/lib/private-send/records";
import { privateSendLog } from "@/lib/private-send/logging";
import {
  advanceRevenueEntry,
  listRevenueEntries,
  recordOperatorRevenueEntry
} from "@/lib/private-send/revenue";
import { validateAmount, validatePrivateSendReference } from "@/lib/private-send/validation";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const CURRENCY = /^[A-Z0-9]{2,12}$/;

function forbidden() {
  return NextResponse.json({ error: "Private Send admin access required." }, { status: 403 });
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Operator view: configuration readiness, provider-confirmed revenue, order counts. */
export async function GET() {
  if (!(await canAccessPrivateSendAdmin())) return forbidden();
  try {
    const [summary, entries, orderCounts] = await Promise.all([
      getPrivateSendRevenueSummary(),
      listRevenueEntries(100),
      getPrivateSendOrderCounts()
    ]);
    return NextResponse.json(
      { readiness: getPrivateSendReadiness(), summary, entries, orderCounts },
      { headers: NO_STORE }
    );
  } catch {
    return NextResponse.json({ error: "Unable to load Private Send records." }, { status: 500, headers: NO_STORE });
  }
}

/** Records a provider-confirmed revenue entry from an operator reconciliation. */
export async function POST(request: Request) {
  if (!(await canAccessPrivateSendAdmin())) return forbidden();
  const body = await readBody(request);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const providerReference = validatePrivateSendReference(
    typeof body.providerReference === "string" ? body.providerReference.trim() : ""
  );
  const rawAmount = typeof body.amount === "string" || typeof body.amount === "number" ? String(body.amount) : "";
  const amount = validateAmount(rawAmount);
  const rawCurrency = typeof body.currency === "string" && body.currency.trim() ? body.currency.trim().toUpperCase() : "USDC";

  if (!providerReference || !amount || !CURRENCY.test(rawCurrency)) {
    return NextResponse.json(
      { error: "Enter the provider reference, a positive amount, and the currency." },
      { status: 400 }
    );
  }

  const provider = getPrivateSendReadiness().provider;
  try {
    const entry = await recordOperatorRevenueEntry({ provider, providerReference, amount, currency: rawCurrency });
    privateSendLog("revenue_entry_recorded", { provider, reference: providerReference, status: entry.status });
    return NextResponse.json({ entry }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to record revenue entry." },
      { status: 400, headers: NO_STORE }
    );
  }
}

/** Moves a revenue entry forward: pending provider confirmation -> confirmed -> paid. */
export async function PATCH(request: Request) {
  if (!(await canAccessPrivateSendAdmin())) return forbidden();
  const body = await readBody(request);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const id = Number(body.id);
  const status = body.status;
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Choose a revenue entry." }, { status: 400 });
  }
  if (status !== "confirmed" && status !== "paid") {
    return NextResponse.json({ error: "Entries can move only to confirmed or paid." }, { status: 400 });
  }

  try {
    const entry = await advanceRevenueEntry(id, status);
    privateSendLog("revenue_entry_updated", {
      provider: entry.provider,
      reference: entry.providerReference,
      status: entry.status
    });
    return NextResponse.json({ entry }, { headers: NO_STORE });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to update revenue entry." },
      { status: 400, headers: NO_STORE }
    );
  }
}
