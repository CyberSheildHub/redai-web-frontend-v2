import { useState, useEffect, useRef } from "react";
import type { CSSProperties } from "react";

const API = "https://web.redai.cybersheildhub.org";

interface VpnStatus {
  provisioned: boolean;
  connected: boolean;
  vpn_ip?: string;
  rx_bytes?: number;
  tx_bytes?: number;
  server_ip?: string;
  server_port?: number;
  last_handshake?: string;
}

function formatBytes(bytes: number | undefined): string {
  if (!bytes || bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

function CipherText({ text, active }: { text: string; active: boolean }) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%";
  const [display, setDisplay] = useState(text);
  const frameRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!active) { setDisplay(text); return; }
    let iteration = 0;
    if (frameRef.current) clearInterval(frameRef.current);
    frameRef.current = setInterval(() => {
      setDisplay(text.split("").map((char: string, idx: number) => {
        if (idx < iteration) return text[idx];
        if (char === " ") return " ";
        return chars[Math.floor(Math.random() * chars.length)];
      }).join(""));
      if (iteration >= text.length && frameRef.current) clearInterval(frameRef.current);
      iteration += 0.5;
    }, 30);
    return () => { if (frameRef.current) clearInterval(frameRef.current); };
  }, [active, text]);

  return <span>{display}</span>;
}

function HexGrid() {
  return (
    <svg style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0.04, pointerEvents: "none" }}>
      <defs>
        <pattern id="hex" x="0" y="0" width="56" height="48" patternUnits="userSpaceOnUse">
          <polygon points="28,2 54,14 54,34 28,46 2,34 2,14" fill="none" stroke="#00e5ff" strokeWidth="0.8" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#hex)" />
    </svg>
  );
}

function SignalBars({ connected }: { connected: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: "3px", height: "20px" }}>
      {[6, 10, 14, 18, 20].map((h, i) => (
        <div key={i} style={{
          width: "4px", height: `${h}px`,
          background: connected ? `rgba(0,229,255,${0.4 + i * 0.15})` : `rgba(255,255,255,${i < 2 ? 0.2 : 0.05})`,
          borderRadius: "2px", transition: `all 0.3s ease ${i * 0.05}s`,
          boxShadow: connected ? "0 0 6px rgba(0,229,255,0.5)" : "none"
        }} />
      ))}
    </div>
  );
}

