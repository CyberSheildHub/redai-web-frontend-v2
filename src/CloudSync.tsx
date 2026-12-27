// src/CloudSync.tsx — fixed: JWT auth headers on every API call
// Drop this into ~/redai-web-frontend/src/CloudSync.tsx then rebuild
import { useEffect, useRef, useState } from "react";

const API = (path: string) => `/api${path.startsWith("/") ? path : "/" + path}`;

type Item = { key: string; name?: string; size?: number; modified?: string };
type Provider = "s3" | "gdrive" | "dropbox";

const LS_KEY  = "redai_cloud_creds_v1";
const JWT_KEY = "redai_jwt";

type Creds = {
  provider: Provider;
  S3_ENDPOINT?: string; S3_REGION?: string; S3_BUCKET?: string;
  S3_ACCESS_KEY?: string; S3_SECRET_KEY?: string; CLOUD_PREFIX?: string;
  GDRIVE_ACCESS_TOKEN?: string; GDRIVE_FOLDER_ID?: string;
  DROPBOX_ACCESS_TOKEN?: string; DROPBOX_ROOT?: string;
};

const PROVIDERS: { id: Provider; label: string; icon: string; desc: string }[] = [
  { id: "s3",      label: "AWS S3",       icon: "🪣", desc: "S3-compatible storage" },
  { id: "gdrive",  label: "Google Drive", icon: "📁", desc: "OAuth token access"    },
  { id: "dropbox", label: "Dropbox",      icon: "📦", desc: "Dropbox access token"  },
];

