import { useState, useEffect, useRef } from "react";
import { io, Socket } from "socket.io-client";

const BACKEND_URL = "https://web.redai.cybersheildhub.org";

const SCAN_TYPES = [
  { id: "quick", label: "Quick", desc: "5 ports · ~3s", icon: "⚡" },
  { id: "full", label: "Full", desc: "17 ports · ~15s", icon: "🔬" },
  { id: "stealth", label: "Stealth", desc: "3 ports · ~2s", icon: "👁" },
];

const THREAT_COLORS: Record<string, string> = {
  low:      "#22c55e",
  medium:   "#f59e0b",
  high:     "#ef4444",
  critical: "#dc2626",
};

const THREAT_BG: Record<string, string> = {
  low:      "rgba(34,197,94,0.08)",
  medium:   "rgba(245,158,11,0.08)",
  high:     "rgba(239,68,68,0.08)",
  critical: "rgba(220,38,38,0.12)",
};

function useSavedToken() {
  return localStorage.getItem("redai_jwt") || "";
}

// ── Animated score ring ──────────────────────────────────────
function ScoreRing({ score, level }: { score: number; level: string }) {
  const r = 44;
  const circ = 2 * Math.PI * r;
  const fill = circ - (score / 100) * circ;
  const color = THREAT_COLORS[level] || "#22c55e";

  return (
    <svg width="110" height="110" viewBox="0 0 110 110">
      <circle cx="55" cy="55" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="8" />
      <circle
        cx="55" cy="55" r={r}
        fill="none"
        stroke={color}
        strokeWidth="8"
        strokeLinecap="round"
        strokeDasharray={circ}
        strokeDashoffset={fill}
        transform="rotate(-90 55 55)"
        style={{ transition: "stroke-dashoffset 1s cubic-bezier(.4,0,.2,1), stroke 0.5s" }}
      />
      <text x="55" y="50" textAnchor="middle" fill={color} fontSize="22" fontWeight="700" fontFamily="'DM Mono', monospace">{score}</text>
      <text x="55" y="67" textAnchor="middle" fill="rgba(255,255,255,0.45)" fontSize="11" fontFamily="'DM Mono', monospace">/100</text>
    </svg>
  );
}

// ── Latency sparkline ────────────────────────────────────────
function Sparkline({ samples }: { samples: number[] }) {
  if (!samples || samples.length < 2) return null;
  const w = 120, h = 32;
  const max = Math.max(...samples, 1);
  const pts = samples.map((v, i) =>
    `${(i / (samples.length - 1)) * w},${h - (v / max) * (h - 4)}`
  ).join(" ");
  return (
    <svg width={w} height={h} style={{ opacity: 0.8 }}>
      <polyline points={pts} fill="none" stroke="#00e5ff" strokeWidth="1.5" strokeLinejoin="round" />
      {samples.map((v, i) => (
        <circle
          key={i}
          cx={(i / (samples.length - 1)) * w}
          cy={h - (v / max) * (h - 4)}
          r="2"
          fill="#00e5ff"
        />
      ))}
    </svg>
  );
}

// ── Port badge ───────────────────────────────────────────────
function PortBadge({ port }: { port: { port: number; service: string; banner?: string | null } }) {
  const DANGER = [23, 3389, 445, 6379];
  const isDanger = DANGER.includes(port.port);
  return (
    <div style={{
      display: "flex", flexDirection: "column", gap: 2,
      padding: "8px 12px", borderRadius: 8,
      background: isDanger ? "rgba(239,68,68,0.12)" : "rgba(0,229,255,0.07)",
      border: `1px solid ${isDanger ? "rgba(239,68,68,0.3)" : "rgba(0,229,255,0.15)"}`,
      minWidth: 90,
    }}>
      <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 16, fontWeight: 700, color: isDanger ? "#ef4444" : "#00e5ff" }}>
        {port.port}
      </span>
      <span style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", fontFamily: "'DM Mono', monospace" }}>{port.service}</span>
      {isDanger && <span style={{ fontSize: 10, color: "#ef4444", marginTop: 2 }}>⚠ RISKY</span>}
      {port.banner && <span style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginTop: 2, wordBreak: "break-all" }}>{port.banner.slice(0, 40)}</span>}
    </div>
  );
}

