// src/SafeLocate.tsx
import { useEffect, useRef, useState } from "react";

const BACKEND = "https://web.redai.cybersheildhub.org";

type Ping = { lat: number; lon: number; accuracy?: number; at: string; address?: string };
type Trial = { premium?: boolean; used?: number; limit?: number; remaining?: number; reset_at?: string | null } | null;

declare global {
  interface Window {
    L: any;
  }
}

export default function SafeLocate() {
  const [token, setToken] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [shortUrl, setShortUrl] = useState("");
  const [viewerUrl, setViewerUrl] = useState("");
  const [pings, setPings] = useState<Ping[]>([]);
  const [active, setActive] = useState(false);
  const [leafletReady, setLeafletReady] = useState(false);
  const [error, setError] = useState("");

  // SMS + trial
  const [phone, setPhone] = useState("");
  const [smsStatus, setSmsStatus] = useState("");
  const [trial, setTrial] = useState<Trial>(null);
  const [starting, setStarting] = useState(false);
  const [upgrading, setUpgrading] = useState(false);

  const pollRef = useRef<number | null>(null);
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const pathRef = useRef<any>(null);

  // Load Leaflet from CDN once
  useEffect(() => {
    if (window.L) { setLeafletReady(true); return; }

    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    css.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
    css.crossOrigin = "";
    document.head.appendChild(css);

    const js = document.createElement("script");
    js.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    js.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
    js.crossOrigin = "";
    js.onload = () => {
      console.log("✅ Leaflet loaded");
      setLeafletReady(true);
    };
    js.onerror = () => {
      console.error("❌ Failed to load Leaflet");
      setError("Failed to load map library");
    };
    document.body.appendChild(js);
  }, []);

  // Start session
  const startSession = async () => {
    setError("");
    setSmsStatus("");
    setTrial(null);
    setStarting(true);
    try {
      const jwt = localStorage.getItem("redai_jwt") || "";
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (jwt) headers.Authorization = `Bearer ${jwt}`;

      const body: any = { ttl_minutes: 30 };
      const cleanPhone = phone.trim();
      if (cleanPhone) body.phone = cleanPhone;

      const r = await fetch(`${BACKEND}/api/location/start`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });

      if (!r.ok) {
        const text = await r.text();
        if (r.status === 401 && cleanPhone) {
          throw new Error("Sign in to send the link by SMS — or leave the phone field empty to just get a link.");
        }
        throw new Error(text || "Failed to start session");
      }

      const j = await r.json();
      console.log("✅ Session started:", j);

      setToken(j.token);
      setExpiresAt(j.expires_at);
      setShareUrl((j.share_url || "").replace(/^http:/, "https:"));
      setShortUrl((j.short_url || j.share_url || "").replace(/^http:/, "https:"));
      setViewerUrl((j.viewer_url || "").replace(/^http:/, "https:"));
      setPings([]);
      setActive(true);
      setTrial(j.trial || null);

      if (cleanPhone) {
        const s = String(j.sms_status || "");
        if (s === "sent") {
          setSmsStatus(`✅ Link sent by SMS to ${cleanPhone}`);
        } else if (s === "locked") {
          setSmsStatus("locked");
        } else if (s.startsWith("failed")) {
          setSmsStatus(`⚠️ SMS didn't send (${s.replace("failed:", "").trim()}). The link still works — copy it below.`);
        } else {
          setSmsStatus("");
        }
      }
    } catch (e: any) {
      console.error("❌ Start failed:", e);
      setError(`Start failed: ${e.message}`);
    } finally {
      setStarting(false);
    }
  };

  // Kick off Paystack upgrade (same flow AIChat uses)
  const upgrade = async () => {
    setUpgrading(true);
    try {
      const jwt = localStorage.getItem("redai_jwt") || "";
      const r = await fetch(`${BACKEND}/api/subscription/init`, {
        method: "POST",
        headers: { Authorization: `Bearer ${jwt}` },
      });
      if (r.ok) {
        const j = await r.json();
        if (j.authorization_url) { window.location.href = j.authorization_url; return; }
      }
      setError("Couldn't start checkout. Try again.");
    } catch {
      setError("Couldn't start checkout. Check your connection.");
    } finally {
      setUpgrading(false);
    }
  };

  // Stop session
  const stopSession = async () => {
    if (token) {
      try {
        await fetch(`${BACKEND}/api/location/stop`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
      } catch (e) {
        console.error("Stop error:", e);
      }
    }

    setActive(false);
    setToken("");
    setShareUrl("");
    setShortUrl("");
    setViewerUrl("");
    setExpiresAt("");
    setPings([]);
    setSmsStatus("");
    setTrial(null);

    if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  // Poll for location updates
  useEffect(() => {
    if (!active || !token) return;

    const poll = async () => {
      try {
        const r = await fetch(`${BACKEND}/api/location/poll?token=${encodeURIComponent(token)}`);
        if (!r.ok) { console.error("Poll failed:", r.status); return; }
        const j = await r.json();
        if (Array.isArray(j.pings)) setPings(j.pings);
        if (j.status === "expired" || j.status === "stopped") stopSession();
      } catch (e) {
        console.error("Poll error:", e);
      }
    };

    poll();
    const id = window.setInterval(poll, 3000);
    pollRef.current = id;

    return () => {
      if (id) window.clearInterval(id);
      pollRef.current = null;
    };
  }, [active, token]);

  // Initialize map
  useEffect(() => {
    if (!leafletReady || !mapElRef.current || mapRef.current) return;

    const timeout = setTimeout(() => {
      if (!mapElRef.current) return;
      try {
        const L = window.L;
        console.log("🗺️ Initializing map...");

        mapRef.current = L.map(mapElRef.current, {
          zoomControl: true,
          attributionControl: true,
        }).setView([9.082, 8.6753], 6); // Nigeria-ish default view

        // Subdomain-less OSM URL — matches a CSP that whitelists
        // `tile.openstreetmap.org` (the {s} form hits a./b./c. which the CSP
        // doesn't cover, so those requests hang/timeout).
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          crossOrigin: true,
          attribution: '© OpenStreetMap contributors'
        }).addTo(mapRef.current);

        // Container is often sized after init (tabbed layout) -> repaint tiles.
        setTimeout(() => { try { mapRef.current && mapRef.current.invalidateSize(); } catch {} }, 300);

        console.log("✅ Map initialized");
      } catch (e) {
        console.error("❌ Map init failed:", e);
        setError("Map initialization failed");
      }
    }, 200);

    return () => clearTimeout(timeout);
  }, [leafletReady]);

  // Repaint tiles when the panel becomes active (size may have changed)
  useEffect(() => {
    if (active && mapRef.current) {
      setTimeout(() => { try { mapRef.current.invalidateSize(); } catch {} }, 200);
    }
  }, [active]);

  // Update map with pings
  useEffect(() => {
    if (!leafletReady || !mapRef.current || !window.L) return;
    if (pings.length === 0) return;

    try {
      const L = window.L;
      const latlngs = pings.map((p) => [p.lat, p.lon]) as [number, number][];
      const latest = latlngs[latlngs.length - 1];

      if (!markerRef.current) {
        markerRef.current = L.marker(latest).addTo(mapRef.current);
      } else {
        markerRef.current.setLatLng(latest);
      }

      if (latlngs.length > 1) {
        if (!pathRef.current) {
          pathRef.current = L.polyline(latlngs, { color: '#3b82f6', weight: 3, opacity: 0.7 }).addTo(mapRef.current);
        } else {
          pathRef.current.setLatLngs(latlngs);
        }
      }

      if (latlngs.length > 1) {
        mapRef.current.fitBounds(L.latLngBounds(latlngs).pad(0.2));
      } else {
        mapRef.current.setView(latest, 15);
      }
    } catch (e) {
      console.error("❌ Map update error:", e);
    }
  }, [pings, leafletReady]);

  const linkToShare = shortUrl || shareUrl;

  const copyShare = async () => {
    if (!linkToShare) return;
    try {
      await navigator.clipboard.writeText(linkToShare);
      alert("✅ Share link copied!");
    } catch {
      prompt("Copy this link:", linkToShare);
    }
  };

  const openViewer = () => {
    if (!viewerUrl) return;
    window.open(viewerUrl, '_blank', 'noopener,noreferrer');
  };

  const resetText = trial?.reset_at ? new Date(trial.reset_at).toLocaleString() : "";
  const isLocked = smsStatus === "locked";

  return (
    <div className="max-w-5xl mx-auto w-full space-y-4">
      {/* Controls */}
      <div className="ra-panel ra-glow-cyan p-4 rounded-2xl">
        <div className="flex items-center justify-between mb-4">
          <div className="text-lg font-semibold">📍 Safe Locate</div>
          {!active ? (
            <button className="ra-btn" onClick={startSession} disabled={starting}>
              {starting ? "Starting…" : (phone.trim() ? "Start & Send SMS" : "Start Session")}
            </button>
          ) : (
            <button className="ra-btn bg-red-900/50 hover:bg-red-800/60" onClick={stopSession}>Stop Session</button>
          )}
        </div>

        {error && (
          <div className="bg-red-900/30 border border-red-500/50 text-red-200 p-3 rounded-lg mb-4 text-sm">
            ❌ {error}
          </div>
        )}

        {!active && (
          <div className="space-y-3">
            <div className="text-zinc-400 text-sm">
              Start a session to generate a secure share link. The recipient opens it over HTTPS and grants location permission.
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                Send the link by SMS <span className="text-zinc-600">(optional — leave empty to just get a link)</span>
              </label>
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 0803 123 4567"
                className="w-full px-3 py-2 rounded-lg bg-black/30 border border-white/10 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-cyan-500"
              />
              <div className="text-[11px] text-zinc-500 mt-1">
                Free plan: 3 SMS location shares every 48 hours. Premium: unlimited.
              </div>
            </div>
          </div>
        )}

        {active && (
          <div className="space-y-3">
            {/* SMS locked -> upgrade */}
            {isLocked && (
              <div className="text-sm rounded-lg p-3 border border-yellow-500/40 bg-yellow-900/20 text-yellow-200">
                <div className="font-semibold mb-1">🔒 SMS limit reached</div>
                <div className="text-yellow-100/90">
                  You've used your 3 free SMS location shares.{resetText ? ` Unlocks ${resetText}.` : ""} The link below still works — copy and share it any way you like.
                </div>
                <button
                  onClick={upgrade}
                  disabled={upgrading}
                  className="mt-3 px-4 py-2 rounded-lg font-bold text-white bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 disabled:opacity-60"
                >
                  {upgrading ? "Opening checkout…" : "Upgrade for unlimited SMS"}
                </button>
              </div>
            )}

            {/* SMS sent / failed */}
            {!isLocked && smsStatus && (
              <div className={`text-sm rounded p-2 border ${
                smsStatus.startsWith("✅")
                  ? "text-emerald-300 bg-emerald-900/20 border-emerald-500/30"
                  : "text-amber-300 bg-amber-900/20 border-amber-500/30"
              }`}>
                {smsStatus}
                {smsStatus.startsWith("✅") && trial && !trial.premium && typeof trial.remaining === "number" && (
                  <span className="text-emerald-200/70">{" "}· {trial.remaining} of {trial.limit} free SMS left (48h)</span>
                )}
                {smsStatus.startsWith("✅") && trial?.premium && (
                  <span className="text-emerald-200/70">{" "}· Premium — unlimited</span>
                )}
              </div>
            )}

            <div className="text-sm text-zinc-300 space-y-1">
              <div><span className="font-semibold">Expires:</span> {new Date(expiresAt).toLocaleString()}</div>
              <div><span className="font-semibold">Pings received:</span> {pings.length}</div>
              {linkToShare && (
                <div className="pt-1">
                  <span className="font-semibold">Share link:</span>{" "}
                  <code className="text-xs bg-black/30 px-2 py-1 rounded break-all">{linkToShare}</code>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <button onClick={copyShare} className="ra-btn flex-1">📋 Copy Share Link</button>
              <button onClick={openViewer} className="ra-btn flex-1">🗺️ Open Map Viewer</button>
            </div>

            <div className="text-xs text-amber-400 bg-amber-900/20 border border-amber-500/30 rounded p-2">
              💡 <b>Tip:</b> The person opens the link in a browser (not in-app) and allows location access. Their live position appears here.
            </div>
          </div>
        )}
      </div>

      {/* Map + Data Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="ra-panel rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-white/10">
            <div className="text-sm font-semibold text-zinc-300">Live Map</div>
          </div>
          <div
            ref={mapElRef}
            style={{ height: "400px", width: "100%", background: "#1a1a1a" }}
            className="relative"
          >
            {!leafletReady && (
              <div className="absolute inset-0 flex items-center justify-center text-zinc-500 text-sm pointer-events-none">
                Loading map library...
              </div>
            )}
            {leafletReady && pings.length === 0 && (
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 text-zinc-400 text-xs bg-black/60 px-2 py-1 rounded pointer-events-none">
                Waiting for location pings…
              </div>
            )}
          </div>
        </div>

        <div className="ra-panel p-4 rounded-2xl">
          <div className="text-sm font-semibold text-zinc-300 mb-3">Latest Locations</div>
          <div className="overflow-x-auto max-h-[400px] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="text-zinc-400 sticky top-0 bg-zinc-900">
                <tr className="text-left border-b border-white/10">
                  <th className="py-2 pr-2">Time</th>
                  <th className="py-2 pr-2">Lat</th>
                  <th className="py-2 pr-2">Lon</th>
                  <th className="py-2">Acc (m)</th>
                </tr>
              </thead>
              <tbody>
                {pings.length === 0 ? (
                  <tr>
                    <td className="py-4 text-zinc-500 text-center" colSpan={4}>No location data yet...</td>
                  </tr>
                ) : (
                  [...pings].reverse().slice(0, 30).map((p, i) => (
                    <tr key={i} className="border-t border-white/5 hover:bg-white/5">
                      <td className="py-2 pr-2 text-xs">{new Date(p.at).toLocaleTimeString()}</td>
                      <td className="py-2 pr-2 text-xs font-mono">{p.lat.toFixed(6)}</td>
                      <td className="py-2 pr-2 text-xs font-mono">{p.lon.toFixed(6)}</td>
                      <td className="py-2 text-xs">{p.accuracy ? Math.round(p.accuracy) : "—"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Info Box */}
      <div className="text-xs text-zinc-500 bg-zinc-900/50 border border-white/10 rounded-lg p-3">
        <div className="font-semibold mb-2">📖 How it works:</div>
        <ol className="list-decimal list-inside space-y-1">
          <li>Optionally enter a phone number to text the link, then click Start</li>
          <li>Or just click Start and copy the link to share it yourself</li>
          <li>They open the link in their browser (Chrome, Safari, Firefox)</li>
          <li>They grant location permission when prompted</li>
          <li>Their location appears here in real-time</li>
          <li>Free plan: 3 SMS shares / 48h · Premium: unlimited</li>
        </ol>
      </div>
    </div>
  );
}
