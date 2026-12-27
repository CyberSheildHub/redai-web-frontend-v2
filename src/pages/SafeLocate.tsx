import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { MapContainer, Marker, TileLayer, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

/* ============================================================
   SAFE LOCATE: consent-based live location sharing
   - /plugins/safe-locate  -> requester view (send requests, see live map)
   - /locate/:token        -> friend view (agree, share, stop, or decline)
   ============================================================ */

// ---------- config & types ----------

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? "";
const DEFAULT_CENTER: [number, number] = [6.5244, 3.3792];
const HOURS = [1, 4, 12, 24];
const SEND_EVERY_MS = 20000;

type Status = "pending" | "active" | "ended" | "expired" | "stopped" | "cancelled" | "declined" | "failed";
type Loc = { lat: number; lng: number; accuracy: number | null; at: string | null };
type Req = {
  id: string;
  friend_name: string;
  phone_masked: string;
  status: Status;
  hours: number;
  created: string;
  share_until: string | null;
  last_seen: string | null;
  location: Loc | null;
};
type Info = { requester_name: string; hours: number; status: Status; share_until: string | null };
type Phase = "loading" | "ready" | "sharing" | "stopped" | "declined" | "closed" | "error";

const STATUS_LABEL: Record<Status, string> = {
  pending: "Waiting for reply",
  active: "Sharing live",
  ended: "Time ended",
  expired: "Link expired",
  stopped: "Stopped by friend",
  cancelled: "Cancelled",
  declined: "Declined",
  failed: "SMS failed",
};

// ---------- api ----------

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function storedJwt(): string {
  try {
    return localStorage.getItem("redai_jwt") ?? "";
  } catch {
    return "";
  }
}

async function api<T = unknown>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (auth) headers.Authorization = `Bearer ${storedJwt()}`;
  const res = await fetch(`${API_BASE}/api/locate${path}`, { ...init, headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body.error || `Request failed (${res.status})`, res.status);
  return body as T;
}

function remaining(iso: string | null): string {
  if (!iso) return "";
  const m = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (m <= 0) return "ended";
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m left` : `${m}m left`;
}

function clock(iso: string | null): string {
  return iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
}

// ---------- styles (scoped with sl- prefix) ----------

const CSS = `
.sl-page{max-width:1200px;margin:0 auto;padding:24px 16px 48px;color:#e6e9ee;font-family:system-ui,sans-serif}
.sl-head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:20px}
.sl-title{font-size:32px;letter-spacing:.14em;margin:0;font-weight:800}
.sl-sub{margin:6px 0 0;font-size:11px;letter-spacing:.08em;color:#7d8794;text-transform:uppercase}
.sl-stats{display:flex;gap:10px}
.sl-stat{min-width:88px;padding:10px 12px;background:#0d1014;border:1px solid #1d232b;border-radius:10px;display:flex;flex-direction:column}
.sl-statv{font-size:22px;font-weight:700}
.sl-statl{font-size:9px;letter-spacing:.14em;text-transform:uppercase;color:#7d8794}
.sl-grid{display:grid;grid-template-columns:340px 1fr;gap:16px}
.sl-panel,.sl-list{background:#0d1014;border:1px solid #1d232b;border-radius:14px;padding:18px}
.sl-map-wrap{position:relative;border-radius:14px;overflow:hidden;border:1px solid #1d232b;min-height:460px}
.sl-map{width:100%;height:100%;min-height:460px;background:#080a0c}
.sl-tiles{filter:invert(1) hue-rotate(180deg) brightness(.8) saturate(.7)}
.sl-empty-map{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);z-index:500;padding:8px 14px;font-size:11px;letter-spacing:.1em;background:rgba(8,10,12,.85);border:1px solid #1d232b;border-radius:999px;color:#7d8794;text-transform:uppercase}
.sl-pulse{width:22px;height:22px;border-radius:50%;background:#22c55e;box-shadow:0 0 0 0 rgba(34,197,94,.6);animation:sl-ping 2s infinite}
@keyframes sl-ping{0%{box-shadow:0 0 0 0 rgba(34,197,94,.6)}70%{box-shadow:0 0 0 18px rgba(34,197,94,0)}100%{box-shadow:0 0 0 0 rgba(34,197,94,0)}}
.sl-tip{background:#0d1014;color:#e6e9ee;border:1px solid #1d232b;font-size:11px}
.sl-form{display:flex;flex-direction:column;gap:14px}
.sl-label{display:flex;flex-direction:column;gap:6px;font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#7d8794}
.sl-input{padding:11px 12px;background:#080a0c;border:1px solid #1d232b;border-radius:9px;color:#e6e9ee;font-size:14px}
.sl-input:focus{outline:none;border-color:#e63946}
.sl-segs{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.sl-seg{padding:9px 0;background:#080a0c;border:1px solid #1d232b;color:#9aa3ae;border-radius:9px;font-size:12px;cursor:pointer}
.sl-seg-on{border-color:#e63946;color:#fff;background:rgba(230,57,70,.15)}
.sl-note{font-size:11px;line-height:1.6;color:#7d8794;margin:0}
.sl-btn{padding:12px;background:#e63946;color:#fff;border:none;border-radius:10px;font-size:12px;letter-spacing:.14em;font-weight:700;cursor:pointer}
.sl-btn:disabled{opacity:.45;cursor:not-allowed}
.sl-btn-ghost{padding:10px 14px;background:transparent;color:#9aa3ae;border:1px solid #1d232b;border-radius:9px;font-size:11px;letter-spacing:.12em;cursor:pointer}
.sl-btn-ghost:disabled{opacity:.45;cursor:not-allowed}
.sl-err{color:#ff8a92;font-size:12px;margin:0}
.sl-ok{color:#7ee2a8;font-size:12px;margin:0}
.sl-list{margin-top:16px}
.sl-h{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#7d8794;margin:0 0 12px}
.sl-row{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:14px;border:1px solid #1d232b;border-radius:10px;margin-bottom:10px;background:#080a0c;flex-wrap:wrap}
.sl-row-main{min-width:0;flex:1}
.sl-row-top{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.sl-phone{font-size:11px;color:#7d8794;font-family:ui-monospace,monospace}
.sl-meta{display:flex;gap:12px;flex-wrap:wrap;font-size:11px;color:#7d8794;margin-top:6px}
.sl-chip{font-size:9px;letter-spacing:.12em;text-transform:uppercase;padding:3px 7px;border-radius:4px;border:1px solid #1d232b}
.sl-st-pending,.sl-tone-pending{color:#f5a623}
.sl-st-pending{background:rgba(245,166,35,.1)}
.sl-st-active,.sl-tone-active{color:#22c55e}
.sl-st-active{background:rgba(34,197,94,.1)}
.sl-st-dim{color:#7d8794}
.sl-st-failed{color:#ff8a92;background:rgba(230,57,70,.1)}
.sl-none{font-size:12px;color:#7d8794}
.sl-page-consent{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:#080a0c;color:#e6e9ee;font-family:system-ui,sans-serif}
.sl-card{width:100%;max-width:420px;background:#0d1014;border:1px solid #1d232b;border-radius:16px;padding:24px;display:flex;flex-direction:column;gap:14px}
.sl-kicker{font-size:10px;letter-spacing:.2em;color:#e63946;margin:0}
.sl-h1{font-size:22px;line-height:1.3;margin:0}
.sl-muted{font-size:12px;color:#7d8794;line-height:1.6;margin:0}
.sl-agree{display:flex;gap:10px;font-size:12px;line-height:1.5;color:#c9d0d8}
@media (max-width:860px){.sl-grid{grid-template-columns:1fr}.sl-map-wrap,.sl-map{min-height:360px}}
.sl-banner{margin:0 0 16px;padding:10px 14px;background:rgba(245,166,35,.08);border:1px solid rgba(245,166,35,.25);border-radius:10px;font-size:12px;color:#f5c26b}
.sl-paywall{display:flex;flex-direction:column;gap:14px}
.sl-btn-link{display:block;text-align:center;text-decoration:none}
`;

// ---------- shared map bits ----------

const pulseIcon = L.divIcon({
  className: "",
  html: '<div class="sl-pulse"></div>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

function FitTo({ points }: { points: [number, number][] }) {
  const map = useMap();
  const n = points.length;
  useEffect(() => {
    if (n === 0) return;
    if (n === 1) map.setView(points[0], 15);
    else map.fitBounds(L.latLngBounds(points), { padding: [48, 48] });
    // Refit only when the number of live friends changes, not on every poll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, n]);
  return null;
}

// ---------- requester view (plugin) ----------

type Access = {
  plan: "premium" | "free" | "locked";
  free_left: number | null;
  subscribe_url: string;
};

function Requester() {
  const [rows, setRows] = useState<Req[]>([]);
  const [access, setAccess] = useState<Access | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [hours, setHours] = useState(4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [subscribing, setSubscribing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api<{ requests: Req[] }>("/requests");
      setRows(res.requests);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load requests");
    }
  }, []);

  useEffect(() => {
    api<Access>("/access").then(setAccess).catch(() => setAccess(null));
  }, []);

  useEffect(() => {
    load();
    const t = window.setInterval(load, 15000);
    return () => window.clearInterval(t);
  }, [load]);

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api("/requests", {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), phone, hours }),
      });
      setNotice(`Sent to ${name.trim()}. They decide whether to share.`);
      setName("");
      setPhone("");
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.status === 402) {
        setAccess((a) => (a ? { ...a, plan: "locked" } : a));
      }
      setError(err instanceof Error ? err.message : "Could not send");
    } finally {
      setBusy(false);
    }
  }

  async function cancel(id: string) {
    try {
      await api(`/requests/${id}/cancel`, { method: "POST" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel");
    }
  }

  async function subscribe() {
    setSubscribing(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/subscription/init`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${storedJwt()}` },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.authorization_url) throw new Error(body.error || "Could not start checkout");
      window.location.href = body.authorization_url;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start checkout");
      setSubscribing(false);
    }
  }

  const live = rows.filter((r): r is Req & { location: Loc } => r.status === "active" && r.location !== null);
  const points = live.map((r) => [r.location.lat, r.location.lng] as [number, number]);
  const waiting = rows.filter((r) => r.status === "pending").length;
  const locked = access?.plan === "locked";

  return (
    <div className="sl-page">
      <header className="sl-head">
        <div>
          <h1 className="sl-title">SAFE LOCATE</h1>
          <p className="sl-sub">Consent-based live location · nothing is shared without a yes</p>
        </div>
        <div className="sl-stats">
          <div className="sl-stat">
            <span className="sl-statv sl-tone-active">{live.length}</span>
            <span className="sl-statl">Live</span>
          </div>
          <div className="sl-stat">
            <span className="sl-statv sl-tone-pending">{waiting}</span>
            <span className="sl-statl">Waiting</span>
          </div>
        </div>
      </header>

      {access?.plan === "free" && (
        <p className="sl-banner">
          Free account: {access.free_left} free request{access.free_left === 1 ? "" : "s"} left. Subscribe for unlimited requests.
        </p>
      )}

      <div className="sl-grid">
        <section className="sl-panel">
          {locked ? (
            <div className="sl-paywall">
              <p className="sl-h1">You've used your free request</p>
              <p className="sl-muted">
                Subscribe to Premium to send more location requests. Shares that are already running keep going until they end.
              </p>
              <button className="sl-btn" disabled={subscribing} onClick={subscribe}>
                {subscribing ? "OPENING CHECKOUT…" : "SUBSCRIBE TO PREMIUM"}
              </button>
              {error && <p className="sl-err">{error}</p>}
            </div>
          ) : (
            <form onSubmit={send} className="sl-form">
              <label className="sl-label">
                Friend's name
                <input className="sl-input" value={name} maxLength={40} required
                  onChange={(e) => setName(e.target.value)} />
              </label>
              <label className="sl-label">
                Phone number
                <input className="sl-input" type="tel" inputMode="tel" placeholder="08012345678" required
                  value={phone} onChange={(e) => setPhone(e.target.value)} />
              </label>
              <div className="sl-label">
                Share for
                <div className="sl-segs">
                  {HOURS.map((h) => (
                    <button type="button" key={h}
                      className={`sl-seg${hours === h ? " sl-seg-on" : ""}`}
                      onClick={() => setHours(h)}>
                      {h}h
                    </button>
                  ))}
                </div>
              </div>
              <p className="sl-note">
                They get an SMS saying who asked. They can accept, decline, or stop at any time.
                Their location appears only while they keep sharing.
              </p>
              {error && <p className="sl-err">{error}</p>}
              {notice && <p className="sl-ok">{notice}</p>}
              <button className="sl-btn" disabled={busy}>{busy ? "SENDING…" : "SEND REQUEST"}</button>
            </form>
          )}
        </section>

        <section className="sl-map-wrap">
          <MapContainer center={DEFAULT_CENTER} zoom={11} className="sl-map">
            <TileLayer
              url={`${API_BASE}/api/locate/tiles/{z}/{x}/{y}.png`}
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              className="sl-tiles"
            />
            {live.map((r) => (
              <Marker key={r.id} position={[r.location.lat, r.location.lng]} icon={pulseIcon}>
                <Tooltip direction="top" offset={[0, -12]} className="sl-tip">
                  {r.friend_name} · ±{Math.round(r.location.accuracy ?? 0)}m
                </Tooltip>
              </Marker>
            ))}
            <FitTo points={points} />
          </MapContainer>
          {live.length === 0 && <div className="sl-empty-map">No one is sharing right now</div>}
        </section>
      </div>

      <section className="sl-list">
        <h2 className="sl-h">Requests</h2>
        {rows.length === 0 && <p className="sl-none">No requests yet.</p>}
        {rows.map((r) => (
          <article key={r.id} className="sl-row">
            <div className="sl-row-main">
              <div className="sl-row-top">
                <strong>{r.friend_name}</strong>
                <span className="sl-phone">{r.phone_masked}</span>
                <span className={`sl-chip sl-st-${statusTone(r.status)}`}>{STATUS_LABEL[r.status]}</span>
              </div>
              <div className="sl-meta">
                {r.status === "active" && r.location && (
                  <>
                    <span>{r.location.lat.toFixed(5)}, {r.location.lng.toFixed(5)}</span>
                    <span>±{Math.round(r.location.accuracy ?? 0)}m</span>
                    <span>seen {clock(r.last_seen)}</span>
                    <span>{remaining(r.share_until)}</span>
                  </>
                )}
                {r.status === "pending" && <span>Share length once accepted: {r.hours}h</span>}
                <span>sent {clock(r.created)}</span>
              </div>
            </div>
            {(r.status === "pending" || r.status === "active") && (
              <button className="sl-btn-ghost" onClick={() => cancel(r.id)}>CANCEL</button>
            )}
          </article>
        ))}
      </section>
    </div>
  );
}

function statusTone(s: Status): "pending" | "active" | "failed" | "dim" {
  if (s === "pending") return "pending";
  if (s === "active") return "active";
  if (s === "failed") return "failed";
  return "dim";
}

function geoMessage(err: GeolocationPositionError): string {
  if (err.code === 1) return "Location is blocked for this site. Open the site settings in your browser, allow Location, then tap Share again.";
  if (err.code === 2) return "Your phone couldn't get a location fix. Turn on Location (GPS) and try again.";
  if (err.code === 3) return "Getting your location took too long. Step near a window or outdoors and try again.";
  return "Could not read your location. Try again.";
}

// ---------- friend view (opened from the SMS link) ----------

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="sl-page-consent">
      <div className="sl-card">{children}</div>
    </div>
  );
}

function Consent({ token }: { token: string }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [agree, setAgree] = useState(false);
  const [hours, setHours] = useState(4);
  const [until, setUntil] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const watchId = useRef<number | null>(null);
  const lastSent = useRef(0);

  function stopWatching() {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
  }

  useEffect(() => {
    api<Info>(`/public/${token}`, {}, false)
      .then((i) => {
        setInfo(i);
        setHours(i.hours);
        setPhase(i.status === "pending" ? "ready" : "closed");
      })
      .catch(() => setPhase("error"));
    return () => stopWatching();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  function startWatching() {
    stopWatching();
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - lastSent.current < SEND_EVERY_MS) return;
        lastSent.current = now;
        api(`/public/${token}/ping`, {
          method: "POST",
          body: JSON.stringify({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          }),
        }, false).catch((e) => {
          if (e instanceof ApiError && e.status === 409) {
            stopWatching();
            setPhase("closed");
          }
        });
      },
      () => setNote("Signal lost. Still trying…"),
      { enableHighAccuracy: true, maximumAge: 10000 }
    );
  }

  function share() {
    if (!navigator.geolocation) {
      setNote("This browser can't share location.");
      return;
    }
    setBusy(true);
    setNote(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await api<{ share_until: string }>(`/public/${token}/accept`, {
            method: "POST",
            body: JSON.stringify({
              consent: true,
              hours,
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              accuracy: pos.coords.accuracy,
            }),
          }, false);
          setUntil(res.share_until);
          lastSent.current = Date.now();
          setPhase("sharing");
          startWatching();
        } catch (e) {
          setNote(e instanceof Error ? e.message : "Could not start sharing");
        } finally {
          setBusy(false);
        }
      },
      (err) => {
        setBusy(false);
        setNote(geoMessage(err));
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  async function stop() {
    stopWatching();
    setBusy(true);
    try {
      await api(`/public/${token}/stop`, { method: "POST" }, false);
    } catch {
      // Already ended on the server; the page state below is still correct.
    }
    setPhase("stopped");
    setBusy(false);
  }

  async function decline() {
    setBusy(true);
    try {
      await api(`/public/${token}/decline`, { method: "POST" }, false);
    } catch {
      // The request simply stays closed.
    }
    setPhase("declined");
    setBusy(false);
  }

  if (phase === "loading") return <Shell><p className="sl-muted">Loading…</p></Shell>;
  if (phase === "error") return <Shell><p className="sl-err">This link can't be opened.</p></Shell>;

  if (phase === "ready" && info) {
    return (
      <Shell>
        <p className="sl-kicker">SAFE LOCATE</p>
        <h1 className="sl-h1">{info.requester_name} would like to see your live location</h1>
        <p className="sl-muted">
          It is shared only while you keep this page open and sharing. You can stop at any time.
        </p>
        <div className="sl-label">Share for</div>
        <div className="sl-segs">
          {HOURS.filter((h) => h <= info.hours).map((h) => (
            <button type="button" key={h}
              className={`sl-seg${hours === h ? " sl-seg-on" : ""}`}
              onClick={() => setHours(h)}>
              {h}h
            </button>
          ))}
        </div>
        <label className="sl-agree">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          I agree to share my live location with {info.requester_name} for the time I chose.
        </label>
        {note && <p className="sl-err">{note}</p>}
        <button className="sl-btn" disabled={!agree || busy} onClick={share}>
          {busy ? "STARTING…" : "SHARE MY LOCATION"}
        </button>
        <button className="sl-btn-ghost" disabled={busy} onClick={decline}>
          NO, DON'T SHARE
        </button>
      </Shell>
    );
  }

  if (phase === "sharing") {
    return (
      <Shell>
        <p className="sl-kicker">● LIVE</p>
        <h1 className="sl-h1">Sharing with {info?.requester_name}</h1>
        <p className="sl-muted">
          Until {clock(until)}. Keep this page open so updates keep going. Stop whenever you like.
        </p>
        {note && <p className="sl-muted">{note}</p>}
        <button className="sl-btn" onClick={stop} disabled={busy}>STOP SHARING</button>
      </Shell>
    );
  }

  const message =
    phase === "stopped"
      ? "You stopped sharing. Thanks for letting us know."
      : phase === "declined"
      ? "You declined. This number won't receive location requests for 30 days."
      : "This request is no longer open.";
  return (
    <Shell>
      <h1 className="sl-h1">Done</h1>
      <p className="sl-muted">{message}</p>
    </Shell>
  );
}

// ---------- entry point: one default export, two screens ----------

export default function SafeLocate({ token }: { token?: string }) {
  return (
    <>
      <style>{CSS}</style>
      {token ? <Consent token={token} /> : <Requester />}
    </>
  );
}