export default function VpnPanel({ token }: { token: string }) {
  const [status, setStatus] = useState<VpnStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isPremium, setIsPremium] = useState(false);
  const [checkingPremium, setCheckingPremium] = useState(true);
  const [showConfig, setShowConfig] = useState(false);
  const [config, setConfig] = useState("");
  const [animating, setAnimating] = useState(false);

  const headers = { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" };

  useEffect(() => {
    fetch(`${API}/api/subscription/status`, { headers })
      .then(r => r.json())
      .then(d => { setIsPremium(d?.subscription?.status === "active"); setCheckingPremium(false); })
      .catch(() => setCheckingPremium(false));
  }, []);

  useEffect(() => {
    if (!isPremium) return;
    const poll = () => fetch(`${API}/api/vpn/status`, { headers }).then(r => r.json()).then(setStatus).catch(() => {});
    poll();
    const id = setInterval(poll, 15000);
    return () => clearInterval(id);
  }, [isPremium]);

  const provision = async () => {
    setLoading(true); setError(""); setSuccess(""); setAnimating(true);
    try {
      const r = await fetch(`${API}/api/vpn/provision`, { method: "POST", headers });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Provision failed");
      setConfig(d.config); setShowConfig(true);
      setSuccess(d.status === "existing" ? "Config loaded!" : "VPN provisioned! Download your config.");
      const s = await fetch(`${API}/api/vpn/status`, { headers }).then(r => r.json());
      setStatus(s);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : "Unknown error"); }
    setLoading(false); setTimeout(() => setAnimating(false), 1000);
  };

  const downloadConfig = () => {
    const blob = new Blob([config], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "redai-vpn.conf"; a.click();
    URL.revokeObjectURL(url);
  };

  const revoke = async () => {
    if (!confirm("Revoke VPN access? You'll need to re-provision.")) return;
    setLoading(true); setError("");
    try {
      const r = await fetch(`${API}/api/vpn/revoke`, { method: "POST", headers });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setStatus(null); setConfig(""); setShowConfig(false);
      setSuccess("VPN access revoked.");
    } catch (e: unknown) { setError(e instanceof Error ? e.message : "Unknown error"); }
    setLoading(false);
  };

  const regenerate = async () => {
    if (!confirm("Regenerate VPN keys? Your old config will stop working.")) return;
    setLoading(true); setError("");
    try {
      const r = await fetch(`${API}/api/vpn/regenerate`, { method: "POST", headers });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setConfig(d.config); setShowConfig(true);
      setSuccess("New keys generated! Download updated config.");
      const s = await fetch(`${API}/api/vpn/status`, { headers }).then(r => r.json());
      setStatus(s);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : "Unknown error"); }
    setLoading(false);
  };

  const connected = status?.connected ?? false;
  const provisioned = status?.provisioned ?? false;

  const panel: CSSProperties = {
    position: "relative", overflow: "hidden",
    background: "linear-gradient(135deg,#070A0E 0%,#0a1520 50%,#070e14 100%)",
    border: "1px solid rgba(0,229,255,0.15)", borderRadius: "20px",
    padding: "32px", maxWidth: "680px", margin: "0 auto",
    fontFamily: "'JetBrains Mono','Courier New',monospace",
    boxShadow: "0 0 60px rgba(0,229,255,0.05),inset 0 1px 0 rgba(255,255,255,0.05)"
  };

  const btn = (v = "primary", dis = false): CSSProperties => ({
    padding: "12px 20px", borderRadius: "10px", fontFamily: "inherit",
    border: v === "primary" ? "1px solid rgba(0,229,255,0.5)" : v === "danger" ? "1px solid rgba(255,80,80,0.4)" : "1px solid rgba(255,255,255,0.15)",
    background: v === "primary" ? "linear-gradient(135deg,rgba(0,229,255,0.15),rgba(0,150,180,0.1))" : v === "danger" ? "rgba(255,80,80,0.08)" : "rgba(255,255,255,0.04)",
    color: v === "primary" ? "#00e5ff" : v === "danger" ? "#ff6060" : "rgba(230,243,248,0.6)",
    fontSize: "12px", fontWeight: "600", letterSpacing: "0.08em",
    cursor: dis ? "not-allowed" : "pointer", opacity: dis ? 0.5 : 1,
    transition: "all 0.2s ease", whiteSpace: "nowrap"
  });

  const alertStyle = (t: string): CSSProperties => ({
    padding: "12px 16px", borderRadius: "8px", fontSize: "12px",
    letterSpacing: "0.04em", marginBottom: "16px",
    background: t === "error" ? "rgba(255,80,80,0.08)" : "rgba(0,229,255,0.08)",
    border: `1px solid ${t === "error" ? "rgba(255,80,80,0.3)" : "rgba(0,229,255,0.3)"}`,
    color: t === "error" ? "#ff8080" : "#00e5ff"
  });

  if (checkingPremium) return (
    <div style={panel}><HexGrid />
      <div style={{ textAlign: "center", padding: "40px", color: "rgba(0,229,255,0.5)", fontSize: "13px", letterSpacing: "0.1em" }}>INITIALIZING...</div>
    </div>
  );

  if (!isPremium) return (
    <div style={panel}><HexGrid />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "28px" }}>
        <div style={{ fontSize: "18px", fontWeight: "700", color: "#E6F3F8", letterSpacing: "0.08em", display: "flex", alignItems: "center", gap: "10px" }}>
          <span>⬡</span> REDAI VPN
        </div>
        <span style={{ fontSize: "10px", padding: "3px 8px", borderRadius: "4px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "#666", letterSpacing: "0.1em" }}>PREMIUM</span>
      </div>
      <div style={{ background: "linear-gradient(135deg,rgba(255,180,0,0.05),rgba(255,120,0,0.03))", border: "1px solid rgba(255,180,0,0.2)", borderRadius: "16px", padding: "36px 24px", textAlign: "center" }}>
        <div style={{ fontSize: "40px", marginBottom: "16px" }}>🔒</div>
        <div style={{ fontSize: "18px", fontWeight: "700", color: "#E6F3F8", marginBottom: "8px", letterSpacing: "0.05em" }}>PREMIUM FEATURE</div>
        <div style={{ fontSize: "12px", color: "rgba(230,243,248,0.5)", lineHeight: "1.7", marginBottom: "24px" }}>
          WireGuard VPN gives you a private encrypted tunnel through our server.<br />Route all your traffic securely with a single config file.
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxWidth: "260px", margin: "0 auto 24px", textAlign: "left" }}>
          {["🛡️ Full traffic encryption", "🌍 Server IP masking", "📱 Works on all devices", "⚡ WireGuard (fastest VPN protocol)"].map(f => (
            <div key={f} style={{ fontSize: "12px", color: "rgba(0,229,255,0.7)" }}>{f}</div>
          ))}
        </div>
        <button style={{ ...btn("primary"), padding: "14px 32px", fontSize: "13px" }} onClick={() => window.location.href = "/subscribe"}>
          UPGRADE TO PREMIUM →
        </button>
      </div>
    </div>
  );

  return (
    <div style={panel}>
      <HexGrid />
      <style>{`
        @keyframes pulse{0%,100%{opacity:0.5}50%{opacity:1}}
        @keyframes blink{0%,100%{opacity:1}50%{opacity:0.3}}
        .vpn-btn:hover{filter:brightness(1.2);transform:translateY(-1px)}
        .vpn-btn:active{transform:translateY(0)}
        ::-webkit-scrollbar{width:4px}
        ::-webkit-scrollbar-thumb{background:rgba(0,229,255,0.2);border-radius:2px}
      `}</style>

      {connected && <div style={{ position: "absolute", top: "-50%", left: "-50%", width: "200%", height: "200%", background: "radial-gradient(ellipse at 50% 0%,rgba(0,229,255,0.04) 0%,transparent 60%)", pointerEvents: "none", animation: "pulse 3s ease-in-out infinite" }} />}

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "28px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{ width: "40px", height: "40px", borderRadius: "10px", background: connected ? "rgba(0,229,255,0.15)" : "rgba(255,255,255,0.05)", border: `1px solid ${connected ? "rgba(0,229,255,0.4)" : "rgba(255,255,255,0.1)"}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: "18px", boxShadow: connected ? "0 0 20px rgba(0,229,255,0.2)" : "none", transition: "all 0.3s" }}>⬡</div>
          <div>
            <div style={{ fontSize: "16px", fontWeight: "700", color: "#E6F3F8", letterSpacing: "0.1em" }}>WIREGUARD VPN</div>
            <div style={{ fontSize: "10px", color: "rgba(230,243,248,0.4)", letterSpacing: "0.08em" }}>
              <CipherText text={connected ? "TUNNEL ACTIVE" : provisioned ? "TUNNEL INACTIVE" : "NOT PROVISIONED"} active={animating} />
            </div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <SignalBars connected={connected} />
          <div style={{ width: "8px", height: "8px", borderRadius: "50%", background: connected ? "#00e5ff" : provisioned ? "#ff9500" : "#444", boxShadow: connected ? "0 0 12px rgba(0,229,255,0.8)" : "none", animation: connected ? "blink 2s ease-in-out infinite" : "none" }} />
        </div>
      </div>

      {error && <div style={alertStyle("error")}>⚠ {error}</div>}
      {success && <div style={alertStyle("success")}>✓ {success}</div>}

      {/* Stats */}
      {provisioned && status && (
        <div style={{ background: "rgba(0,229,255,0.03)", border: "1px solid rgba(0,229,255,0.1)", borderRadius: "14px", padding: "20px 24px", marginBottom: "20px", display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "20px" }}>
          {[
            { label: "VPN IP", value: status.vpn_ip, accent: true },
            { label: "↓ Received", value: formatBytes(status.rx_bytes) },
            { label: "↑ Sent", value: formatBytes(status.tx_bytes) },
            { label: "Server", value: status.server_ip, small: true },
            { label: "Port", value: `${status.server_port}/UDP` },
            { label: "Protocol", value: "WireGuard", accent: true },
          ].map(s => (
            <div key={s.label}>
              <div style={{ fontSize: "10px", color: "rgba(230,243,248,0.4)", letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: "6px" }}>{s.label}</div>
              <div style={{ fontSize: s.small ? "11px" : "14px", color: s.accent ? "#00e5ff" : "#E6F3F8", fontWeight: "600", letterSpacing: "0.02em" }}>{s.value || "—"}</div>
            </div>
          ))}
        </div>
      )}

      {/* Config viewer */}
      {showConfig && config && (
        <div style={{ marginBottom: "20px" }}>
          <div style={{ fontSize: "10px", color: "rgba(230,243,248,0.4)", letterSpacing: "0.1em", marginBottom: "8px" }}>CLIENT CONFIG</div>
          <div style={{ background: "#050810", border: "1px solid rgba(0,229,255,0.12)", borderRadius: "10px", padding: "16px", fontSize: "11px", color: "rgba(0,229,255,0.7)", lineHeight: "1.8", maxHeight: "160px", overflowY: "auto", whiteSpace: "pre", marginBottom: "12px", letterSpacing: "0.02em" }}>{config}</div>
          <div style={{ display: "flex", gap: "8px" }}>
            <button className="vpn-btn" style={btn("primary")} onClick={downloadConfig}>↓ DOWNLOAD .CONF</button>
            <button className="vpn-btn" style={btn("ghost")} onClick={() => setShowConfig(false)}>HIDE</button>
          </div>
        </div>
      )}

      {/* Setup hint */}
      {provisioned && !connected && !showConfig && (
        <div style={{ background: "rgba(255,150,0,0.04)", border: "1px solid rgba(255,150,0,0.15)", borderRadius: "10px", padding: "16px", marginBottom: "20px", fontSize: "11px", color: "rgba(230,243,248,0.6)", lineHeight: "1.8" }}>
          <div style={{ color: "#ff9500", fontWeight: "700", marginBottom: "8px", letterSpacing: "0.08em" }}>⚡ SETUP INSTRUCTIONS</div>
          <div>1. Download the WireGuard app on your device</div>
          <div>2. Click <span style={{ color: "#00e5ff" }}>GET CONFIG</span> and import the .conf file</div>
          <div>3. Toggle the tunnel ON in WireGuard app</div>
          <div style={{ marginTop: "8px", color: "rgba(230,243,248,0.3)" }}>Works on iOS · Android · Windows · macOS · Linux</div>
        </div>
      )}

      {/* Actions */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
        {!provisioned ? (
          <button className="vpn-btn" style={{ ...btn("primary", loading), flex: "1", padding: "14px" }} onClick={provision} disabled={loading}>
            {loading ? "PROVISIONING..." : "⬡ PROVISION VPN ACCESS"}
          </button>
        ) : (
          <>
            <button className="vpn-btn" style={btn("primary", loading)} onClick={provision} disabled={loading}>{loading ? "..." : "GET CONFIG"}</button>
            <button className="vpn-btn" style={btn("ghost", loading)} onClick={regenerate} disabled={loading}>↺ NEW KEYS</button>
            <button className="vpn-btn" style={btn("danger", loading)} onClick={revoke} disabled={loading}>✕ REVOKE</button>
          </>
        )}
      </div>

      {/* Footer */}
      <div style={{ marginTop: "24px", paddingTop: "16px", borderTop: "1px solid rgba(255,255,255,0.05)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ fontSize: "10px", color: "rgba(230,243,248,0.25)", letterSpacing: "0.08em" }}>REDAI VPN • CYBERSHIELD HUB</div>
        <div style={{ fontSize: "10px", color: "rgba(230,243,248,0.25)", letterSpacing: "0.06em" }}>
          {status?.last_handshake ? `LAST SHAKE ${new Date(status.last_handshake).toLocaleTimeString()}` : "NO RECENT HANDSHAKE"}
        </div>
      </div>
    </div>
  );
}
