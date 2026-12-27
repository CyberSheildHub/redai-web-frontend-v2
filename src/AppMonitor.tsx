// src/AppMonitor.tsx — App Activity Monitor dashboard (one plugin, one screen).
// Works in the browser (view-only: account, trial, saved sessions) and inside the
// Red AI Android WebView, where window.RedAIMonitor is provided by the native VPN module.
import { useCallback, useEffect, useMemo, useState } from "react";

const BACKEND = "https://web.redai.cybersheildhub.org";
const TERMS_VERSION = "2026-10-22"; // must match MON_CONSENT_VERSION on the server
const POLL_MS = 3000;

// ---------- Native bridge contract (implemented by the Android VpnService module) ----------
export type Domain = {
  host: string;
  ip: string;
  port: number;
  protocol: string;
  connections: number;
  bytes_up: number;
  bytes_down: number;
  first_seen: string;
  last_seen: string;
};
export type AppRow = {
  package: string;
  label: string;
  connections: number;
  bytes_up: number;
  bytes_down: number;
  unfamiliar_domains: number;
  foreground_minutes: number;
  domains: Domain[];
};
export type Snapshot = { started_at: string; ended_at: string; source: string; apps: AppRow[] };
export interface RedAIMonitorBridge {
  start: () => Promise<void>; // requests VPN permission, then starts capture
  stop: () => Promise<void>;
  snapshot: () => Promise<Snapshot>;
}
declare global {
  interface Window {
    RedAIMonitor?: RedAIMonitorBridge;
  }
}

// ---------- Server shapes ----------
type Access = {
  premium: boolean;
  locked: boolean;
  used: number;
  limit: number;
  remaining: number | null;
  reset_at: string | null;
  window_hours: number;
};
type SessionRow = {
  session_id: string;
  created: string;
  data?: {
    started_at: string;
    ended_at: string;
    totals: {
      apps: number;
      connections: number;
      distinct_domains: number;
      bytes_up: number;
      bytes_down: number;
    };
  };
  review?: { generated_at?: string } | null;
};
type Review = { text: string; generated_at: string; model?: string };
type Detail = {
  session_id: string;
  created: string;
  data: Snapshot & { totals: NonNullable<SessionRow["data"]>["totals"] };
  review: Review | null;
};

const TERMS_SECTIONS: { title: string; body: string }[] = [
  {
    title: "What we collect",
    body:
      "Only while you press Start and while the VPN permission is on: the apps that made connections, the domains and IP addresses they contacted, ports, protocols, timestamps, connection counts, and upload and download volumes. Foreground time per app where Android allows it.",
  },
  {
    title: "What we do not collect or see",
    body:
      "We do not decrypt HTTPS or any other encrypted traffic, and we cannot read passwords, messages or files an app sends. Encrypted content stays encrypted.",
  },
  {
    title: "Where it goes",
    body:
      "Saved sessions are stored on Red AI servers under your account. If you ask for an AI review, a summary of the session (app names, domains, volumes) is sent to Anthropic's Claude model to generate it. Raw packets never leave your phone.",
  },
  {
    title: "How long we keep it",
    body:
      "Saved sessions are deleted automatically after 30 days. You can delete any session, or all of your monitor data and this consent, at any time from this screen.",
  },
  {
    title: "Your control",
    body:
      "Monitoring only runs while you have started it. Stop it at any time. Revoking the VPN permission in Android settings also stops it. This is an activity overview, not a guarantee that an app is safe or unsafe.",
  },
];

// ---------- Helpers ----------
function authHeaders(): Record<string, string> {
  let jwt = "";
  try {
    jwt = localStorage.getItem("redai_jwt") || "";
  } catch {
    jwt = "";
  }
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (jwt) h.Authorization = `Bearer ${jwt}`;
  return h;
}

async function api<T = any>(path: string, init: RequestInit = {}): Promise<{ status: number; body: T }> {
  const r = await fetch(`${BACKEND}${path}`, {
    ...init,
    headers: { ...authHeaders(), ...((init.headers as Record<string, string>) || {}) },
  });
  let body: any = {};
  try {
    body = await r.json();
  } catch {
    body = {};
  }
  return { status: r.status, body: body as T };
}

function fmtBytes(n: number): string {
  if (!n || n < 1024) return `${n || 0} B`;
  const units = ["KB", "MB", "GB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(1)} ${units[i]}`;
}

function fmtTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "—" : d.toLocaleString();
}

