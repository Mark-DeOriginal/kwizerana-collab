import "server-only";

// Logging for Private Send must never contain wallet addresses, receiver tags,
// amounts, or provider credentials. Only allow-listed fields are written.

const ALLOWED_FIELDS = new Set([
  "provider",
  "reference",
  "status",
  "statusCode",
  "mode",
  "route",
  "outcome",
  "count"
]);

export function redactPrivateSendText(value: string): string {
  return value
    .replace(/0x[a-fA-F0-9]{16,}/g, "[redacted-address]")
    .replace(/(authorization|api[_-]?key|api[_-]?secret|secret)\s*[:=]\s*\S+/gi, "$1=[redacted]");
}

export function privateSendLog(event: string, fields: Record<string, unknown> = {}) {
  const safe: Record<string, unknown> = { scope: "private-send", event };
  for (const key of Object.keys(fields)) {
    if (!ALLOWED_FIELDS.has(key)) continue;
    const value = fields[key];
    if (typeof value === "string") safe[key] = redactPrivateSendText(value);
    else if (typeof value === "number" || typeof value === "boolean") safe[key] = value;
  }
  console.info(JSON.stringify(safe));
}
