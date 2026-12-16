const TOKEN_ID = /^[A-Za-z0-9:_-]{1,160}$/;
const AMOUNT = /^(?:0|[1-9]\d{0,19})(?:\.\d{1,18})?$/;
const REFERENCE = /^[A-Za-z0-9_-]{8,128}$/;

export function validateTokenId(value: unknown) {
  const token = typeof value === "string" ? value.trim() : "";
  return TOKEN_ID.test(token) ? token : null;
}

export function validateAmount(value: unknown) {
  const amount = typeof value === "string" ? value.trim() : "";
  if (!AMOUNT.test(amount) || Number(amount) <= 0) return null;
  return amount;
}

export function validateRecipient(value: unknown) {
  const address = typeof value === "string" ? value.trim() : "";
  // Exact network validation remains the provider's responsibility because it
  // supports many chains. This rejects empty/control-character payloads first.
  return address.length >= 3 && address.length <= 256 && !/[\u0000-\u001F\u007F\s]/.test(address) ? address : null;
}

export function validateOptionalText(value: unknown, maximumLength: number) {
  if (value === undefined || value === null || value === "") return undefined;
  const text = typeof value === "string" ? value.trim() : "";
  return text && text.length <= maximumLength && !/[\u0000-\u001F\u007F]/.test(text) ? text : null;
}

export function validatePrivateSendReference(value: string) {
  return REFERENCE.test(value) ? value : null;
}
