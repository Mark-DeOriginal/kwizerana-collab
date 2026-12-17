import { dbQuery, ensureDatabase, isDatabaseConfigured } from "@/lib/db";

type Bucket = { count: number; resetAt: number };
type RateLimitResult = { ok: boolean; retryAfterSeconds: number };

const memoryStore = new Map<string, Bucket>();

function memoryRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const bucket = memoryStore.get(key);

  if (!bucket || bucket.resetAt <= now) {
    memoryStore.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterSeconds: 0 };
  }

  bucket.count += 1;
  if (bucket.count > limit) {
    return { ok: false, retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000) };
  }

  return { ok: true, retryAfterSeconds: 0 };
}

/**
 * Shared fixed-window rate limiter. Uses the Postgres/Neon database so limits
 * apply across all server instances. Falls back to an in-memory store only
 * when the database is not reachable, so login still works during an outage.
 */
export async function rateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<RateLimitResult> {
  if (!isDatabaseConfigured()) return memoryRateLimit(key, limit, windowMs);

  try {
    await ensureDatabase();
    const rows = await dbQuery<{ blocked: boolean; retry_after: number }>(
      `INSERT INTO app_rate_limits (key, count, reset_at)
       VALUES ($1, 1, NOW() + ($3::DOUBLE PRECISION * INTERVAL '1 millisecond'))
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN app_rate_limits.reset_at <= NOW() THEN 1 ELSE app_rate_limits.count + 1 END,
         reset_at = CASE WHEN app_rate_limits.reset_at <= NOW() THEN EXCLUDED.reset_at ELSE app_rate_limits.reset_at END
       RETURNING count > $2::INTEGER AS blocked,
                 GREATEST(CEIL(EXTRACT(EPOCH FROM (reset_at - NOW()))), 0)::INTEGER AS retry_after`,
      [key, limit, windowMs]
    );
    const row = rows[0];
    if (!row) return memoryRateLimit(key, limit, windowMs);
    return { ok: !row.blocked, retryAfterSeconds: row.blocked ? row.retry_after : 0 };
  } catch {
    // Do not log the key (may contain an IP address). Fall back locally.
    console.error("Rate limit store unavailable; using local fallback.");
    return memoryRateLimit(key, limit, windowMs);
  }
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip") ?? "unknown";
}