const card = "rounded-2xl border border-cyan-900/40 bg-slate-900/60 p-4";
const btn =
  "px-4 py-2 rounded-xl text-sm font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed";
const btnPrimary = `${btn} bg-cyan-500 text-slate-950 hover:bg-cyan-400`;
const btnGhost = `${btn} border border-cyan-800/60 text-cyan-200 hover:bg-cyan-900/30`;
const btnDanger = `${btn} border border-red-900/60 text-red-300 hover:bg-red-950/40`;

// ---------- Component ----------
export default function AppMonitor() {
  const [signedIn] = useState<boolean>(() => {
    try {
      return !!localStorage.getItem("redai_jwt");
    } catch {
      return false;
    }
  });
  const [consent, setConsent] = useState<boolean | null>(null);
  const [termsChecked, setTermsChecked] = useState(false);
  const [access, setAccess] = useState<Access | null>(null);
  const [monitoring, setMonitoring] = useState(false);
  const [live, setLive] = useState<Snapshot | null>(null);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [expandedApp, setExpandedApp] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [upgradeNeeded, setUpgradeNeeded] = useState(false);

  const hasBridge = typeof window !== "undefined" && !!window.RedAIMonitor;

  // Wraps every action: one busy flag, one error path, network failures handled.
  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  const loadAll = useCallback(async () => {
    const [c, a, s] = await Promise.all([
      api<{ accepted: boolean }>("/api/monitor/consent"),
      api<Access>("/api/monitor/access"),
      api<{ sessions: SessionRow[] }>("/api/monitor/sessions"),
    ]);
    if (c.status === 200) setConsent(!!c.body.accepted);
    if (a.status === 200) setAccess(a.body);
    if (s.status === 200) setSessions(s.body.sessions || []);
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    loadAll().catch(() => setError("Couldn't reach the server. Check your connection."));
  }, [signedIn, loadAll]);

  // Poll the native bridge while monitoring is on.
  useEffect(() => {
    if (!monitoring || !window.RedAIMonitor) return;
    let alive = true;
    const tick = async () => {
      try {
        const snap = await window.RedAIMonitor!.snapshot();
        if (alive) setLive(snap);
      } catch {
        /* keep last snapshot; the native side reports its own errors */
      }
    };
    tick();
    const id = window.setInterval(tick, POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [monitoring]);

  const liveTotals = useMemo(() => {
    const apps = live?.apps ?? [];
    const hosts = new Set<string>();
    let connections = 0;
    let up = 0;
    let down = 0;
    let unfamiliar = 0;
    for (const a of apps) {
      connections += a.connections;
      up += a.bytes_up;
      down += a.bytes_down;
      unfamiliar += a.unfamiliar_domains;
      for (const d of a.domains) if (d.host) hosts.add(d.host);
    }
    return { apps: apps.length, connections, up, down, domains: hosts.size, unfamiliar };
  }, [live]);

  const sortedApps = useMemo(
    () => [...(live?.apps ?? [])].sort((a, b) => b.bytes_up - a.bytes_up),
    [live]
  );

  // ----- Actions -----
  const acceptTerms = () =>
    run("consent", async () => {
      const r = await api<any>("/api/monitor/consent", {
        method: "POST",
        body: JSON.stringify({ accept: true, version: TERMS_VERSION }),
      });
      if (r.status === 200) {
        setConsent(true);
        setTermsChecked(false);
        setNotice("Terms accepted.");
      } else {
        setError(r.body?.error || "Couldn't save your acceptance.");
      }
    });

  const startMonitoring = () =>
    run("start", async () => {
      if (!window.RedAIMonitor) {
        setError("Live capture runs in the Red AI Android app. Open it there to monitor your apps.");
        return;
      }
      // Server meters the trial first; if locked, the phone never starts capturing.
      const r = await api<any>("/api/monitor/start", { method: "POST", body: "{}" });
      if (r.status === 402) {
        setAccess(r.body);
        setUpgradeNeeded(true);
        setError(r.body.error || "Trial used up.");
        return;
      }
      if (r.status === 403) {
        setConsent(false);
        setError(r.body.error || "Accept the terms first.");
        return;
      }
      if (r.status !== 200) {
        setError(r.body.error || "Couldn't start monitoring.");
        return;
      }
      setAccess(r.body);
      try {
        await window.RedAIMonitor.start();
        setLive(null);
        setMonitoring(true);
        setNotice("Monitoring started.");
      } catch {
        setError("VPN permission wasn't granted, so monitoring didn't start.");
      }
    });

  const stopMonitoring = () =>
    run("stop", async () => {
      try {
        await window.RedAIMonitor?.stop();
      } finally {
        setMonitoring(false);
      }
      setNotice("Monitoring stopped. Save the session to keep a record and get a review.");
    });

  const refreshSessions = async () => {
    const s = await api<{ sessions: SessionRow[] }>("/api/monitor/sessions");
    if (s.status === 200) setSessions(s.body.sessions || []);
  };

  const saveSession = () =>
    run("save", async () => {
      if (!live || live.apps.length === 0) {
        setError("Nothing captured yet. Start monitoring and use some apps first.");
        return;
      }
      const r = await api<any>("/api/monitor/sessions", { method: "POST", body: JSON.stringify(live) });
      if (r.status === 403) {
        setConsent(false);
        setError(r.body.error || "Accept the terms first.");
        return;
      }
      if (r.status !== 201 && r.status !== 200) {
        setError(r.body.error || "Couldn't save the session.");
        return;
      }
      setNotice("Session saved.");
      await refreshSessions();
    });

  const openDetail = (sid: string) =>
    run("open", async () => {
      const r = await api<any>(`/api/monitor/sessions/${sid}`);
      if (r.status !== 200) {
        setError("Couldn't open that session.");
        return;
      }
      setDetail(r.body as Detail);
      setExpandedApp(null);
    });

  const reviewSession = (sid: string) =>
    run("review", async () => {
      const r = await api<any>(`/api/monitor/sessions/${sid}/review`, { method: "POST", body: "{}" });
      if (r.status === 402) {
        setUpgradeNeeded(true);
        setError(r.body.error || "AI review is a Premium feature.");
        return;
      }
      if (r.status !== 200) {
        setError(r.body.error || "Review failed. Try again.");
        return;
      }
      setDetail((d) => (d && d.session_id === sid ? { ...d, review: r.body.review } : d));
      await refreshSessions();
    });

  const downloadReport = (sid: string) =>
    run("report", async () => {
      const r = await fetch(`${BACKEND}/api/monitor/sessions/${sid}/report`, { headers: authHeaders() });
      if (r.status === 402) {
        setUpgradeNeeded(true);
        setError("PDF reports are a Premium feature.");
        return;
      }
      if (!r.ok) {
        setError("Couldn't create the report.");
        return;
      }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `redai-app-report-${sid}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    });

  const deleteSession = (sid: string) =>
    run("delete", async () => {
      const r = await api(`/api/monitor/sessions/${sid}`, { method: "DELETE" });
      if (r.status !== 200) {
        setError("Couldn't delete that session.");
        return;
      }
      setDetail((d) => (d && d.session_id === sid ? null : d));
      setSessions((list) => list.filter((s) => s.session_id !== sid));
      setNotice("Session deleted.");
    });

  const deleteAllData = () => {
    if (!window.confirm("Delete all App Monitor sessions and your consent? This can't be undone.")) return;
    run("wipe", async () => {
      try {
        await window.RedAIMonitor?.stop();
      } catch {
        /* still wipe server data */
      }
      setMonitoring(false);
      const r = await api<any>("/api/monitor/data", { method: "DELETE" });
      if (r.status !== 200) {
        setError("Couldn't delete your data. Try again.");
        return;
      }
      setSessions([]);
      setDetail(null);
      setLive(null);
      setConsent(false);
      setNotice(`Deleted ${r.body.sessions_deleted ?? 0} session(s) and your consent.`);
    });
  };

  const upgrade = () =>
    run("upgrade", async () => {
      const r = await api<any>("/api/subscription/init", { method: "POST" });
      if (r.status === 200 && r.body.authorization_url) {
        window.location.href = r.body.authorization_url;
        return;
      }
      setError("Couldn't start checkout. Try again.");
    });

  // ----- Render -----
  if (!signedIn) {
    return (
      <div className="min-h-full p-4 text-slate-200">
        <div className={card}>
          <h2 className="text-cyan-300 font-bold text-lg">📡 App Monitor</h2>
          <p className="mt-2 text-sm text-slate-400">Sign in to use App Monitor.</p>
        </div>
      </div>
    );
  }

  const premium = !!access?.premium;
  const locked = !!access?.locked;

  return (
    <div className="min-h-full p-4 space-y-4 text-slate-200">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-cyan-300 font-bold text-lg tracking-wide">📡 App Monitor</h2>
        {access && (
          <span
            className={`text-xs px-2.5 py-1 rounded-full border ${
              premium
                ? "border-emerald-700/60 text-emerald-300"
                : "border-cyan-800/60 text-cyan-200"
            }`}
          >
            {premium ? "Premium" : `Free trial · ${access.remaining ?? 0}/${access.limit} left`}
          </span>
        )}
      </div>

      {/* Banners */}
      {error && (
        <div className="rounded-xl border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-900/60 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      {/* Consent gate */}
      {consent === false && (
        <div className={card}>
          <h3 className="font-semibold text-slate-100">Before you start</h3>
          <p className="mt-1 text-xs text-slate-400">Terms version {TERMS_VERSION}</p>
          <div className="mt-3 space-y-3">
            {TERMS_SECTIONS.map((s) => (
              <div key={s.title}>
                <div className="text-sm font-semibold text-cyan-200">{s.title}</div>
                <p className="text-sm text-slate-400">{s.body}</p>
              </div>
            ))}
          </div>
          <label className="mt-4 flex items-start gap-2 text-sm text-slate-300">
            <input
              type="checkbox"
              className="mt-1"
              checked={termsChecked}
              onChange={(e) => setTermsChecked(e.target.checked)}
            />
            <span>I have read the App Monitor terms and agree to them.</span>
          </label>
          <button
            className={`${btnPrimary} mt-4 w-full`}
            disabled={!termsChecked || busy === "consent"}
            onClick={acceptTerms}
          >
            {busy === "consent" ? "Saving…" : "Accept and continue"}
          </button>
        </div>
      )}

      {consent === true && (
        <>
          {/* Trial / lock status */}
          {access && !premium && (
            <div className={card}>
              {locked ? (
                <>
                  <div className="font-semibold text-amber-300">Free trial used up</div>
                  <p className="mt-1 text-sm text-slate-400">
                    You can monitor again after {fmtTime(access.reset_at)}, or upgrade to Premium now for
                    unlimited monitoring, AI reviews and PDF reports.
                  </p>
                </>
              ) : (
                <p className="text-sm text-slate-400">
                  {access.remaining} of {access.limit} free monitoring starts left in each rolling{" "}
                  {access.window_hours}-hour window.
                </p>
              )}
              {(locked || upgradeNeeded) && (
                <button className={`${btnPrimary} mt-3 w-full`} disabled={busy === "upgrade"} onClick={upgrade}>
                  {busy === "upgrade" ? "Opening checkout…" : "Upgrade to Premium"}
                </button>
              )}
            </div>
          )}

          {/* Controls */}
          <div className={`${card} space-y-3`}>
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-100">Live monitoring</span>
              <span
                className={`text-xs px-2 py-0.5 rounded-full ${
                  monitoring ? "bg-emerald-900/50 text-emerald-300" : "bg-slate-800 text-slate-400"
                }`}
              >
                {monitoring ? "● Monitoring" : hasBridge ? "Idle" : "View only"}
              </span>
            </div>
            {!hasBridge && (
              <p className="text-xs text-slate-500">
                Live capture runs in the Red AI Android app. You can still review and report on saved
                sessions here.
              </p>
            )}
            <div className="flex gap-2">
              {!monitoring ? (
                <button
                  className={`${btnPrimary} flex-1`}
                  disabled={!hasBridge || busy === "start" || locked}
                  onClick={startMonitoring}
                >
                  {busy === "start" ? "Starting…" : "Start monitoring"}
                </button>
              ) : (
                <button className={`${btnDanger} flex-1`} disabled={busy === "stop"} onClick={stopMonitoring}>
                  Stop monitoring
                </button>
              )}
              <button
                className={btnGhost}
                disabled={!live || live.apps.length === 0 || busy === "save"}
                onClick={saveSession}
              >
                {busy === "save" ? "Saving…" : "Save session"}
              </button>
            </div>
          </div>

          {/* Live stats */}
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: "Apps active", value: String(liveTotals.apps) },
              { label: "Connections", value: String(liveTotals.connections) },
              { label: "Domains", value: String(liveTotals.domains) },
              { label: "Unfamiliar", value: String(liveTotals.unfamiliar) },
              { label: "Uploaded", value: fmtBytes(liveTotals.up) },
              { label: "Downloaded", value: fmtBytes(liveTotals.down) },
            ].map((t) => (
              <div key={t.label} className={card}>
                <div className="text-xs text-slate-500">{t.label}</div>
                <div className="mt-1 text-lg font-bold text-cyan-200">{t.value}</div>
              </div>
            ))}
          </div>

          {/* Apps */}
          <div className={card}>
            <h3 className="text-sm font-semibold text-slate-100">Apps (by upload)</h3>
            {sortedApps.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">
                {monitoring ? "Waiting for app activity…" : "No activity captured yet."}
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {sortedApps.map((a) => {
                  const open = expandedApp === a.package;
                  return (
                    <li key={a.package} className="rounded-xl border border-slate-800 bg-slate-950/40">
                      <button
                        className="w-full text-left px-3 py-2 flex items-center justify-between gap-2"
                        onClick={() => setExpandedApp(open ? null : a.package)}
                      >
                        <span className="min-w-0">
                          <span className="block text-sm text-slate-100 truncate">{a.label || a.package}</span>
                          <span className="block text-xs text-slate-500 truncate">
                            {a.connections} conn · ↑ {fmtBytes(a.bytes_up)} · ↓ {fmtBytes(a.bytes_down)}
                            {a.unfamiliar_domains > 0 ? ` · ${a.unfamiliar_domains} unfamiliar` : ""}
                          </span>
                        </span>
                        <span className="text-slate-500 text-xs">{open ? "▲" : "▼"}</span>
                      </button>
                      {open && (
                        <div className="px-3 pb-3 space-y-1">
                          {a.domains.length === 0 && <p className="text-xs text-slate-500">No domains recorded.</p>}
                          {a.domains.slice(0, 50).map((d, i) => (
                            <div key={`${d.host}-${d.ip}-${d.port}-${i}`} className="text-xs text-slate-400 flex justify-between gap-2">
                              <span className="truncate">{d.host || d.ip}:{d.port} {d.protocol}</span>
                              <span className="shrink-0">{d.connections} · {fmtBytes(d.bytes_up + d.bytes_down)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Saved sessions */}
          <div className={card}>
            <h3 className="text-sm font-semibold text-slate-100">Saved sessions</h3>
            {sessions.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">No saved sessions yet.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {sessions.map((s) => (
                  <li key={s.session_id}>
                    <button
                      className="w-full text-left rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2 hover:border-cyan-800/60"
                      onClick={() => openDetail(s.session_id)}
                    >
                      <span className="block text-sm text-slate-100">{fmtTime(s.data?.started_at || s.created)}</span>
                      <span className="block text-xs text-slate-500">
                        {s.data?.totals.apps ?? 0} apps · {s.data?.totals.connections ?? 0} conn ·{" "}
                        {s.review?.generated_at ? "reviewed" : "not reviewed"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {detail && (
              <div className="mt-4 rounded-xl border border-cyan-900/40 p-3 space-y-3">
                <div className="text-sm text-slate-100">
                  Session {detail.session_id} · {fmtTime(detail.data.started_at)} → {fmtTime(detail.data.ended_at)}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button className={btnPrimary} disabled={busy === "review"} onClick={() => reviewSession(detail.session_id)}>
                    {busy === "review" ? "Reviewing…" : detail.review ? "Re-run AI review" : "AI review"}
                  </button>
                  <button className={btnGhost} disabled={busy === "report"} onClick={() => downloadReport(detail.session_id)}>
                    {busy === "report" ? "Preparing…" : "Download PDF"}
                  </button>
                  <button className={btnDanger} disabled={busy === "delete"} onClick={() => deleteSession(detail.session_id)}>
                    Delete
                  </button>
                </div>
                {detail.review ? (
                  <div className="text-sm text-slate-300 whitespace-pre-wrap leading-relaxed">{detail.review.text}</div>
                ) : (
                  <p className="text-xs text-slate-500">No AI review yet.</p>
                )}
              </div>
            )}
          </div>

          {/* Data control */}
          <div className="pt-2">
            <button className={`${btnDanger} w-full`} disabled={busy === "wipe"} onClick={deleteAllData}>
              {busy === "wipe" ? "Deleting…" : "Delete all my App Monitor data"}
            </button>
          </div>
        </>
      )}

      {consent === null && signedIn && <p className="text-sm text-slate-500">Loading…</p>}
    </div>
  );
}
