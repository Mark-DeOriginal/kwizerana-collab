"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ArrowUpRight, Clock3, ShieldCheck } from "lucide-react";
import { friendlyError, readJson } from "@/lib/client-request";
import { PrivateSendApi } from "@/components/private-send/PrivateSendApi";

type PrivateSendConfig = {
  available: boolean;
  provider: string;
  mode: "widget" | "api" | "unavailable";
  widgetUrl: string | null;
  xmrWidgetUrl: string | null;
  depositWindowMinutes: number;
  routeEtaMinutes: { min: number; max: number };
};

export function PrivateSendPanel() {
  const [config, setConfig] = useState<PrivateSendConfig | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadConfig() {
      try {
        const response = await fetch("/api/private-send/config", { cache: "no-store" });
        const payload = (await readJson<PrivateSendConfig>(response)) ?? null;
        if (!response.ok || !payload) throw new Error("Private Send is temporarily unavailable.");
        if (active) setConfig(payload);
      } catch (loadError: unknown) {
        if (active) setError(friendlyError(loadError, "Private Send is temporarily unavailable."));
      }
    }

    void loadConfig();
    return () => { active = false; };
  }, []);

  const providerName = config?.provider === "houdini" ? "Houdini" : "our routing partner";
  const depositWindowMinutes = config?.depositWindowMinutes ?? 30;
  const eta = config?.routeEtaMinutes ?? { min: 15, max: 45 };
  const routeNotes = [
    { icon: ShieldCheck, title: "A separate route", body: "Private Send does not use or change your P2P escrow trade." },
    {
      icon: Clock3,
      title: "Plan for the route",
      body: `The deposit deadline is usually ${depositWindowMinutes} minutes. A route usually takes ${eta.min} to ${eta.max} minutes. The provider sets the exact times for each order.`
    },
    { icon: AlertTriangle, title: "Privacy has limits", body: "A partner route is not a guarantee of anonymity. Review the provider details before sending funds." }
  ];
  const hasWidgetLane = Boolean(config?.widgetUrl || config?.xmrWidgetUrl);

  return (
    <div className="bg-[#fbfcfa] text-ink">
      <section className="mx-auto max-w-[1180px] px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-moss">Private Send</p>
          <h1 className="mt-5 text-4xl font-semibold leading-[1.02] tracking-[-0.04em] sm:text-6xl">Send across chains with a privacy-focused route.</h1>
          <p className="mt-6 max-w-2xl text-base leading-7 text-muted sm:text-lg sm:leading-8">
            This is a separate, partner-powered routing experience. It does not use Kwizerana P2P escrow and is not a guarantee of anonymity.
          </p>
        </div>

        <div className="mt-12 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-h-[440px] border border-line bg-white shadow-tight">
            {config === null && !error ? (
              <div className="space-y-5 p-6" aria-busy="true" aria-label="Loading Private Send">
                <div className="h-5 w-36 animate-pulse bg-panel" />
                <div className="h-12 w-full animate-pulse bg-panel" />
                <div className="h-12 w-full animate-pulse bg-panel" />
                <div className="h-28 w-full animate-pulse bg-panel" />
                <span className="sr-only">Loading Private Send.</span>
              </div>
            ) : config?.mode === "api" ? (
              <PrivateSendApi config={config} />
            ) : config && hasWidgetLane ? (
              <div className="min-h-[620px]">
                {config.widgetUrl && (
                  <iframe
                    title={`${providerName} Private Send`}
                    src={config.widgetUrl}
                    className="min-h-[620px] w-full border-0 bg-[#333]"
                    referrerPolicy="no-referrer"
                    allow="clipboard-read; clipboard-write"
                  />
                )}
                {config.xmrWidgetUrl && (
                  <div className={config.widgetUrl ? "border-t border-line" : ""}>
                    <p className="border-b border-line bg-panel/60 px-5 py-3 text-sm font-semibold">Monero lane</p>
                    <iframe
                      title="Private Send Monero (XMR)"
                      src={config.xmrWidgetUrl}
                      className="min-h-[620px] w-full border-0 bg-[#333]"
                      referrerPolicy="no-referrer"
                      allow="clipboard-read; clipboard-write"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="flex min-h-[440px] flex-col justify-between p-6 sm:p-8">
                <div>
                  <p className="text-sm font-semibold text-ocean">Preparing Private Send</p>
                  <h2 className="mt-3 text-2xl font-semibold tracking-tight">This route is not available yet.</h2>
                  <p className="mt-3 max-w-lg text-sm leading-6 text-muted">
                    We are completing the provider setup and launch checks before accepting any deposits. No private-send order can be created from this page yet.
                  </p>
                  {error && <p className="mt-4 text-sm font-semibold text-coral" role="alert">{error}</p>}
                </div>
                <div className="border-t border-line pt-5 text-sm text-muted">
                  When available, this panel will display the provider&apos;s quote, deposit deadline, route status, and support reference before you send funds.
                </div>
              </div>
            )}
          </div>

          <aside className="h-fit border border-line bg-panel/50 p-5 sm:p-6">
            <p className="text-sm font-semibold">Before you use Private Send</p>
            <div className="mt-5 space-y-5">
              {routeNotes.map(({ icon: Icon, title, body }) => (
                <div key={title} className="flex gap-3">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-ocean" aria-hidden="true" />
                  <div><p className="text-sm font-semibold">{title}</p><p className="mt-1 text-xs leading-5 text-muted">{body}</p></div>
                </div>
              ))}
            </div>
            <a href="#private-send-disclosure" className="mt-7 inline-flex items-center gap-1 text-sm font-semibold text-ocean hover:text-ink">
              Read the disclosure <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </aside>
        </div>
      </section>

      <section id="private-send-disclosure" className="border-t border-line bg-white">
        <div className="mx-auto grid max-w-[1180px] gap-8 px-4 py-12 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div><h2 className="text-2xl font-semibold tracking-tight">Know what this service is.</h2><p className="mt-3 text-sm leading-6 text-muted">Private Send is provided through an external routing partner. Supported assets, destinations, eligibility, timing, and route outcomes are set by that partner for each order.</p></div>
          <div><h2 className="text-2xl font-semibold tracking-tight">Keep your details private.</h2><p className="mt-3 text-sm leading-6 text-muted">Kwizerana is designed not to retain recipient or deposit addresses for this feature. Do not share wallet recovery phrases, private keys, or sensitive identity information in support messages.</p></div>
        </div>
      </section>
    </div>
  );
}