// ── Provider card ────────────────────────────────────────────
function ProviderCard({ provider }: { provider: Record<string, any> }) {
  return (
    <div style={{
      display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px 20px",
      padding: "16px", borderRadius: 12,
      background: "rgba(0,229,255,0.04)",
      border: "1px solid rgba(0,229,255,0.12)",
    }}>
      {[
        ["ISP / Carrier", provider.carrier || provider.isp || provider.org],
        ["ASN", provider.asn],
        ["Country", `${provider.country} (${provider.country_code})`],
        ["City", [provider.city, provider.region].filter(Boolean).join(", ")],
        ["Connection", provider.is_mobile ? "📱 Mobile" : "🖥 Broadband"],
        ["IP", provider.ip],
      ].map(([k, v]) => v ? (
        <div key={k as string}>
          <div style={{ fontSize: 10, color: "rgba(255,255,255,0.4)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 2 }}>{k}</div>
          <div style={{ fontSize: 13, color: "#e2e8f0", fontFamily: "'DM Mono', monospace" }}>{v}</div>
        </div>
      ) : null)}
    </div>
  );
}

// ── Log stream ───────────────────────────────────────────────
function LogStream({ lines }: { lines: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current) ref.current.scrollTop = ref.current.scrollHeight; }, [lines]);
  if (!lines.length) return null;
  return (
    <div ref={ref} style={{
      background: "rgba(0,0,0,0.6)", borderRadius: 10,
      border: "1px solid rgba(255,255,255,0.07)",
      padding: "12px 16px", maxHeight: 180, overflowY: "auto",
      fontFamily: "'DM Mono', monospace", fontSize: 12,
    }}>
      {lines.map((l, i) => (
        <div key={i} style={{ color: "rgba(255,255,255,0.7)", lineHeight: 1.8 }}>
          <span style={{ color: "rgba(0,229,255,0.5)", marginRight: 8 }}>›</span>{l}
        </div>
      ))}
    </div>
  );
}

