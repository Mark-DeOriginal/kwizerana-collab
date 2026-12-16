import "server-only";

import { dbQuery, ensureDatabase } from "@/lib/db";

export type PrivateSendRevenueStatus = "pending_provider_confirmation" | "confirmed" | "paid";
export type PrivateSendRevenueSource = "provider_report" | "verified_webhook" | "operator_reconciliation";

export type PrivateSendRevenueEntry = {
  id: string;
  provider: string;
  providerReference: string;
  amount: string;
  currency: string;
  status: PrivateSendRevenueStatus;
  source: PrivateSendRevenueSource;
  confirmedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type RevenueRow = {
  id: string;
  provider: string;
  provider_reference: string;
  amount: string;
  currency: string;
  status: PrivateSendRevenueStatus;
  source: PrivateSendRevenueSource;
  confirmed_at: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
};

const COLUMNS = `id::TEXT AS id, provider, provider_reference, amount::TEXT AS amount, currency, status, source,
  confirmed_at, paid_at, created_at, updated_at`;

const NEXT_STATUS: Record<PrivateSendRevenueStatus, PrivateSendRevenueStatus | null> = {
  pending_provider_confirmation: "confirmed",
  confirmed: "paid",
  paid: null
};

function mapEntry(row: RevenueRow): PrivateSendRevenueEntry {
  return {
    id: row.id,
    provider: row.provider,
    providerReference: row.provider_reference,
    amount: String(row.amount),
    currency: row.currency,
    status: row.status,
    source: row.source,
    confirmedAt: row.confirmed_at,
    paidAt: row.paid_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export async function listRevenueEntries(limit = 100): Promise<PrivateSendRevenueEntry[]> {
  await ensureDatabase();
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 200);
  const rows = await dbQuery<RevenueRow>(
    `SELECT ${COLUMNS} FROM private_send_revenue_entries ORDER BY created_at DESC LIMIT $1`,
    [safeLimit]
  );
  return rows.map(mapEntry);
}

/**
 * Records an operator-entered revenue entry from a provider-confirmed report.
 * It always starts as pending_provider_confirmation; it is never created by a
 * quote, page view, or provider order response.
 */
export async function recordOperatorRevenueEntry(input: {
  provider: string;
  providerReference: string;
  amount: string;
  currency: string;
}): Promise<PrivateSendRevenueEntry> {
  await ensureDatabase();
  const rows = await dbQuery<RevenueRow>(
    `INSERT INTO private_send_revenue_entries (provider, provider_reference, amount, currency, status, source)
     VALUES ($1, $2, $3::NUMERIC, $4, 'pending_provider_confirmation', 'operator_reconciliation')
     ON CONFLICT (provider, provider_reference) DO NOTHING
     RETURNING ${COLUMNS}`,
    [input.provider, input.providerReference, input.amount, input.currency]
  );
  if (!rows[0]) throw new Error("This provider reference is already recorded.");
  return mapEntry(rows[0]);
}

/** Moves an entry forward only: pending -> confirmed -> paid. */
export async function advanceRevenueEntry(
  id: number,
  nextStatus: PrivateSendRevenueStatus
): Promise<PrivateSendRevenueEntry> {
  await ensureDatabase();
  const currentRows = await dbQuery<{ status: PrivateSendRevenueStatus }>(
    `SELECT status FROM private_send_revenue_entries WHERE id = $1`,
    [id]
  );
  const current = currentRows[0];
  if (!current) throw new Error("Revenue entry not found.");
  if (NEXT_STATUS[current.status] !== nextStatus) {
    throw new Error(`An entry cannot move from ${current.status} to ${nextStatus}.`);
  }
  const rows = await dbQuery<RevenueRow>(
    `UPDATE private_send_revenue_entries
        SET status = $2,
            confirmed_at = CASE WHEN $2 = 'confirmed' THEN COALESCE(confirmed_at, NOW()) ELSE confirmed_at END,
            paid_at = CASE WHEN $2 = 'paid' THEN COALESCE(paid_at, NOW()) ELSE paid_at END,
            updated_at = NOW()
      WHERE id = $1
      RETURNING ${COLUMNS}`,
    [id, nextStatus]
  );
  if (!rows[0]) throw new Error("Revenue entry not found.");
  return mapEntry(rows[0]);
}

export function isNextRevenueStatus(status: PrivateSendRevenueStatus, target: PrivateSendRevenueStatus) {
  return NEXT_STATUS[status] === target;
}
