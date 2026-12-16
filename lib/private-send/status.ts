// Shared between server routes and client components. Keep this file free of
// server-only imports.

export type PrivateSendStatus =
  | "waiting_for_deposit"
  | "deposit_received"
  | "processing"
  | "delivered"
  | "expired"
  | "paused"
  | "refunded";

export const PRIVATE_SEND_STATUS_LABELS: Record<PrivateSendStatus, string> = {
  waiting_for_deposit: "Waiting for your deposit",
  deposit_received: "Deposit received",
  processing: "Making it private and sending to the recipient",
  delivered: "Delivered",
  expired: "Expired — the deposit window closed",
  paused: "Paused — contact the provider support team with your order reference",
  refunded: "Refunded"
};

const TERMINAL_STATUSES = new Set<PrivateSendStatus>(["delivered", "expired", "paused", "refunded"]);

export function isTerminalPrivateSendStatus(status: PrivateSendStatus) {
  return TERMINAL_STATUSES.has(status);
}

export function privateSendStatusLabel(status: PrivateSendStatus) {
  return PRIVATE_SEND_STATUS_LABELS[status] ?? "Waiting for your deposit";
}

export function isPrivateSendStatus(value: unknown): value is PrivateSendStatus {
  return typeof value === "string" && value in PRIVATE_SEND_STATUS_LABELS;
}
