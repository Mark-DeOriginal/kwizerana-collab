"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Loader2, RefreshCw } from "lucide-react";
import { friendlyError, readJson } from "@/lib/client-request";

type ReadinessCheck = { key: string; label: string; ready: boolean; detail: string };
type Readiness = { enabled: boolean; provider: string; mode: string; checks: ReadinessCheck[] };
type Summary = { pendingProviderConfirmation: number; confirmed: number; paid: number; currency: string };
type RevenueStatus = "pending_provider_confirmation" | "confirmed" | "paid";
type Entry = {
  id: string;
  provider: string;
  providerReference: string;
  amount: string;
  currency: string;
  status: RevenueStatus;
  source: string;
  confirmedAt: string | null;
  paidAt: string | null;
  createdAt: string;
};
type OrderCount = { status: string; count: number };
type Payload = {
  readiness?: Readiness;
  summary?: Summary[];
  entries?: Entry[];
  orderCounts?: OrderCount[];
  error?: string;
};

const STATUS_LABELS: Record<RevenueStatus, string> = {
  pending_provider_confirmation: "Pending provider confirmation",
  confirmed: "Confirmed",
  paid: "Paid"
};

const SOURCE_LABELS: Record<string, string> = {
  provider_report: "Provider report",
  verified_webhook: "Verified webhook",
  operator_reconciliation: "Operator reconciliation"
};

function formatAmount(value: number | string, currency = "") {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return "—";
  return `${numeric.toLocaleString(undefined, { maximumFractionDigits: 6 })}${currency ? ` ${currency}` : ""}`;
}

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

