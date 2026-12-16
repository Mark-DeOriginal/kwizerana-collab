import { randomUUID } from "crypto";
import { dbQuery, ensureDatabase } from "@/lib/db";
import type { PrivateSendOrder, PrivateSendStatus } from "@/lib/private-send/houdini";
import { isTerminalPrivateSendStatus } from "@/lib/private-send/status";

export { isTerminalPrivateSendStatus };

/** Persists only a provider reference and lifecycle metadata, never either wallet address. */
export async function recordPrivateSendOrder(order: PrivateSendOrder, provider = "houdini") {
  await ensureDatabase();
  await dbQuery(
    `INSERT INTO private_send_orders (id, provider, provider_order_id, status, provider_status_code, expires_at, completed_at)
     VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $4 IN ('delivered', 'expired', 'paused', 'refunded') THEN NOW() ELSE NULL END)
     ON CONFLICT (provider, provider_order_id) DO UPDATE SET
       status = EXCLUDED.status,
       provider_status_code = EXCLUDED.provider_status_code,
       expires_at = COALESCE(EXCLUDED.expires_at, private_send_orders.expires_at),
       completed_at = CASE WHEN EXCLUDED.status IN ('delivered', 'expired', 'paused', 'refunded') THEN COALESCE(private_send_orders.completed_at, NOW()) ELSE private_send_orders.completed_at END,
       updated_at = NOW()`,
    [
      `ps_${randomUUID()}`,
      provider,
      order.reference,
      order.status,
      order.statusCode,
      order.expiresAt || null
    ]
  );
}

/** Updates a known order only. Unknown references never create a row. */
export async function updatePrivateSendOrderStatus(order: PrivateSendOrder, provider = "houdini") {
  await ensureDatabase();
  const rows = await dbQuery<{ id: string }>(
    `UPDATE private_send_orders
        SET status = $1,
            provider_status_code = $2,
            expires_at = COALESCE($3, expires_at),
            completed_at = CASE WHEN $1 IN ('delivered', 'expired', 'paused', 'refunded') THEN COALESCE(completed_at, NOW()) ELSE completed_at END,
            updated_at = NOW()
      WHERE provider = $4 AND provider_order_id = $5
      RETURNING id`,
    [order.status, order.statusCode, order.expiresAt || null, provider, order.reference]
  );
  return rows.length > 0;
}

export async function getPrivateSendOrderCounts(): Promise<{ status: PrivateSendStatus; count: number }[]> {
  await ensureDatabase();
  const rows = await dbQuery<{ status: string; count: string }>(
    `SELECT status, COUNT(*)::TEXT AS count FROM private_send_orders GROUP BY status ORDER BY status`
  );
  return rows.map((row) => ({ status: row.status as PrivateSendStatus, count: Number(row.count) }));
}

export type PrivateSendRevenueSummary = {
  pendingProviderConfirmation: number;
  confirmed: number;
  paid: number;
  currency: string;
};

/** Provider-confirmed revenue only. A route or quote must never create revenue. */
export async function getPrivateSendRevenueSummary(): Promise<PrivateSendRevenueSummary[]> {
  await ensureDatabase();
  const rows = await dbQuery<{ currency: string; pending: string; confirmed: string; paid: string }>(
    `SELECT currency,
      COALESCE(SUM(amount) FILTER (WHERE status = 'pending_provider_confirmation'), 0)::TEXT AS pending,
      COALESCE(SUM(amount) FILTER (WHERE status = 'confirmed'), 0)::TEXT AS confirmed,
      COALESCE(SUM(amount) FILTER (WHERE status = 'paid'), 0)::TEXT AS paid
     FROM private_send_revenue_entries
     GROUP BY currency
     ORDER BY currency`
  );
  return rows.map((row) => ({
    currency: row.currency,
    pendingProviderConfirmation: Number(row.pending),
    confirmed: Number(row.confirmed),
    paid: Number(row.paid)
  }));
}