function fmt(bytes?: number) {
  if (bytes == null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function Input({ placeholder, value, onChange, type = "text" }: {
  placeholder: string; value: string; onChange: (v: string) => void; type?: string;
}) {
  return (
    <input type={type} value={value} onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      style={{
        width: "100%", boxSizing: "border-box", padding: "11px 14px", borderRadius: 10,
        background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.09)",
        color: "#e2e8f0", fontSize: 13, outline: "none",
        fontFamily: "'DM Mono', monospace", transition: "border-color 0.2s",
      }}
      onFocus={e => (e.target.style.borderColor = "rgba(0,229,255,0.4)")}
      onBlur={e  => (e.target.style.borderColor = "rgba(255,255,255,0.09)")}
    />
  );
}

export default function CloudSync() {
  const [creds, setCreds] = useState<Creds>(() => {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || ""); }
    catch { return { provider: "s3" } as Creds; }
  });
  const [items, setItems]             = useState<Item[]>([]);
  const [errMsg, setErrMsg]           = useState<string>("");
  const [success, setSuccess]         = useState<string>("");
  const [busy, setBusy]               = useState(false);
  const [dragging, setDragging]       = useState(false);
  const [uploadName, setUploadName]   = useState<string>("");
  const [noAuth, setNoAuth]           = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  /* ── helpers ─────────────────────────────────────────── */
  const getToken = () => localStorage.getItem(JWT_KEY) || "";

  const jsonHdrs = (): Record<string, string> => {
    const t = getToken();
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (t) h["Authorization"] = `Bearer ${t}`;
    return h;
  };

  const flash = (msg: string, type: "ok" | "err") => {
    if (type === "ok") { setSuccess(msg); setTimeout(() => setSuccess(""), 3500); }
    else setErrMsg(msg);
  };

  const checkAuth = (status: number) => {
    if (status === 401 || status === 422) { setNoAuth(true); return false; }
    return true;
  };

  /* ── persist creds ───────────────────────────────────── */
  useEffect(() => { localStorage.setItem(LS_KEY, JSON.stringify(creds || {})); }, [creds]);
  useEffect(() => { if (!getToken()) setNoAuth(true); }, []);

  /* ── refresh ─────────────────────────────────────────── */
  const refresh = async () => {
    if (!getToken()) { setNoAuth(true); return; }
    setErrMsg(""); setSuccess(""); setBusy(true);
    try {
      const r = await fetch(API("/cloud/files"), {
        method: "POST", headers: jsonHdrs(), body: JSON.stringify({ ...creds }),
      });
      if (!checkAuth(r.status)) return;
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.statusText);
      setItems(j.items || []);
      if (!(j.items || []).length) flash("No files found in this bucket/folder.", "ok");
    } catch (e: any) {
      setItems([]); flash(`⚠️ ${e.message}`, "err");
    } finally { setBusy(false); }
  };

  /* ── delete ──────────────────────────────────────────── */
  const del = async (key: string, name: string) => {
    if (!confirm(`Delete "${name}"?`)) return;
    setErrMsg(""); setBusy(true);
    try {
      const r = await fetch(API("/cloud/delete"), {
        method: "POST", headers: jsonHdrs(), body: JSON.stringify({ ...creds, key }),
      });
      if (!checkAuth(r.status)) return;
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.statusText);
      flash("✓ File deleted", "ok");
      setItems(p => p.filter(it => it.key !== key));
    } catch (e: any) { flash(`⚠️ ${e.message}`, "err"); }
    finally { setBusy(false); }
  };

  /* ── download ────────────────────────────────────────── */
  const download = async (key: string) => {
    setErrMsg(""); setBusy(true);
    try {
      const r = await fetch(API("/cloud/download_url"), {
        method: "POST", headers: jsonHdrs(), body: JSON.stringify({ ...creds, key }),
      });
      if (!checkAuth(r.status)) return;
      if (creds.provider === "gdrive") {
        const blob = await r.blob();
        const url  = URL.createObjectURL(blob);
        window.open(url, "_blank"); URL.revokeObjectURL(url);
        return;
      }
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.statusText);
      window.open(j.url, "_blank");
    } catch (e: any) { flash(`⚠️ ${e.message}`, "err"); }
    finally { setBusy(false); }
  };

  /* ── upload ──────────────────────────────────────────── */
  const doUpload = async (file: File) => {
    if (!getToken()) { setNoAuth(true); return; }
    setErrMsg(""); setBusy(true); setUploadName(file.name);
    try {
      if (creds.provider === "s3") {
        const r = await fetch(API("/cloud/upload_url"), {
          method: "POST", headers: jsonHdrs(),
          body: JSON.stringify({
            ...creds, filename: file.name,
            content_type: file.type || "application/octet-stream",
            size_mb: file.size / (1024 * 1024),
          }),
        });
        if (!checkAuth(r.status)) return;
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || r.statusText);
        const put = await fetch(j.url, {
          method: "PUT", body: file,
          headers: { "Content-Type": file.type || "application/octet-stream" },
        });
        if (!put.ok) throw new Error(`S3 PUT failed (${put.status})`);
      } else {
        const fd = new FormData();
        fd.append("provider", creds.provider);
        fd.append("file", file);
        fd.append("filename", file.name);
        Object.entries(creds).forEach(([k, v]) => { if (typeof v === "string") fd.append(k, v); });
        const token = getToken();
        const r = await fetch(API("/cloud/upload"), {
          method: "POST",
          headers: token ? { "Authorization": `Bearer ${token}` } : {},
          body: fd,
        });
        if (!checkAuth(r.status)) return;
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || r.statusText);
      }
      flash(`✓ Uploaded "${file.name}"`, "ok");
      if (fileRef.current) fileRef.current.value = "";
      setUploadName("");
      await refresh();
    } catch (e: any) { flash(`⚠️ ${e.message}`, "err"); }
    finally { setBusy(false); }
  };

  const set = (k: keyof Creds) => (v: string) => setCreds(c => ({ ...c, [k]: v }));

  /* ── render ──────────────────────────────────────────── */
  return (
    <div style={{
      minHeight: "100vh", background: "#070a0e", color: "#e2e8f0",
      fontFamily: "'DM Sans', 'Segoe UI', sans-serif", padding: "24px 16px 60px",
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=DM+Mono:wght@400;500&display=swap');
        ::-webkit-scrollbar{width:4px} ::-webkit-scrollbar-track{background:rgba(255,255,255,0.03)}
        ::-webkit-scrollbar-thumb{background:rgba(0,229,255,0.2);border-radius:2px}
        @keyframes fadeUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
        @keyframes spin{to{transform:rotate(360deg)}}
        input::placeholder{color:rgba(255,255,255,0.28)}
      `}</style>

      <div style={{ maxWidth: 720, margin: "0 auto" }}>

        {/* Header */}
        <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:24, animation:"fadeUp 0.5s ease" }}>
          <div style={{
            width:44, height:44, borderRadius:12, flexShrink:0,
            background:"linear-gradient(135deg,rgba(0,229,255,0.15),rgba(99,102,241,0.15))",
            border:"1px solid rgba(0,229,255,0.2)",
            display:"flex", alignItems:"center", justifyContent:"center", fontSize:22,
          }}>☁️</div>
          <div>
            <h1 style={{ margin:0, fontSize:22, fontWeight:600, letterSpacing:-0.3 }}>Cloud Sync</h1>
            <p style={{ margin:0, fontSize:12, color:"rgba(255,255,255,0.4)", fontFamily:"'DM Mono', monospace" }}>
              RedAI · Cybershield Hub
            </p>
          </div>
        </div>

        {/* Not-auth banner */}
        {noAuth && (
          <div style={{
            marginBottom:20, padding:"14px 18px", borderRadius:12,
            background:"rgba(245,158,11,0.08)", border:"1px solid rgba(245,158,11,0.3)",
            fontSize:13, color:"#f59e0b", display:"flex", alignItems:"center", gap:10,
            animation:"fadeUp 0.3s ease",
          }}>
            <span style={{ fontSize:18 }}>🔒</span>
            <div>
              <div style={{ fontWeight:600, marginBottom:2 }}>Not authenticated</div>
              <div style={{ opacity:0.8 }}>Your session token is missing — please log in first.</div>
            </div>
          </div>
        )}

        {/* Provider picker */}
        <div style={{ display:"flex", gap:8, marginBottom:20, animation:"fadeUp 0.4s ease 0.05s both" }}>
          {PROVIDERS.map(p => (
            <button key={p.id} onClick={() => setCreds(c => ({ ...c, provider: p.id }))} style={{
              flex:1, padding:"12px 8px", borderRadius:12, border:"none", cursor:"pointer",
              textAlign:"center",
              background: creds.provider===p.id ? "rgba(0,229,255,0.12)" : "rgba(255,255,255,0.03)",
              color:      creds.provider===p.id ? "#00e5ff" : "rgba(255,255,255,0.45)",
              outline:    creds.provider===p.id ? "1px solid rgba(0,229,255,0.3)" : "1px solid rgba(255,255,255,0.06)",
              transition:"all 0.2s",
            }}>
              <div style={{ fontSize:22, marginBottom:4 }}>{p.icon}</div>
              <div style={{ fontSize:13, fontWeight:600 }}>{p.label}</div>
              <div style={{ fontSize:10, opacity:0.6, fontFamily:"'DM Mono', monospace", marginTop:2 }}>{p.desc}</div>
            </button>
          ))}
        </div>

        {/* Credentials */}
        <div style={{
          padding:"20px", borderRadius:14, marginBottom:16,
          background:"rgba(255,255,255,0.03)", border:"1px solid rgba(255,255,255,0.07)",
          animation:"fadeUp 0.4s ease 0.1s both",
        }}>
          <div style={{ fontSize:11, color:"rgba(255,255,255,0.35)", textTransform:"uppercase", letterSpacing:1, marginBottom:14 }}>
            🔑 Credentials
          </div>
          {creds.provider==="s3" && (
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))", gap:10 }}>
              <Input placeholder="S3 Endpoint (https://s3.amazonaws.com)" value={creds.S3_ENDPOINT||""} onChange={set("S3_ENDPOINT")} />
              <Input placeholder="S3 Region (us-east-1)"                  value={creds.S3_REGION||""}   onChange={set("S3_REGION")} />
              <Input placeholder="Bucket name"                             value={creds.S3_BUCKET||""}   onChange={set("S3_BUCKET")} />
              <Input placeholder="Access Key ID"                           value={creds.S3_ACCESS_KEY||""} onChange={set("S3_ACCESS_KEY")} />
              <Input placeholder="Secret Access Key" type="password"       value={creds.S3_SECRET_KEY||""} onChange={set("S3_SECRET_KEY")} />
              <Input placeholder="Prefix (optional — e.g. redai/)"        value={creds.CLOUD_PREFIX||""} onChange={set("CLOUD_PREFIX")} />
            </div>
          )}
          {creds.provider==="gdrive" && (
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))", gap:10 }}>
              <Input placeholder="Access Token (ya29…)" type="password" value={creds.GDRIVE_ACCESS_TOKEN||""} onChange={set("GDRIVE_ACCESS_TOKEN")} />
              <Input placeholder="Folder ID"                             value={creds.GDRIVE_FOLDER_ID||""}   onChange={set("GDRIVE_FOLDER_ID")} />
            </div>
          )}
          {creds.provider==="dropbox" && (
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))", gap:10 }}>
              <Input placeholder="Access Token (sl.xxxxx)" type="password" value={creds.DROPBOX_ACCESS_TOKEN||""} onChange={set("DROPBOX_ACCESS_TOKEN")} />
              <Input placeholder="Root path (e.g. /redai)"                 value={creds.DROPBOX_ROOT||""}        onChange={set("DROPBOX_ROOT")} />
            </div>
          )}
        </div>

        {/* Upload zone */}
        <div
          onDragOver={e => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => { e.preventDefault(); setDragging(false); const f=e.dataTransfer.files[0]; if(f) doUpload(f); }}
          onClick={() => fileRef.current?.click()}
          style={{
            marginBottom:16, padding:"24px 20px", borderRadius:14, textAlign:"center", cursor:"pointer",
            border:`1.5px dashed ${dragging ? "rgba(0,229,255,0.7)" : "rgba(0,229,255,0.22)"}`,
            background: dragging ? "rgba(0,229,255,0.07)" : "rgba(0,229,255,0.02)",
            transition:"all 0.2s", animation:"fadeUp 0.4s ease 0.15s both",
          }}
        >
          <input ref={fileRef} type="file" style={{ display:"none" }}
            onChange={() => { const f=fileRef.current?.files?.[0]; if(f) doUpload(f); }} />
          {busy && uploadName ? (
            <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:10 }}>
              <span style={{
                display:"inline-block", width:18, height:18,
                border:"2px solid rgba(0,229,255,0.3)", borderTopColor:"#00e5ff",
                borderRadius:"50%", animation:"spin 0.8s linear infinite",
              }} />
              <span style={{ fontSize:13, color:"#00e5ff", fontFamily:"'DM Mono', monospace" }}>
                Uploading {uploadName}…
              </span>
            </div>
          ) : (
            <>
              <div style={{ fontSize:30, marginBottom:8 }}>⤴️</div>
              <div style={{ fontSize:14, fontWeight:500, color:"rgba(255,255,255,0.75)", marginBottom:4 }}>
                Drop file here or click to browse
              </div>
              <div style={{ fontSize:12, color:"rgba(255,255,255,0.3)", fontFamily:"'DM Mono', monospace" }}>
                Uploads to {creds.provider==="s3" ? (creds.S3_BUCKET||"your S3 bucket") :
                            creds.provider==="gdrive" ? "Google Drive" : "Dropbox"}
              </div>
            </>
          )}
        </div>

        {/* Error banner */}
        {errMsg && (
          <div style={{
            marginBottom:14, padding:"12px 16px", borderRadius:10,
            background:"rgba(239,68,68,0.08)", border:"1px solid rgba(239,68,68,0.25)",
            fontSize:13, color:"#ef4444",
            display:"flex", justifyContent:"space-between", alignItems:"flex-start",
            animation:"fadeUp 0.3s ease",
          }}>
            <span style={{ flex:1 }}>{errMsg}</span>
            <button onClick={() => setErrMsg("")}
              style={{ background:"none", border:"none", color:"#ef4444", cursor:"pointer", fontSize:16, marginLeft:12, padding:0, flexShrink:0 }}>✕</button>
          </div>
        )}

        {/* Success banner */}
        {success && (
          <div style={{
            marginBottom:14, padding:"12px 16px", borderRadius:10,
            background:"rgba(34,197,94,0.08)", border:"1px solid rgba(34,197,94,0.25)",
            fontSize:13, color:"#22c55e", animation:"fadeUp 0.3s ease",
          }}>{success}</div>
        )}

        {/* Files header */}
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:12, animation:"fadeUp 0.4s ease 0.2s both" }}>
          <div style={{ fontSize:11, color:"rgba(255,255,255,0.35)", textTransform:"uppercase", letterSpacing:1 }}>
            📂 Files {items.length>0 && `(${items.length})`}
          </div>
          <button onClick={refresh} disabled={busy} style={{
            display:"flex", alignItems:"center", gap:6,
            padding:"7px 16px", borderRadius:8, border:"none",
            cursor: busy ? "not-allowed" : "pointer",
            background:"rgba(0,229,255,0.1)", color:"#00e5ff",
            fontSize:12, fontWeight:600, opacity: busy ? 0.6 : 1, transition:"all 0.2s",
          }}>
            <span style={{ display:"inline-block", animation: busy ? "spin 1s linear infinite" : "none" }}>🔄</span>
            {busy ? "Loading…" : "Refresh"}
          </button>
        </div>

        {/* File cards */}
        <div style={{ animation:"fadeUp 0.4s ease 0.25s both" }}>
          {items.length===0 ? (
            <div style={{
              textAlign:"center", padding:"60px 20px", borderRadius:14,
              background:"rgba(255,255,255,0.02)", border:"1px solid rgba(255,255,255,0.05)",
            }}>
              <div style={{ fontSize:40, marginBottom:12 }}>☁️</div>
              <div style={{ color:"rgba(255,255,255,0.3)", fontSize:14 }}>No files yet</div>
              <div style={{ color:"rgba(255,255,255,0.2)", fontSize:12, marginTop:4 }}>Configure credentials and hit Refresh</div>
            </div>
          ) : (
            <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
              {items.map((it, i) => {
                const name = it.name || it.key.split("/").pop() || it.key;
                const ext  = name.split(".").pop()?.toLowerCase() || "";
                const icon =
                  ["png","jpg","jpeg","gif","webp","svg"].includes(ext) ? "🖼" :
                  ["mp4","mov","avi","mkv","webm"].includes(ext)        ? "🎬" :
                  ["mp3","wav","ogg","flac","aac"].includes(ext)        ? "🎵" :
                  ["zip","tar","gz","rar","7z"].includes(ext)           ? "🗜" :
                  ext==="pdf"                                            ? "📄" :
                  ["json","yaml","yml","toml","env"].includes(ext)      ? "⚙️" :
                  ["py","js","ts","sh","bash"].includes(ext)            ? "💻" : "📋";

                return (
                  <div key={it.key} style={{
                    display:"flex", alignItems:"center", gap:14,
                    padding:"14px 16px", borderRadius:12,
                    background:"rgba(255,255,255,0.03)", border:"1px solid rgba(255,255,255,0.07)",
                    transition:"border-color 0.2s",
                    animation:`fadeUp 0.3s ease ${Math.min(i*0.04,0.3)}s both`,
                  }}
                    onMouseEnter={e => (e.currentTarget.style.borderColor="rgba(0,229,255,0.2)")}
                    onMouseLeave={e => (e.currentTarget.style.borderColor="rgba(255,255,255,0.07)")}
                  >
                    <div style={{
                      width:42, height:42, borderRadius:10, flexShrink:0,
                      background:"rgba(0,229,255,0.06)", border:"1px solid rgba(0,229,255,0.12)",
                      display:"flex", alignItems:"center", justifyContent:"center", fontSize:18,
                    }}>{icon}</div>

                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{
                        fontSize:13, fontFamily:"'DM Mono', monospace", color:"#e2e8f0",
                        overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap",
                      }}>{name}</div>
                      <div style={{ fontSize:11, color:"rgba(255,255,255,0.35)", marginTop:3, display:"flex", gap:8 }}>
                        <span>{fmt(it.size)}</span>
                        {it.modified && <><span>·</span><span>{new Date(it.modified).toLocaleDateString()}</span></>}
                      </div>
                    </div>

                    <div style={{ display:"flex", gap:6, flexShrink:0 }}>
                      <button onClick={() => download(it.key)} disabled={busy} title="Download" style={{
                        width:36, height:36, borderRadius:8, border:"none",
                        cursor: busy ? "not-allowed" : "pointer",
                        background:"rgba(0,229,255,0.08)", color:"#00e5ff",
                        fontSize:16, display:"flex", alignItems:"center", justifyContent:"center",
                        transition:"background 0.2s", opacity: busy ? 0.5 : 1,
                      }}
                        onMouseEnter={e => (e.currentTarget.style.background="rgba(0,229,255,0.2)")}
                        onMouseLeave={e => (e.currentTarget.style.background="rgba(0,229,255,0.08)")}
                      >⬇️</button>
                      <button onClick={() => del(it.key, name)} disabled={busy} title="Delete" style={{
                        width:36, height:36, borderRadius:8, border:"none",
                        cursor: busy ? "not-allowed" : "pointer",
                        background:"rgba(239,68,68,0.08)", color:"#ef4444",
                        fontSize:16, display:"flex", alignItems:"center", justifyContent:"center",
                        transition:"background 0.2s", opacity: busy ? 0.5 : 1,
                      }}
                        onMouseEnter={e => (e.currentTarget.style.background="rgba(239,68,68,0.2)")}
                        onMouseLeave={e => (e.currentTarget.style.background="rgba(239,68,68,0.08)")}
                      >🗑</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