export function PrivateSendAdminPanel() {
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [reference, setReference] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USDC");

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    if (!silent) setError("");
    try {
      const response = await fetch("/api/admin/private-send/revenue", { cache: "no-store" });
      const payload = (await readJson<Payload>(response)) ?? {};
      if (!response.ok) throw new Error(payload.error ?? "Unable to load Private Send records.");
      setData(payload);
    } catch (loadError: unknown) {
      if (!silent) setError(friendlyError(loadError, "Unable to load Private Send records."));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function recordEntry(event: React.FormEvent) {
    event.preventDefault();
    setActionError("");
    setMessage("");
    if (!reference.trim() || !amount.trim()) {
      setActionError("Enter the provider reference and the confirmed amount.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/admin/private-send/revenue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerReference: reference.trim(), amount: amount.trim(), currency: currency.trim() || "USDC" })
      });
      const payload = (await readJson<{ entry?: Entry; error?: string }>(response)) ?? {};
      if (!response.ok || !payload.entry) throw new Error(payload.error ?? "Unable to record revenue entry.");
      setReference("");
      setAmount("");
      setMessage("Revenue entry recorded as pending provider confirmation.");
      await load(true);
    } catch (saveError: unknown) {
      setActionError(friendlyError(saveError, "Unable to record revenue entry."));
    } finally {
      setSaving(false);
    }
  }

  async function advance(entry: Entry) {
    const nextStatus: RevenueStatus | null =
      entry.status === "pending_provider_confirmation" ? "confirmed" : entry.status === "confirmed" ? "paid" : null;
    if (!nextStatus) return;
    setActionError("");
    setMessage("");
    setBusyId(entry.id);
    try {
      const response = await fetch("/api/admin/private-send/revenue", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: Number(entry.id), status: nextStatus })
      });
      const payload = (await readJson<{ entry?: Entry; error?: string }>(response)) ?? {};
      if (!response.ok || !payload.entry) throw new Error(payload.error ?? "Unable to update revenue entry.");
      setMessage(`Entry ${entry.providerReference} is now ${STATUS_LABELS[nextStatus].toLowerCase()}.`);
      await load(true);
    } catch (updateError: unknown) {
      setActionError(friendlyError(updateError, "Unable to update revenue entry."));
    } finally {
      setBusyId(null);
    }
  }

  const readiness = data?.readiness;
  const summary = data?.summary ?? [];
  const entries = data?.entries ?? [];
  const orderCounts = data?.orderCounts ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Private Send</h2>
          <p className="mt-1 text-sm text-muted">Provider setup readiness and partner revenue reconciliation. Revenue is added only from provider-confirmed reports.</p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="flex h-9 items-center gap-2 border border-line bg-white px-3 text-xs font-semibold text-muted transition-colors hover:border-ocean hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Refresh
        </button>
      </div>

      {error && <div className="border border-coral/30 bg-coral/5 px-4 py-3 text-sm text-coral" role="alert">{error}</div>}
      {message && <div className="border border-moss/30 bg-moss/5 px-4 py-3 text-sm text-moss" role="status">{message}</div>}
      {actionError && <div className="border border-coral/30 bg-coral/5 px-4 py-3 text-sm text-coral" role="alert">{actionError}</div>}

      {loading && !data ? (
        <div className="flex items-center gap-2 py-10 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading Private Send records…
        </div>
      ) : (
        <>
          <section className="border border-line bg-white p-5">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
              <h3 className="text-lg font-semibold">Launch readiness</h3>
              <p className="text-xs text-muted">
                Provider: <span className="font-semibold text-ink">{readiness?.provider ?? "—"}</span> · Mode:{" "}
                <span className="font-semibold text-ink">{readiness?.mode ?? "unavailable"}</span> · Feature flag:{" "}
                <span className="font-semibold text-ink">{readiness?.enabled ? "on" : "off"}</span>
              </p>
            </div>
            <p className="mt-1 text-xs text-muted">Values come from server environment variables and are never shown here.</p>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {(readiness?.checks ?? []).map((check) => (
                <li key={check.key} className="flex items-start gap-2 border border-line bg-panel/40 px-3 py-2 text-sm">
                  {check.ready ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-moss" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-coral" aria-hidden="true" />
                  )}
                  <div>
                    <p className="font-semibold">{check.label}</p>
                    <p className="text-xs text-muted">{check.ready ? "Ready" : "Not set"} — {check.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {summary.length === 0 ? (
              <div className="border border-line bg-white p-5 text-sm text-muted sm:col-span-2 lg:col-span-3">
                No confirmed partner revenue recorded yet.
              </div>
            ) : (
              summary.map((row) => (
                <div key={row.currency} className="border border-line bg-white p-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">{row.currency} partner revenue</p>
                  <dl className="mt-3 space-y-1 text-sm">
                    <div className="flex justify-between gap-3"><dt className="text-muted">Pending provider confirmation</dt><dd className="font-semibold">{formatAmount(row.pendingProviderConfirmation)}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-muted">Confirmed</dt><dd className="font-semibold">{formatAmount(row.confirmed)}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-muted">Paid</dt><dd className="font-semibold">{formatAmount(row.paid)}</dd></div>
                  </dl>
                </div>
              ))
            )}
          </section>

          <section className="border border-line bg-white p-5">
            <h3 className="text-lg font-semibold">Provider orders by status</h3>
            <p className="mt-1 text-xs text-muted">Reference and status only. No wallet addresses are stored.</p>
            {orderCounts.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No provider orders recorded yet.</p>
            ) : (
              <ul className="mt-3 flex flex-wrap gap-2">
                {orderCounts.map((row) => (
                  <li key={row.status} className="border border-line bg-panel/40 px-3 py-1.5 text-xs">
                    <span className="font-semibold">{row.status}</span>: {row.count}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="border border-line bg-white p-5">
            <h3 className="text-lg font-semibold">Record provider-confirmed revenue</h3>
            <p className="mt-1 text-xs text-muted">Use the partner portal report or a payout statement. Never record an amount from a quote or an order status alone.</p>
            <form onSubmit={(event) => void recordEntry(event)} className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_140px_110px_auto]">
              <input
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                placeholder="Provider reference"
                autoComplete="off"
                className="h-10 border border-line bg-white px-3 font-mono text-xs outline-none focus:border-ocean"
              />
              <input
                value={amount}
                onChange={(event) => setAmount(event.target.value.replace(/[^\d.]/g, ""))}
                inputMode="decimal"
                placeholder="Amount"
                className="h-10 border border-line bg-white px-3 text-sm outline-none focus:border-ocean"
              />
              <input
                value={currency}
                onChange={(event) => setCurrency(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                placeholder="USDC"
                maxLength={12}
                className="h-10 border border-line bg-white px-3 text-sm outline-none focus:border-ocean"
              />
              <button
                type="submit"
                disabled={saving}
                className="flex h-10 items-center justify-center gap-2 bg-ink px-4 text-sm font-semibold text-white transition-colors hover:bg-ocean disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Record entry
              </button>
            </form>
          </section>

          <section className="border border-line bg-white">
            <div className="border-b border-line p-5">
              <h3 className="text-lg font-semibold">Revenue entries</h3>
              <p className="mt-1 text-xs text-muted">Entries move forward only: pending provider confirmation → confirmed → paid.</p>
            </div>
            {entries.length === 0 ? (
              <p className="p-5 text-sm text-muted">No revenue entries yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="border-b border-line bg-panel/40 text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Reference</th>
                      <th className="px-4 py-3 font-semibold">Amount</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Source</th>
                      <th className="px-4 py-3 font-semibold">Created</th>
                      <th className="px-4 py-3 font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((entry) => {
                      const nextStatus: RevenueStatus | null =
                        entry.status === "pending_provider_confirmation" ? "confirmed" : entry.status === "confirmed" ? "paid" : null;
                      return (
                        <tr key={entry.id} className="border-b border-line last:border-b-0">
                          <td className="px-4 py-3 font-mono text-xs break-all">{entry.providerReference}</td>
                          <td className="px-4 py-3 font-semibold">{formatAmount(entry.amount, entry.currency)}</td>
                          <td className="px-4 py-3">{STATUS_LABELS[entry.status] ?? entry.status}</td>
                          <td className="px-4 py-3 text-xs text-muted">{SOURCE_LABELS[entry.source] ?? entry.source}</td>
                          <td className="px-4 py-3 text-xs text-muted">{formatDate(entry.createdAt)}</td>
                          <td className="px-4 py-3">
                            {nextStatus ? (
                              <button
                                type="button"
                                onClick={() => void advance(entry)}
                                disabled={busyId === entry.id}
                                className="flex h-8 items-center gap-2 border border-line bg-white px-3 text-xs font-semibold text-ink transition-colors hover:border-ocean disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {busyId === entry.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                Mark {STATUS_LABELS[nextStatus].toLowerCase()}
                              </button>
                            ) : (
                              <span className="text-xs text-muted">Paid {formatDate(entry.paidAt)}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