// ── Live monitor chart ───────────────────────────────────────
function MonitorChart({ ticks }: { ticks: { latency_ms: number | null; timestamp: string; status: string; alert?: string }[] }) {
  const w = 500, h = 80;
  const last = ticks.slice(-30);
  const vals = last.map(t => t.latency_ms ?? 0);
  const max = Math.max(...vals, 1);
  const pts = last.map((t, i) =>
    `${(i / Math.max(last.length - 1, 1)) * w},${h - ((t.latency_ms ?? 0) / max) * (h - 8)}`
  ).join(" ");

  return (
    <div style={{ overflowX: "auto" }}>
      <svg width="100%" viewBox={`0 0 ${w} ${h + 20}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id="grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00e5ff" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#00e5ff" stopOpacity="0" />
          </linearGradient>
        </defs>
        {last.length > 1 && (
          <>
            <polygon
              points={`0,${h} ${pts} ${w},${h}`}
              fill="url(#grad)"
            />
            <polyline points={pts} fill="none" stroke="#00e5ff" strokeWidth="1.5" />
          </>
        )}
        {last.map((t, i) => t.alert ? (
          <circle
            key={i}
            cx={(i / Math.max(last.length - 1, 1)) * w}
            cy={h - ((t.latency_ms ?? 0) / max) * (h - 8)}
            r="4" fill="#ef4444"
          />
        ) : null)}
        {last.map((t, i) => (
          <text
            key={i}
            x={(i / Math.max(last.length - 1, 1)) * w}
            y={h + 14}
            textAnchor="middle"
            fontSize="9"
            fill="rgba(255,255,255,0.25)"
            fontFamily="monospace"
          >
            {t.latency_ms != null ? `${Math.round(t.latency_ms)}` : "—"}
          </text>
        ))}
      </svg>
    </div>
  );
}

// ── Main component ───────────────────────────────────────────
export default function Scanner() {
  const token = useSavedToken();
  const socketRef = useRef<Socket | null>(null);

  const [tab, setTab] = useState<"scan" | "monitor" | "alerts" | "history">("scan");
  const [scanType, setScanType] = useState("full");
  const [target, setTarget] = useState("");
  const [monitorTarget, setMonitorTarget] = useState("");
  const [monitorInterval, setMonitorInterval] = useState(10);
  const [monitorTTL, setMonitorTTL] = useState(5);
  const [scanning, setScanning] = useState(false);
  const [monitoring, setMonitoring] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [report, setReport] = useState<Record<string, any> | null>(null);
  const [provider, setProvider] = useState<Record<string, any> | null>(null);
  const [monitorTicks, setMonitorTicks] = useState<any[]>([]);
  const [monitorAlerts, setMonitorAlerts] = useState<any[]>([]);
  const [monitorId, setMonitorId] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [scanLimit, setScanLimit] = useState<{ reset_at: string | null; scans_used: number } | null>(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);

  // Socket.IO setup
  useEffect(() => {
    const s = io(BACKEND_URL, {
      transports: ["websocket", "polling"],
      auth: { token },
      query: { token },
    });
    socketRef.current = s;

    s.on("network_scan_log",      (d: any) => setLogs(p => [...p, d.line]));
    s.on("network_scan_complete", (d: any) => { setReport(d); setScanning(false); });
    s.on("network_monitor_tick",  (d: any) => setMonitorTicks(p => [...p.slice(-59), d]));
    s.on("network_alert",         (d: any) => setMonitorAlerts(p => [d, ...p]));
    s.on("network_monitor_done",  ()       => setMonitoring(false));
    s.on("network_event",         (d: any) => { if (d.type === "provider_detected") setProvider(d.data); });

    return () => { s.disconnect(); };
  }, [token]);

  const authHeaders = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${token}` });

  async function detectProvider() {
    try {
      const r = await fetch(`${BACKEND_URL}/api/network/my_provider`, { headers: authHeaders() });
      const d = await r.json();
      setProvider(d.provider);
    } catch (e) { console.error(e); }
  }

  async function runScan() {
    if (!target.trim()) return;
    setScanning(true);
    setLogs([]);
    setReport(null);
    setScanLimit(null);
    try {
      const r = await fetch(`${BACKEND_URL}/api/network/scan`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ target: target.trim(), scan_type: scanType }),
      });
      if (r.status === 429) {
        const d = await r.json();
        if (d.error === "scan_limit_reached") {
          setScanLimit({ reset_at: d.reset_at, scans_used: d.scans_used });
          setShowUpgradeModal(true);
          setScanning(false);
          return;
        }
      }
      const d = await r.json();
      if (!d.scanned_at) setReport(d);
    } catch (e) { setScanning(false); }
    finally { setScanning(false); }
  }

  async function startMonitor() {
    if (!monitorTarget.trim()) return;
    setMonitoring(true);
    setMonitorTicks([]);
    setMonitorAlerts([]);
    try {
      const r = await fetch(`${BACKEND_URL}/api/network/monitor`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ target: monitorTarget.trim(), interval_sec: monitorInterval, ttl_minutes: monitorTTL }),
      });
      const d = await r.json();
      setMonitorId(d.monitor_id);
    } catch (e) { setMonitoring(false); }
  }

  async function loadAlerts() {
    const r = await fetch(`${BACKEND_URL}/api/network/alerts`, { headers: authHeaders() });
    const d = await r.json();
    setAlerts(d.alerts || []);
  }

  async function loadHistory() {
    const r = await fetch(`${BACKEND_URL}/api/network/history`, { headers: authHeaders() });
    const d = await r.json();
    setHistory(d.events || []);
  }

  useEffect(() => { detectProvider(); }, []);
  useEffect(() => { if (tab === "alerts") loadAlerts(); }, [tab]);
  useEffect(() => { if (tab === "history") loadHistory(); }, [tab]);

  const threatLevel = report?.threat_assessment?.level || "low";

  return (
    <div style={{
      minHeight: "100vh",
      background: "#070a0e",
      color: "#e2e8f0",
      fontFamily: "'DM Sans', 'Segoe UI', sans-serif",
      padding: "24px 16px 60px",
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=DM+Mono:wght@400;500&display=swap');
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: rgba(255,255,255,0.03); }
        ::-webkit-scrollbar-thumb { background: rgba(0,229,255,0.2); border-radius: 2px; }
        @keyframes pulse-ring { 0%,100%{opacity:0.5;transform:scale(1)} 50%{opacity:1;transform:scale(1.04)} }
        @keyframes scan-line { 0%{top:0%} 100%{top:100%} }
        @keyframes fadeUp { from{opacity:0;transform:translateY(12px)} to{opacity:1;transform:translateY(0)} }
      `}</style>

      <div style={{ maxWidth: 860, margin: "0 auto" }}>

        {/* Header */}
        <div style={{ marginBottom: 28, animation: "fadeUp 0.5s ease" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 6 }}>
            <div style={{
              width: 42, height: 42, borderRadius: 12,
              background: "linear-gradient(135deg,rgba(0,229,255,0.15),rgba(99,102,241,0.15))",
              border: "1px solid rgba(0,229,255,0.2)",
              display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20,
            }}>🛰</div>
            <div>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600, letterSpacing: -0.3 }}>
                Network Intelligence
              </h1>
              <p style={{ margin: 0, fontSize: 12, color: "rgba(255,255,255,0.4)", fontFamily: "'DM Mono', monospace" }}>
                RedAI · Cybershield Hub
              </p>
            </div>
          </div>
        </div>

        {/* Provider banner */}
        {provider && (
          <div style={{
            marginBottom: 20, padding: "14px 18px", borderRadius: 12,
            background: "rgba(0,229,255,0.04)",
            border: "1px solid rgba(0,229,255,0.12)",
            display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap",
            animation: "fadeUp 0.5s ease 0.1s both",
          }}>
            <span style={{ fontSize: 22 }}>{provider.is_mobile ? "📱" : "🖥"}</span>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: "#00e5ff" }}>
                {provider.carrier || provider.isp || provider.org || "Unknown ISP"}
              </div>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", fontFamily: "'DM Mono', monospace" }}>
                {provider.ip} · {provider.country} · {provider.is_mobile ? "Mobile" : "Broadband"}
              </div>
            </div>
            {provider.asn && (
              <span style={{
                marginLeft: "auto", fontSize: 11, padding: "3px 10px", borderRadius: 20,
                background: "rgba(0,229,255,0.08)", color: "#00e5ff",
                border: "1px solid rgba(0,229,255,0.15)", fontFamily: "'DM Mono', monospace",
              }}>{provider.asn}</span>
            )}
          </div>
        )}

        {/* Tabs */}
        <div style={{
          display: "flex", gap: 2, marginBottom: 24,
          background: "rgba(255,255,255,0.03)",
          borderRadius: 10, padding: 3, border: "1px solid rgba(255,255,255,0.06)",
        }}>
          {(["scan", "monitor", "alerts", "history"] as const).map(t => (
            <button key={t} onClick={() => setTab(t)} style={{
              flex: 1, padding: "8px 0", borderRadius: 8, border: "none", cursor: "pointer",
              fontSize: 13, fontWeight: tab === t ? 600 : 400,
              fontFamily: "'DM Sans', sans-serif",
              background: tab === t ? "rgba(0,229,255,0.12)" : "transparent",
              color: tab === t ? "#00e5ff" : "rgba(255,255,255,0.45)",
              transition: "all 0.2s",
            }}>
              {t === "scan" ? "🔍 Scan" : t === "monitor" ? "📡 Monitor" : t === "alerts" ? "⚠️ Alerts" : "📂 History"}
            </button>
          ))}
        </div>

        {/* ── SCAN TAB ── */}
        {tab === "scan" && (
          <div style={{ animation: "fadeUp 0.4s ease" }}>
            {/* Scan type picker */}
            <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
              {SCAN_TYPES.map(st => (
                <button key={st.id} onClick={() => setScanType(st.id)} style={{
                  flex: 1, padding: "10px 8px", borderRadius: 10, border: "none", cursor: "pointer",
                  background: scanType === st.id ? "rgba(0,229,255,0.12)" : "rgba(255,255,255,0.03)",
                  color: scanType === st.id ? "#00e5ff" : "rgba(255,255,255,0.5)",
                  transition: "all 0.2s", textAlign: "center",
                }}>
                  <div style={{ fontSize: 18, marginBottom: 3 }}>{st.icon}</div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{st.label}</div>
                  <div style={{ fontSize: 10, fontFamily: "'DM Mono', monospace", opacity: 0.7 }}>{st.desc}</div>
                </button>
              ))}
            </div>

            {/* Target input */}
            <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
              <input
                value={target}
                onChange={e => setTarget(e.target.value)}
                onKeyDown={e => e.key === "Enter" && !scanning && runScan()}
                placeholder="IP address or domain — e.g. 192.168.1.1 or example.com"
                style={{
                  flex: 1, minWidth: 0, padding: "12px 16px", borderRadius: 10,
                  background: "rgba(255,255,255,0.04)",
                  border: "1px solid rgba(255,255,255,0.1)",
                  color: "#e2e8f0", fontSize: 14, outline: "none",
                  fontFamily: "'DM Mono', monospace",
                }}
              />
              <button
                onClick={runScan}
                disabled={scanning || !target.trim()}
                style={{
                  flex: "1 1 100%", padding: "12px 24px", borderRadius: 10, cursor: scanning ? "not-allowed" : "pointer",
                  background: scanning ? "rgba(0,229,255,0.08)" : "rgba(0,229,255,0.15)",
                  border: "1px solid rgba(0,229,255,0.3)",
                  color: "#00e5ff", fontSize: 14, fontWeight: 600,
                  transition: "all 0.2s", whiteSpace: "nowrap",
                  animation: scanning ? "pulse-ring 1.5s infinite" : "none",
                }}
              >
                {scanning ? "Scanning…" : "Run Scan →"}
              </button>
            </div>

            {/* Log stream */}
            <LogStream lines={logs} />

            {/* Results */}
            {report && (
              <div style={{ marginTop: 20, animation: "fadeUp 0.5s ease" }}>

                {/* Threat header */}
                <div style={{
                  display: "flex", alignItems: "center", gap: 20, padding: "20px 24px",
                  borderRadius: 14, marginBottom: 16,
                  background: THREAT_BG[threatLevel],
                  border: `1px solid ${THREAT_COLORS[threatLevel]}30`,
                }}>
                  <ScoreRing score={report.threat_assessment?.score ?? 0} level={threatLevel} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>
                      Threat Assessment
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 700, color: THREAT_COLORS[threatLevel], marginBottom: 8, textTransform: "capitalize" }}>
                      {threatLevel}
                    </div>
                    {report.threat_assessment?.triggered_rules?.length > 0 && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                        {report.threat_assessment.triggered_rules.map((r: string, i: number) => (
                          <div key={i} style={{ fontSize: 12, color: "rgba(255,255,255,0.6)", display: "flex", alignItems: "center", gap: 6 }}>
                            <span style={{ color: THREAT_COLORS[threatLevel] }}>◆</span> {r}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  {report.block_result?.blocked && (
                    <div style={{
                      padding: "8px 14px", borderRadius: 8,
                      background: "rgba(239,68,68,0.15)",
                      border: "1px solid rgba(239,68,68,0.3)",
                      fontSize: 12, color: "#ef4444", fontFamily: "'DM Mono', monospace",
                    }}>🛡 Auto-blocked</div>
                  )}
                </div>

                {/* Grid: provider + latency */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
                  {/* Provider */}
                  <div style={{
                    padding: "16px", borderRadius: 12,
                    background: "rgba(255,255,255,0.03)",
                    border: "1px solid rgba(255,255,255,0.07)",
                  }}>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 10 }}>Provider</div>
                    {report.provider && <ProviderCard provider={report.provider} />}
                  </div>

                  {/* Latency */}
                  <div style={{
                    padding: "16px", borderRadius: 12,
                    background: "rgba(255,255,255,0.03)",
                    border: "1px solid rgba(255,255,255,0.07)",
                  }}>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 10 }}>Latency</div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 12 }}>
                      {[
                        ["Min", report.latency?.min, "ms"],
                        ["Avg", report.latency?.avg, "ms"],
                        ["Jitter", report.latency?.jitter, "ms"],
                      ].map(([k, v, u]) => (
                        <div key={k as string} style={{ textAlign: "center" }}>
                          <div style={{ fontSize: 18, fontWeight: 700, color: "#00e5ff", fontFamily: "'DM Mono', monospace" }}>
                            {v ?? "—"}<span style={{ fontSize: 10, color: "rgba(255,255,255,0.4)" }}>{u}</span>
                          </div>
                          <div style={{ fontSize: 10, color: "rgba(255,255,255,0.4)" }}>{k}</div>
                        </div>
                      ))}
                    </div>
                    <Sparkline samples={report.latency?.samples || []} />
                    <div style={{ marginTop: 8, fontSize: 12, color: report.latency?.loss_pct > 0 ? "#f59e0b" : "#22c55e" }}>
                      {report.latency?.loss_pct}% packet loss
                    </div>
                  </div>
                </div>

                {/* Open ports */}
                {report.open_ports?.length > 0 && (
                  <div style={{
                    padding: "16px", borderRadius: 12, marginBottom: 12,
                    background: "rgba(255,255,255,0.03)",
                    border: "1px solid rgba(255,255,255,0.07)",
                  }}>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 12 }}>
                      Open Ports ({report.open_ports.length})
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      {report.open_ports.map((p: any) => <PortBadge key={p.port} port={p} />)}
                    </div>
                  </div>
                )}

                {/* Abuse reputation */}
                {report.abuse_reputation?.checked && (
                  <div style={{
                    padding: "16px", borderRadius: 12, marginBottom: 12,
                    background: "rgba(255,255,255,0.03)",
                    border: "1px solid rgba(255,255,255,0.07)",
                  }}>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 12 }}>
                      IP Reputation (AbuseIPDB)
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
                      <div style={{ textAlign: "center" }}>
                        <div style={{
                          fontSize: 28, fontWeight: 700, fontFamily: "'DM Mono', monospace",
                          color: report.abuse_reputation.abuse_score >= 50 ? "#ef4444" : report.abuse_reputation.abuse_score >= 25 ? "#f59e0b" : "#22c55e",
                        }}>
                          {report.abuse_reputation.abuse_score}
                        </div>
                        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)" }}>Abuse score</div>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 20px" }}>
                        {[
                          ["Total reports", report.abuse_reputation.total_reports],
                          ["Tor exit node", report.abuse_reputation.is_tor ? "Yes ⚠" : "No"],
                          ["Usage type", report.abuse_reputation.usage_type],
                          ["Domain", report.abuse_reputation.domain],
                        ].filter(([, v]) => v != null).map(([k, v]) => (
                          <div key={k as string}>
                            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)" }}>{k}</div>
                            <div style={{ fontSize: 13, fontFamily: "'DM Mono', monospace" }}>{String(v)}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* AI analysis */}
                {report.ai_analysis && (
                  <div style={{
                    padding: "20px", borderRadius: 12,
                    background: "rgba(99,102,241,0.06)",
                    border: "1px solid rgba(99,102,241,0.2)",
                  }}>
                    <div style={{ fontSize: 11, color: "rgba(99,102,241,0.8)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>
                      🧠 AI Analysis
                    </div>
                    <div style={{
                      fontSize: 14, lineHeight: 1.8, color: "rgba(255,255,255,0.8)",
                      fontFamily: "'DM Sans', sans-serif",
                    }}>
                      {report.ai_analysis
                        .split("\n")
                        .filter((l: string) => l.trim())
                        .map((line: string, i: number) => {
                          const isBullet = /^[-•*]/.test(line.trim());
                          const isHeading = /^#+\s/.test(line.trim()) || /^[A-Z][A-Z\s:]{4,}$/.test(line.trim());
                          return (
                            <div key={i} style={{
                              marginBottom: isBullet ? 6 : isHeading ? 14 : 10,
                              paddingLeft: isBullet ? 16 : 0,
                              borderLeft: isBullet ? "2px solid rgba(0,229,255,0.3)" : "none",
                              paddingTop: isHeading ? 4 : 0,
                              color: isHeading ? "#00e5ff" : "rgba(255,255,255,0.8)",
                              fontWeight: isHeading ? 600 : 400,
                              fontSize: isHeading ? 13 : 14,
                              letterSpacing: isHeading ? "0.05em" : 0,
                              textTransform: isHeading ? "uppercase" as const : "none" as const,
                            }}>
                              {isBullet ? line.trim().replace(/^[-•*]\s*/, "") : line.trim().replace(/^#+\s/, "")}
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── MONITOR TAB ── */}
        {tab === "monitor" && (
          <div style={{ animation: "fadeUp 0.4s ease" }}>
            <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
              <input
                value={monitorTarget}
                onChange={e => setMonitorTarget(e.target.value)}
                placeholder="Target IP or hostname"
                style={{
                  flex: 1, minWidth: 200, padding: "12px 16px", borderRadius: 10,
                  background: "rgba(255,255,255,0.04)",
                  border: "1px solid rgba(255,255,255,0.1)",
                  color: "#e2e8f0", fontSize: 14, outline: "none",
                  fontFamily: "'DM Mono', monospace",
                }}
              />
              <select
                value={monitorInterval}
                onChange={e => setMonitorInterval(Number(e.target.value))}
                style={{
                  padding: "12px 14px", borderRadius: 10,
                  background: "rgba(255,255,255,0.04)",
                  border: "1px solid rgba(255,255,255,0.1)",
                  color: "#e2e8f0", fontSize: 13, outline: "none",
                }}
              >
                {[5, 10, 30, 60].map(v => <option key={v} value={v} style={{ background: "#0f1419" }}>Every {v}s</option>)}
              </select>
              <select
                value={monitorTTL}
                onChange={e => setMonitorTTL(Number(e.target.value))}
                style={{
                  padding: "12px 14px", borderRadius: 10,
                  background: "rgba(255,255,255,0.04)",
                  border: "1px solid rgba(255,255,255,0.1)",
                  color: "#e2e8f0", fontSize: 13, outline: "none",
                }}
              >
                {[1, 5, 15, 30, 60].map(v => <option key={v} value={v} style={{ background: "#0f1419" }}>For {v} min</option>)}
              </select>
              <button
                onClick={monitoring ? () => setMonitoring(false) : startMonitor}
                disabled={!monitorTarget.trim() && !monitoring}
                style={{
                  padding: "12px 22px", borderRadius: 10, cursor: "pointer",
                  background: monitoring ? "rgba(239,68,68,0.15)" : "rgba(0,229,255,0.12)",
                  border: `1px solid ${monitoring ? "rgba(239,68,68,0.3)" : "rgba(0,229,255,0.25)"}`,
                  color: monitoring ? "#ef4444" : "#00e5ff",
                  fontSize: 14, fontWeight: 600, whiteSpace: "nowrap",
                }}
              >
                {monitoring ? "⏹ Stop" : "▶ Start"}
              </button>
            </div>

            {monitoring && (
              <div style={{
                display: "flex", alignItems: "center", gap: 8, marginBottom: 16,
                padding: "8px 14px", borderRadius: 8,
                background: "rgba(0,229,255,0.06)",
                border: "1px solid rgba(0,229,255,0.15)",
                fontSize: 13, color: "#00e5ff",
              }}>
                <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: "#00e5ff", animation: "pulse-ring 1s infinite" }} />
                Live monitoring {monitorTarget} · ID: {monitorId}
              </div>
            )}

            {monitorTicks.length > 0 && (
              <div style={{
                padding: "16px", borderRadius: 12, marginBottom: 16,
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.07)",
              }}>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 12 }}>
                  Latency (ms) — last {monitorTicks.slice(-30).length} readings
                </div>
                <MonitorChart ticks={monitorTicks} />
                <div style={{ display: "flex", gap: 20, marginTop: 12 }}>
                  {(() => {
                    const vals = monitorTicks.map(t => t.latency_ms).filter(Boolean);
                    const avg = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
                    const down = monitorTicks.filter(t => t.status === "down").length;
                    return [
                      ["Current", monitorTicks.at(-1)?.latency_ms != null ? `${Math.round(monitorTicks.at(-1).latency_ms)}ms` : "—"],
                      ["Average", avg != null ? `${avg}ms` : "—"],
                      ["Down count", down],
                    ].map(([k, v]) => (
                      <div key={k as string}>
                        <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)" }}>{k}</div>
                        <div style={{ fontSize: 16, fontWeight: 700, fontFamily: "'DM Mono', monospace", color: "#00e5ff" }}>{String(v)}</div>
                      </div>
                    ));
                  })()}
                </div>
              </div>
            )}

            {monitorAlerts.length > 0 && (
              <div style={{
                padding: "16px", borderRadius: 12,
                background: "rgba(239,68,68,0.06)",
                border: "1px solid rgba(239,68,68,0.2)",
              }}>
                <div style={{ fontSize: 11, color: "rgba(239,68,68,0.8)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 12 }}>
                  Live Alerts ({monitorAlerts.length})
                </div>
                {monitorAlerts.slice(0, 8).map((a, i) => (
                  <div key={i} style={{
                    padding: "8px 12px", borderRadius: 8, marginBottom: 6,
                    background: "rgba(239,68,68,0.08)",
                    border: "1px solid rgba(239,68,68,0.15)",
                    fontSize: 12, fontFamily: "'DM Mono', monospace",
                  }}>
                    <span style={{ color: "#ef4444" }}>⚠ </span>
                    {a.alert} — <span style={{ color: "rgba(255,255,255,0.4)" }}>{new Date(a.timestamp).toLocaleTimeString()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── ALERTS TAB ── */}
        {tab === "alerts" && (
          <div style={{ animation: "fadeUp 0.4s ease" }}>
            {alerts.length === 0 ? (
              <div style={{ textAlign: "center", padding: "60px 20px", color: "rgba(255,255,255,0.3)" }}>
                <div style={{ fontSize: 40, marginBottom: 12 }}>🛡</div>
                <div>No threat alerts found</div>
              </div>
            ) : alerts.map((a, i) => (
              <div key={i} style={{
                padding: "16px", borderRadius: 12, marginBottom: 10,
                background: THREAT_BG[a.threat_assessment?.level || "low"],
                border: `1px solid ${THREAT_COLORS[a.threat_assessment?.level || "low"]}30`,
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                  <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 14, color: "#00e5ff" }}>
                    {a.target} <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 11 }}>→ {a.resolved_ip}</span>
                  </div>
                  <span style={{
                    fontSize: 11, padding: "2px 10px", borderRadius: 20,
                    color: THREAT_COLORS[a.threat_assessment?.level || "low"],
                    background: THREAT_BG[a.threat_assessment?.level || "low"],
                    border: `1px solid ${THREAT_COLORS[a.threat_assessment?.level || "low"]}40`,
                    textTransform: "capitalize",
                  }}>{a.threat_assessment?.level}</span>
                </div>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", fontFamily: "'DM Mono', monospace" }}>
                  {a.threat_assessment?.triggered_rules?.join(" · ")}
                </div>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", marginTop: 6 }}>
                  {new Date(a.scanned_at).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── HISTORY TAB ── */}
        {tab === "history" && (
          <div style={{ animation: "fadeUp 0.4s ease" }}>
            {history.filter(e => e.type === "full_scan").length === 0 ? (
              <div style={{ textAlign: "center", padding: "60px 20px", color: "rgba(255,255,255,0.3)" }}>
                <div style={{ fontSize: 40, marginBottom: 12 }}>📂</div>
                <div>No scan history yet</div>
              </div>
            ) : history.filter(e => e.type === "full_scan").map((e, i) => (
              <div key={i} style={{
                padding: "14px 16px", borderRadius: 10, marginBottom: 8,
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.07)",
                display: "flex", alignItems: "center", gap: 16,
              }}>
                <div style={{
                  width: 36, height: 36, borderRadius: 8, flexShrink: 0,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  background: THREAT_BG[e.threat_assessment?.level || "low"],
                  border: `1px solid ${THREAT_COLORS[e.threat_assessment?.level || "low"]}30`,
                  fontSize: 12, fontWeight: 700, fontFamily: "'DM Mono', monospace",
                  color: THREAT_COLORS[e.threat_assessment?.level || "low"],
                }}>
                  {e.threat_assessment?.score ?? 0}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontFamily: "'DM Mono', monospace", color: "#00e5ff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {e.target}
                  </div>
                  <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", marginTop: 2 }}>
                    {e.provider?.carrier || e.provider?.isp || "—"} · {e.open_ports?.length ?? 0} open ports
                  </div>
                </div>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", fontFamily: "'DM Mono', monospace", whiteSpace: "nowrap" }}>
                  {new Date(e.scanned_at).toLocaleDateString()}
                </div>
              </div>
            ))}
          </div>
        )}

      </div>

      {/* ── Upgrade Modal ── */}
      {showUpgradeModal && (
        <>
          <div
            onClick={() => setShowUpgradeModal(false)}
            style={{
              position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)",
              backdropFilter: "blur(8px)", zIndex: 999,
            }}
          />
          <div style={{
            position: "fixed", inset: 0, zIndex: 1000,
            display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
          }}>
            <div style={{
              background: "linear-gradient(135deg, #0d1117, #0f1923)",
              border: "1px solid rgba(0,229,255,0.25)",
              borderRadius: 20, padding: "36px 32px", maxWidth: 440, width: "100%",
              boxShadow: "0 0 60px rgba(0,229,255,0.1)",
              animation: "fadeUp 0.3s ease",
            }}>
              {/* Icon */}
              <div style={{
                width: 64, height: 64, borderRadius: 16, margin: "0 auto 20px",
                background: "linear-gradient(135deg, rgba(239,68,68,0.2), rgba(0,229,255,0.1))",
                border: "1px solid rgba(239,68,68,0.3)",
                display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28,
              }}>🔒</div>

              <h2 style={{ margin: "0 0 8px", fontSize: 22, fontWeight: 700, textAlign: "center", color: "#fff" }}>
                Free Scan Limit Reached
              </h2>
              <p style={{ margin: "0 0 20px", fontSize: 14, color: "rgba(255,255,255,0.5)", textAlign: "center", lineHeight: 1.6 }}>
                Free accounts get <strong style={{ color: "#00e5ff" }}>3 scans per 28 hours</strong>.
                You&apos;ve used {scanLimit?.scans_used ?? 3}/3.
              </p>

              {scanLimit?.reset_at && (
                <div style={{
                  padding: "10px 16px", borderRadius: 10, marginBottom: 20,
                  background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.2)",
                  textAlign: "center", fontSize: 13, color: "#f59e0b",
                  fontFamily: "'DM Mono', monospace",
                }}>
                  ⏱ Resets at: {new Date(scanLimit.reset_at).toLocaleString()}
                </div>
              )}

              {/* Benefits */}
              <div style={{ marginBottom: 24 }}>
                {[
                  "Unlimited IP & domain scans",
                  "AI-powered threat analysis",
                  "Full port scanning (17 ports)",
                  "AbuseIPDB reputation checks",
                  "Live network monitoring",
                  "All premium RedAI features",
                ].map((b) => (
                  <div key={b} style={{
                    display: "flex", alignItems: "center", gap: 10,
                    padding: "6px 0", fontSize: 13, color: "rgba(255,255,255,0.75)",
                    borderBottom: "1px solid rgba(255,255,255,0.05)",
                  }}>
                    <span style={{ color: "#22c55e", fontSize: 16 }}>✓</span> {b}
                  </div>
                ))}
              </div>

              {/* CTA */}

              <a
                target="_blank"
                rel="noreferrer"
                style={{
                  display: "block", width: "100%", padding: "14px",
                  background: "linear-gradient(90deg, #00e5ff, #22c55e)",
                  borderRadius: 12, textAlign: "center",
                  color: "#000", fontWeight: 700, fontSize: 15,
                  textDecoration: "none", marginBottom: 10,
                  boxShadow: "0 4px 20px rgba(0,229,255,0.3)",
                }}
              >
                🚀 Upgrade to Premium
              </a>
              <button
                onClick={() => setShowUpgradeModal(false)}
                style={{
                  display: "block", width: "100%", padding: "11px",
                  background: "transparent", border: "1px solid rgba(255,255,255,0.1)",
                  borderRadius: 12, color: "rgba(255,255,255,0.4)",
                  fontSize: 13, cursor: "pointer",
                }}
              >
                Maybe later
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
