// src/VideoMaker.tsx — CapCut-style Pro Editor | Mobile-first responsive
import { useState, useRef, useEffect, useCallback } from "react";
import {
  Film, Upload, Scissors, Music, Type, Sparkles,
  Download, Plus, WandSparkles, Crown,
  Play, Pause, Volume2, VolumeX,
  Image as ImageIcon, Captions,
  Layers, Wand2, Crop, X,
} from "lucide-react";

const BACKEND_URL = "https://web.redai.cybersheildhub.org";

type Clip = { id: string; path: string; duration: number; name: string };
type CaptionWord = { word: string; start: number; end: number };
type CaptionChunk = { id: string; text: string; start: number; end: number; x: number; y: number; size: number };
type Tool = "edit" | "photos" | "audio" | "text" | "effects" | "ai" | "export";

function parseSRT(srt: string): CaptionWord[] {
  const blocks = srt.trim().split(/\n\n+/);
  const words: CaptionWord[] = [];
  for (const block of blocks) {
    const lines = block.split("\n");
    if (lines.length < 3) continue;
    const timeLine = lines[1];
    const match = timeLine.match(/(\d+):(\d+):(\d+[,\.]\d+)\s*-->\s*(\d+):(\d+):(\d+[,\.]\d+)/);
    if (!match) continue;
    const toSec = (h: string, m: string, s: string) =>
      parseInt(h) * 3600 + parseInt(m) * 60 + parseFloat(s.replace(",", "."));
    const start = toSec(match[1], match[2], match[3]);
    const end = toSec(match[4], match[5], match[6]);
    const text = lines.slice(2).join(" ").trim();
    const ws = text.split(/\s+/);
    const dur = (end - start) / ws.length;
    ws.forEach((w, i) => words.push({ word: w, start: start + i * dur, end: start + (i + 1) * dur }));
  }
  return words;
}

function chunkWords(words: CaptionWord[], chunkSize = 3): CaptionChunk[] {
  const chunks: CaptionChunk[] = [];
  for (let i = 0; i < words.length; i += chunkSize) {
    const slice = words.slice(i, i + chunkSize);
    chunks.push({ id: `cap-${i}`, text: slice.map(w => w.word).join(" "), start: slice[0].start, end: slice[slice.length - 1].end, x: 50, y: 85, size: 32 });
  }
  return chunks;
}

async function initPaystackCheckout(token: string): Promise<void> {
  const r = await fetch(`${BACKEND_URL}/api/subscription/init`, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || "Failed to init subscription");
  const url = data.authorization_url || data.data?.authorization_url;
  if (url) window.location.href = url;
  else throw new Error("No checkout URL returned from server");
}

function PremiumLock({ label, token, onForceUnlock }: { label: string; token: string; onForceUnlock?: () => void }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const handleUpgrade = async () => {
    setLoading(true); setError("");
    try { await initPaystackCheckout(token); }
    catch (e: any) { setError(e.message); setLoading(false); }
  };
  return (
    <div className="absolute inset-0 z-10 rounded-xl flex flex-col items-center justify-center backdrop-blur-sm bg-black/75 select-none">
      <div className="flex flex-col items-center gap-2 p-4 text-center">
        <div className="w-10 h-10 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center">
          <Crown className="w-5 h-5 text-amber-400" />
        </div>
        <p className="text-xs text-amber-300 font-semibold uppercase tracking-wider">Premium Only</p>
        <p className="text-xs text-zinc-400 max-w-[140px]">{label}</p>
        {error && <p className="text-xs text-red-400 max-w-[140px]">{error}</p>}
        <button onClick={handleUpgrade} disabled={loading}
          className="mt-1 px-4 py-1.5 rounded-full bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold disabled:opacity-60 transition-colors flex items-center gap-1.5">
          {loading ? <span className="w-3 h-3 border border-black border-t-transparent rounded-full animate-spin" /> : <Crown className="w-3 h-3" />}
          {loading ? "Redirecting…" : "Upgrade to Premium"}
        </button>
        {onForceUnlock && (
          <button onClick={onForceUnlock} className="text-[10px] text-zinc-500 hover:text-zinc-300 underline mt-1">
            Already subscribed? Click to refresh
          </button>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white/3 border border-white/8 rounded-xl p-3">
      <p className="text-xs font-semibold text-zinc-300 mb-2.5 uppercase tracking-wide">{title}</p>
      {children}
    </div>
  );
}

function ToolBtn({ icon, label, active, premium, onClick }: { icon: React.ReactNode; label: string; active?: boolean; premium?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`flex flex-col items-center gap-1 px-3 py-2 rounded-lg transition-all relative ${active ? "bg-cyan-500/20 text-cyan-300" : "text-zinc-400 hover:text-zinc-200 hover:bg-white/5"}`}>
      {icon}
      <span className="text-[10px]">{label}</span>
      {premium && <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-amber-500 flex items-center justify-center"><Crown className="w-2 h-2 text-black" /></span>}
    </button>
  );
}

function MobileTab({ icon, label, active, premium, onClick }: { icon: React.ReactNode; label: string; active?: boolean; premium?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`flex flex-col items-center justify-center gap-0.5 py-1.5 flex-1 relative transition-all ${active ? "text-cyan-400" : "text-zinc-500"}`}>
      {active && <div className="absolute top-0 left-1/4 right-1/4 h-0.5 rounded-full bg-cyan-400" />}
      <div className={`relative transition-transform ${active ? "scale-110" : ""}`}>
        {icon}
        {premium && <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-amber-500 flex items-center justify-center"><Crown className="w-1.5 h-1.5 text-black" /></span>}
      </div>
      <span className="text-[9px] font-medium leading-none">{label}</span>
    </button>
  );
}

export default function VideoMaker() {
  const token = localStorage.getItem("redai_jwt") || "";
  const [isPremium, setIsPremium] = useState(localStorage.getItem("redai_subscription") === "active");
  const [subChecking, setSubChecking] = useState(false);

  const recheckSubscription = useCallback(() => {
    if (!token) return;
    setSubChecking(true);
    fetch(`${BACKEND_URL}/api/subscription/status`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async r => {
        const d = await r.json();
        const status = d?.status || d?.data?.status || d?.subscription?.status;
        const active = status === "active" || d?.is_premium === true || d?.data?.is_premium === true;
        setIsPremium(active);
        localStorage.setItem("redai_subscription", active ? "active" : "inactive");
      })
      .catch(() => setIsPremium(localStorage.getItem("redai_subscription") === "active"))
      .finally(() => setSubChecking(false));
  }, [token]);
  useEffect(() => { recheckSubscription(); }, [recheckSubscription]);

  const [activeTool, setActiveTool] = useState<Tool>("edit");
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [clips, setClips] = useState<Clip[]>([]);
  const [currentClip, setCurrentClip] = useState<Clip | null>(null);
  const [videoUrl, setVideoUrl] = useState("");
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [logs, setLogs] = useState("");
  const [running, setRunning] = useState(false);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [speed, setSpeed] = useState(1.0);
  const [aspect, setAspect] = useState("16:9");
  const [musicFile, setMusicFile] = useState<File | null>(null);
  const [musicVolume, setMusicVolume] = useState(0.3);
  const [newText, setNewText] = useState("");
  const [textPos, setTextPos] = useState<"top"|"center"|"bottom">("bottom");
  const [textSize, setTextSize] = useState(48);
  const [textStart, setTextStart] = useState(0);
  const [textDur, setTextDur] = useState(5);
  const [selectedFilter, setSelectedFilter] = useState("none");
  const [captions, setCaptions] = useState<CaptionChunk[]>([]);
  const [bgReplaceFile, setBgReplaceFile] = useState<File | null>(null);
  const [simpleMode, setSimpleMode] = useState(false);
  const [simpleImages, setSimpleImages] = useState<File[]>([]);
  const [simpleDuration, setSimpleDuration] = useState(60);
  const [simpleVoice, setSimpleVoice] = useState("");
  const [simpleDesc, setSimpleDesc] = useState("");
  const [simpleVideoUrl, setSimpleVideoUrl] = useState("");
  const [simpleLogs, setSimpleLogs] = useState("");

  // ── Photos tab state ──
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [photoDuration, setPhotoDuration] = useState(3);
  const [photoVoice, setPhotoVoice] = useState("");
  const [photoTransition, setPhotoTransition] = useState(true);
  const [photoLogs, setPhotoLogs] = useState("");
  const [photoRunning, setPhotoRunning] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const mobileVideoRef = useRef<HTMLVideoElement>(null);
  const getVid = useCallback(() => videoRef.current ?? mobileVideoRef.current, []);

  const videoContainerRef = useRef<HTMLDivElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const musicInputRef = useRef<HTMLInputElement>(null);
  const bgInputRef = useRef<HTMLInputElement>(null);
  const trimDragging = useRef<"start"|"end"|null>(null);

  const fmtTime = (s: number) => `${Math.floor(s/60).toString().padStart(2,"0")}:${Math.floor(s%60).toString().padStart(2,"0")}`;

  const api = useCallback(async (path: string, body: object) => {
    const r = await fetch(`${BACKEND_URL}${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`); return j;
  }, [token]);

  const run = useCallback(async (label: string, fn: () => Promise<void>) => {
    setRunning(true); setLogs(`${label}…`);
    try { await fn(); setLogs(`✅ ${label} done`); }
    catch (e: any) { setLogs(`❌ ${e.message}`); }
    finally { setRunning(false); }
  }, []);

  const setVideo = (url: string, clip?: Clip) => {
    const fullUrl = url.startsWith("http") ? url : BACKEND_URL + url;
    setVideoUrl(fullUrl); if (clip) setCurrentClip(clip);
  };

  useEffect(() => {
    const v = videoRef.current || mobileVideoRef.current;
    if (!v) return;
    const onTime = () => setCurrentTime(v.currentTime);
    const onDur = () => { setDuration(v.duration); if (!trimEnd) setTrimEnd(v.duration); };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    v.addEventListener("timeupdate", onTime); v.addEventListener("loadedmetadata", onDur);
    v.addEventListener("play", onPlay); v.addEventListener("pause", onPause);
    return () => { v.removeEventListener("timeupdate", onTime); v.removeEventListener("loadedmetadata", onDur); v.removeEventListener("play", onPlay); v.removeEventListener("pause", onPause); };
  }, []);

  useEffect(() => {
    if (!videoUrl) return;
    [videoRef, mobileVideoRef].forEach(r => {
      if (r.current && r.current.src !== videoUrl) { r.current.src = videoUrl; r.current.load(); }
    });
  }, [videoUrl]);

  useEffect(() => {
    [videoRef, mobileVideoRef].forEach(r => { if (r.current) r.current.muted = muted; });
  }, [muted]);

  const uploadClip = async (file: File) => {
    const blobUrl = URL.createObjectURL(file);
    setVideoUrl(blobUrl); setPlaying(false); setCurrentTime(0); setDuration(0);
    run("Uploading", async () => {
      const fd = new FormData(); fd.append("file", file);
      const r = await fetch(`${BACKEND_URL}/api/video/upload_clip`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd });
      const d = await r.json(); if (!r.ok) throw new Error(d.error);
      const clip: Clip = { id: d.clip_id, path: d.clip_path, duration: d.duration, name: file.name };
      setClips(prev => [...prev, clip]); setCurrentClip(clip); setTrimStart(0); setTrimEnd(d.duration || 0);
    });
  };

  // ── Photos to Video ──
  const doPhotosToVideo = async () => {
    if (photoFiles.length === 0) return;
    setPhotoRunning(true); setPhotoLogs("Converting photos to video…");
    try {
      const fileToDataURL = (f: File): Promise<string> => new Promise((res, rej) => {
        const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(f);
      });
      const images = await Promise.all(photoFiles.map(fileToDataURL));
      const r = await fetch(`${BACKEND_URL}/api/video/photos_to_video`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ images, duration_per_image: photoDuration, voice_over: photoVoice, transition: photoTransition }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      setVideo(d.video_url);
      setPhotoLogs(`✅ Done! ${d.images_count} photos → ${d.total_duration}s video`);
    } catch (e: any) {
      setPhotoLogs(`❌ ${e.message}`);
    } finally {
      setPhotoRunning(false);
    }
  };

  const onTrimPointerDown = (which: "start"|"end") => (e: React.PointerEvent) => {
    e.preventDefault(); (e.target as HTMLElement).setPointerCapture(e.pointerId);
    trimDragging.current = which;
    const onMove = (mv: PointerEvent) => {
      const bar = document.getElementById("trim-bar"); if (!bar) return;
      const rect = bar.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (mv.clientX - rect.left) / rect.width));
      const t = pct * duration;
      if (trimDragging.current === "start") setTrimStart(Math.min(t, trimEnd - 0.5));
      else setTrimEnd(Math.max(t, trimStart + 0.5));
    };
    const onUp = () => { trimDragging.current = null; window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); };
    window.addEventListener("pointermove", onMove); window.addEventListener("pointerup", onUp);
  };

  const capMouseDown = (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    const container = videoContainerRef.current; if (!container) return;
    const cap = captions.find(c => c.id === id)!;
    const rect = container.getBoundingClientRect();
    const sx = e.clientX - (cap.x/100)*rect.width; const sy = e.clientY - (cap.y/100)*rect.height;
    const onMove = (mv: MouseEvent) => {
      const r = container.getBoundingClientRect();
      const nx = Math.max(5, Math.min(95, ((mv.clientX-sx)/r.width)*100));
      const ny = Math.max(5, Math.min(95, ((mv.clientY-sy)/r.height)*100));
      setCaptions(prev => prev.map(c => c.id === id ? {...c, x: nx, y: ny} : c));
    };
    const onUp = () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
    window.addEventListener("mousemove", onMove); window.addEventListener("mouseup", onUp);
  };

  const activeCaptions = captions.filter(c => currentTime >= c.start && currentTime <= c.end);

  const doTrim = () => run("Trimming", async () => { if (!currentClip) throw new Error("No clip"); const d = await api("/api/video/trim", { input_path: currentClip.path, start: trimStart, end: trimEnd }); setVideo(d.video_url, {...currentClip, path: d.output_path, duration: trimEnd-trimStart}); });
  const doSpeed = () => run(`Speed ${speed}x`, async () => { if (!currentClip) throw new Error("No clip"); const d = await api("/api/video/speed", { video_path: currentClip.path, speed }); setVideo(d.video_url, {...currentClip, path: d.output_path}); });
  const doCrop = () => run(`Crop ${aspect}`, async () => { if (!currentClip) throw new Error("No clip"); const d = await api("/api/video/crop", { video_path: currentClip.path, aspect }); setVideo(d.video_url, {...currentClip, path: d.output_path}); });
  const doJoin = () => run("Joining clips", async () => { if (clips.length < 2) throw new Error("Need 2+ clips"); const d = await api("/api/video/join", { clips: clips.map(c => ({path:c.path,start:0,end:c.duration})) }); setVideo(d.video_url); });
  const doAddMusic = () => run("Adding music", async () => {
    if (!currentClip || !musicFile) throw new Error("Select clip and music");
    const reader = new FileReader(); const musicData = await new Promise<string>(res => { reader.onload = () => res(reader.result as string); reader.readAsDataURL(musicFile!); });
    const d = await api("/api/video/add_music", { video_path: currentClip.path, music_data: musicData, volume: musicVolume }); setVideo(d.video_url, {...currentClip, path: d.output_path});
  });
  const doAddText = () => run("Adding text", async () => { if (!currentClip || !newText.trim()) throw new Error("Enter text"); const d = await api("/api/video/add_text", { video_path: currentClip.path, text: newText, position: textPos, font_size: textSize, color: "white", start_time: textStart, end_time: textStart+textDur }); setVideo(d.video_url, {...currentClip, path: d.output_path}); setNewText(""); });
  const doFilter = () => run(`${selectedFilter} filter`, async () => { if (!currentClip) throw new Error("Select clip"); const d = await api("/api/video/filter", { video_path: currentClip.path, filter: selectedFilter }); setVideo(d.video_url, {...currentClip, path: d.output_path}); });
  const doAutoCaptions = () => run("Generating captions", async () => { if (!currentClip) throw new Error("Select clip"); const d = await api("/api/video/auto_captions", { video_path: currentClip.path }); setVideo(d.video_url, {...currentClip, path: d.output_path}); if (d.srt) setCaptions(chunkWords(parseSRT(d.srt), 3)); });
  const doBgRemoval = () => run("Removing background", async () => {
    if (!currentClip) throw new Error("Select clip");
    const fd = new FormData(); fd.append("video_path", currentClip.path); if (bgReplaceFile) fd.append("bg_image", bgReplaceFile);
    const r = await fetch(`${BACKEND_URL}/api/video/background_remove`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd });
    const d = await r.json(); if (!r.ok) throw new Error(d.error); setVideo(d.video_url, {...currentClip, path: d.output_path});
  });
  const doAiEnhance = () => run("Enhancing video", async () => { if (!currentClip) throw new Error("Select clip"); const d = await api("/api/video/ai_enhance", { video_path: currentClip.path }); setVideo(d.video_url, {...currentClip, path: d.output_path}); });

  const runSimpleMode = async () => {
    setSimpleLogs("Generating video…"); setSimpleVideoUrl("");
    try {
      const fileToDataURL = (f: File): Promise<string> => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(f); });
      const imagesPayload = simpleImages.length > 0 ? await Promise.all(simpleImages.map(fileToDataURL)) : [];
      const r = await fetch(`${BACKEND_URL}/api/video_maker`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ description: simpleDesc, images: imagesPayload, duration: simpleDuration, voice_over: simpleVoice }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      setSimpleVideoUrl(BACKEND_URL + d.video_url); setSimpleLogs("✅ Video generated!");
    } catch (e: any) { setSimpleLogs(`❌ ${e.message}`); }
  };

  const filters = [
    { id: "none", label: "None" }, { id: "grayscale", label: "🌫 B&W" }, { id: "sepia", label: "📜 Sepia" },
    { id: "vintage", label: "🎞 Vintage" }, { id: "cool", label: "🧊 Cool" }, { id: "warm", label: "🔥 Warm" },
    { id: "bright", label: "☀️ Bright" }, { id: "contrast", label: "⚡ Contrast" }, { id: "saturate", label: "🌈 Vibe" }, { id: "dramatic", label: "🎭 Dramatic" },
  ];

  const ToolContent = () => (
    <div className="space-y-3">

      {/* ── PHOTOS TAB ── */}
      {activeTool === "photos" && (
        <>
          <div className="flex items-start gap-2 p-3 rounded-xl bg-cyan-500/8 border border-cyan-500/20">
            <ImageIcon className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0"/>
            <p className="text-xs text-zinc-400">Upload photos to stitch into a slideshow video with transitions and optional voice narration.</p>
          </div>
          <Section title="Upload Photos">
            <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-white/15 rounded-xl cursor-pointer hover:border-cyan-500/40 transition-all mb-2">
              <Upload className="w-7 h-7 text-zinc-500 mb-1.5"/>
              <span className="text-xs text-zinc-400">
                {photoFiles.length > 0 ? `✅ ${photoFiles.length} photo${photoFiles.length > 1 ? "s" : ""} selected` : "Click to select photos"}
              </span>
              <span className="text-[10px] text-zinc-600 mt-0.5">Max 50 images</span>
              <input ref={photoInputRef} type="file" accept="image/*" multiple className="hidden"
                onChange={e => {
                  const newFiles = e.target.files ? Array.from(e.target.files) : [];
                  setPhotoFiles(prev => {
                    const existing = prev.map(f => f.name);
                    return [...prev, ...newFiles.filter(f => !existing.includes(f.name))].slice(0, 50);
                  });
                  e.target.value = "";
                }}/>
            </label>
            {photoFiles.length > 0 && (
              <>
                <div className="grid grid-cols-4 gap-1 mb-2 max-h-24 overflow-y-auto">
                  {photoFiles.map((f, i) => (
                    <div key={i} className="relative group">
                      <img src={URL.createObjectURL(f)} className="w-full h-12 object-cover rounded-lg border border-white/10" alt=""/>
                      <button onClick={() => setPhotoFiles(p => p.filter((_, idx) => idx !== i))}
                        className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-white text-[9px] hidden group-hover:flex items-center justify-center">✕</button>
                    </div>
                  ))}
                </div>
                <button onClick={() => setPhotoFiles([])} className="text-xs text-red-400 underline mb-2 block">Clear all</button>
              </>
            )}
          </Section>

          <Section title="Settings">
            <div className="mb-3">
              <div className="flex justify-between mb-1">
                <span className="text-xs text-zinc-400">Seconds per photo</span>
                <span className="text-xs text-cyan-300 font-mono">{photoDuration}s</span>
              </div>
              <input type="range" min={1} max={15} value={photoDuration} onChange={e => setPhotoDuration(parseInt(e.target.value))} className="w-full accent-cyan-400"/>
              <div className="flex justify-between text-[10px] text-zinc-600 mt-0.5"><span>1s</span><span>15s</span></div>
            </div>
            <div className="flex items-center justify-between mb-3 p-2 rounded-lg bg-white/5 border border-white/8">
              <div>
                <p className="text-xs text-zinc-300 font-medium">Fade Transitions</p>
                <p className="text-[10px] text-zinc-500">Smooth blend between photos</p>
              </div>
              <button onClick={() => setPhotoTransition(!photoTransition)}
                className={`w-10 h-5 rounded-full transition-colors relative ${photoTransition ? "bg-cyan-500" : "bg-zinc-700"}`}>
                <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${photoTransition ? "translate-x-5" : "translate-x-0.5"}`}/>
              </button>
            </div>
            <div>
              <span className="text-xs text-zinc-400 block mb-1.5">Voice-over narration <span className="text-zinc-600">(optional)</span></span>
              <textarea rows={3} value={photoVoice} onChange={e => setPhotoVoice(e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs text-white resize-none outline-none focus:border-cyan-500/50"
                placeholder="Text to speak over the video…"/>
            </div>
          </Section>

          {photoLogs && (
            <div className={`rounded-lg p-2.5 text-xs flex items-center gap-2 ${photoLogs.startsWith("❌") ? "bg-red-500/10 border border-red-500/20 text-red-300" : photoLogs.startsWith("✅") ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-300" : "bg-white/5 border border-white/10 text-zinc-300"}`}>
              {photoRunning && <span className="w-3 h-3 border border-cyan-400 border-t-transparent rounded-full animate-spin shrink-0"/>}
              {photoLogs}
            </div>
          )}

          <button onClick={doPhotosToVideo} disabled={photoFiles.length === 0 || photoRunning}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-500/20 to-blue-500/20 border border-cyan-500/40 text-cyan-200 text-sm font-semibold disabled:opacity-40 transition-all hover:from-cyan-500/30 hover:to-blue-500/30 flex items-center justify-center gap-2">
            {photoRunning
              ? <><span className="w-4 h-4 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin"/>Converting…</>
              : <><ImageIcon className="w-4 h-4"/>Make Video ({photoFiles.length} photo{photoFiles.length !== 1 ? "s" : ""})</>
            }
          </button>

          {photoFiles.length > 0 && (
            <p className="text-[10px] text-zinc-600 text-center">
              Estimated duration: ~{photoFiles.length * photoDuration}s
            </p>
          )}
        </>
      )}

      {activeTool === "edit" && (<>
        <Section title="Trim">
          <p className="text-xs text-zinc-500 mb-2">Drag the handles on the timeline below the preview</p>
          <button onClick={doTrim} disabled={running||!currentClip} className="w-full py-2 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-xs disabled:opacity-40 transition-colors">Apply Trim ({fmtTime(trimEnd-trimStart)})</button>
        </Section>
        <Section title="Speed">
          <div className="grid grid-cols-4 gap-1 mb-2">
            {[0.25,0.5,1,1.5,2,3,0.75,4].map(s => (
              <button key={s} onClick={() => setSpeed(s)} className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${speed===s?"bg-cyan-500/30 border border-cyan-500/50 text-cyan-200":"bg-white/5 border border-white/10 text-zinc-400 hover:text-white"}`}>{s}x</button>
            ))}
          </div>
          <button onClick={doSpeed} disabled={running||!currentClip||speed===1} className="w-full py-2 rounded-lg bg-white/5 border border-white/10 text-zinc-300 text-xs disabled:opacity-40 transition-colors">Apply Speed</button>
        </Section>
        <Section title="Aspect Ratio">
          <div className="grid grid-cols-2 gap-1.5 mb-2">
            {[["16:9","Wide"],["9:16","Vertical"],["1:1","Square"],["4:3","Classic"]].map(([a,l]) => (
              <button key={a} onClick={() => setAspect(a)} className={`py-2 rounded-lg text-xs font-medium transition-colors ${aspect===a?"bg-cyan-500/30 border border-cyan-500/50 text-cyan-200":"bg-white/5 border border-white/10 text-zinc-400 hover:text-white"}`}>{l}<br/><span className="text-[9px] opacity-60">{a}</span></button>
            ))}
          </div>
          <button onClick={doCrop} disabled={running||!currentClip} className="w-full py-2 rounded-lg bg-white/5 border border-white/10 text-zinc-300 text-xs disabled:opacity-40 transition-colors"><Crop className="w-3.5 h-3.5 inline mr-1"/>Apply Crop</button>
        </Section>
      </>)}

      {activeTool === "audio" && (
        <Section title="Background Music">
          <button onClick={() => musicInputRef.current?.click()} className="w-full py-2 rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-300 text-xs mb-2 transition-colors">
            <Music className="w-3.5 h-3.5 inline mr-1"/>{musicFile ? `✅ ${musicFile.name.slice(0,20)}` : "Choose Music File"}
          </button>
          <input ref={musicInputRef} type="file" accept="audio/*" className="hidden" onChange={e => e.target.files?.[0] && setMusicFile(e.target.files[0])} />
          <div className="mb-3">
            <div className="flex items-center justify-between mb-1"><span className="text-xs text-zinc-500">Volume</span><span className="text-xs text-zinc-300">{Math.round(musicVolume*100)}%</span></div>
            <input type="range" min={0} max={1} step={0.05} value={musicVolume} onChange={e => setMusicVolume(parseFloat(e.target.value))} className="w-full accent-cyan-400" />
          </div>
          <button onClick={doAddMusic} disabled={running||!musicFile||!currentClip} className="w-full py-2 rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-300 text-xs disabled:opacity-40 transition-colors">Add to Video</button>
        </Section>
      )}

      {activeTool === "text" && (
        <Section title="Text Overlay">
          <input type="text" placeholder="Your text here…" value={newText} onChange={e => setNewText(e.target.value)}
            className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-cyan-500/50 mb-2" />
          <div className="grid grid-cols-3 gap-1 mb-2">
            {["top","center","bottom"].map(p => <button key={p} onClick={() => setTextPos(p as any)} className={`py-1.5 rounded-lg text-xs capitalize transition-colors ${textPos===p?"bg-cyan-500/30 border border-cyan-500/50 text-cyan-200":"bg-white/5 border border-white/10 text-zinc-400"}`}>{p}</button>)}
          </div>
          <div className="grid grid-cols-2 gap-2 mb-2">
            <div><span className="text-[10px] text-zinc-500 block mb-1">Start (s)</span><input type="number" min={0} value={textStart} onChange={e => setTextStart(parseFloat(e.target.value))} className="w-full bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white outline-none" /></div>
            <div><span className="text-[10px] text-zinc-500 block mb-1">Duration (s)</span><input type="number" min={0.5} value={textDur} onChange={e => setTextDur(parseFloat(e.target.value))} className="w-full bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white outline-none" /></div>
          </div>
          <div className="mb-2"><span className="text-[10px] text-zinc-500 block mb-1">Font Size: {textSize}px</span><input type="range" min={16} max={96} value={textSize} onChange={e => setTextSize(parseInt(e.target.value))} className="w-full accent-cyan-400" /></div>
          <button onClick={doAddText} disabled={running||!newText.trim()||!currentClip} className="w-full py-2 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-xs disabled:opacity-40 transition-colors">Burn Text to Video</button>
        </Section>
      )}

      {activeTool === "effects" && (
        <Section title="Visual Filters">
          <div className="grid grid-cols-2 gap-1.5 mb-3">
            {filters.map(f => <button key={f.id} onClick={() => setSelectedFilter(f.id)} className={`py-2 rounded-lg text-xs font-medium transition-colors ${selectedFilter===f.id?"bg-cyan-500/30 border border-cyan-500/50 text-cyan-200":"bg-white/5 border border-white/10 text-zinc-400 hover:text-white"}`}>{f.label}</button>)}
          </div>
          <button onClick={doFilter} disabled={running||selectedFilter==="none"||!currentClip} className="w-full py-2 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-xs disabled:opacity-40 transition-colors">Apply Filter</button>
        </Section>
      )}

      {activeTool === "ai" && (<>
        <div className="relative">
          {!isPremium && <PremiumLock label="Auto-generate captions from speech" token={token} onForceUnlock={recheckSubscription} />}
          <Section title="🤖 AI Auto-Captions">
            <p className="text-xs text-zinc-500 mb-3">3-4 word caption chunks. Drag on preview to move.</p>
            <button onClick={doAutoCaptions} disabled={running||!currentClip} className="w-full py-2 rounded-lg bg-gradient-to-r from-purple-500/20 to-pink-500/20 border border-purple-500/40 text-purple-200 text-xs disabled:opacity-40">
              <Captions className="w-3.5 h-3.5 inline mr-1"/>Generate Captions
            </button>
            {captions.length > 0 && <button onClick={() => setCaptions([])} className="mt-2 w-full py-1.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-400 text-xs">Clear Captions</button>}
          </Section>
        </div>
        <div className="relative">
          {!isPremium && <PremiumLock label="Remove & replace video background" token={token} onForceUnlock={recheckSubscription} />}
          <Section title="🎭 Background Removal">
            <p className="text-xs text-zinc-500 mb-2">Remove background from each frame.</p>
            <button onClick={() => bgInputRef.current?.click()} className="w-full py-1.5 rounded-lg bg-white/5 border border-white/10 text-zinc-300 text-xs mb-2">{bgReplaceFile ? `✅ ${bgReplaceFile.name.slice(0,18)}` : "Custom Background (optional)"}</button>
            <input ref={bgInputRef} type="file" accept="image/*" className="hidden" onChange={e => setBgReplaceFile(e.target.files?.[0] || null)} />
            <button onClick={doBgRemoval} disabled={running||!currentClip} className="w-full py-2 rounded-lg bg-gradient-to-r from-emerald-500/20 to-cyan-500/20 border border-emerald-500/40 text-emerald-200 text-xs disabled:opacity-40">
              <Layers className="w-3.5 h-3.5 inline mr-1"/>Remove Background
            </button>
          </Section>
        </div>
        <div className="relative">
          {!isPremium && <PremiumLock label="AI-powered video enhancement" token={token} onForceUnlock={recheckSubscription} />}
          <Section title="✨ AI Enhance">
            <p className="text-xs text-zinc-500 mb-3">Upscale, denoise, and sharpen your video.</p>
            <button onClick={doAiEnhance} disabled={running||!currentClip} className="w-full py-2 rounded-lg bg-gradient-to-r from-amber-500/20 to-orange-500/20 border border-amber-500/40 text-amber-200 text-xs disabled:opacity-40">
              <WandSparkles className="w-3.5 h-3.5 inline mr-1"/>Enhance Video
            </button>
          </Section>
        </div>
      </>)}

      {activeTool === "export" && (
        <Section title="Export Video">
          {videoUrl ? (<div className="space-y-2">
            <a href={videoUrl} download="redai_video.mp4" className="flex items-center justify-center gap-2 w-full py-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-black text-sm font-bold transition-colors"><Download className="w-4 h-4"/>Download MP4</a>
            {!isPremium && <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20"><div className="flex items-center gap-2 mb-1"><Crown className="w-3.5 h-3.5 text-amber-400"/><span className="text-xs text-amber-300 font-semibold">Premium features</span></div><p className="text-[10px] text-zinc-400">AI captions, background removal, enhance & 4K export</p></div>}
          </div>) : <p className="text-xs text-zinc-500">Edit your video first, then export here.</p>}
        </Section>
      )}
    </div>
  );

  const TrimBar = () => (
    currentClip && duration > 0 ? (
      <div className="px-3 pb-2">
        <p className="text-[10px] text-zinc-500 mb-1">
          ✂️ <span className="text-cyan-400">{fmtTime(trimStart)}</span> → <span className="text-cyan-400">{fmtTime(trimEnd)}</span>
          <span className="ml-1.5 text-zinc-600">({fmtTime(trimEnd-trimStart)})</span>
        </p>
        <div id="trim-bar" className="relative h-7 bg-white/5 rounded-lg" style={{ overflow: "visible" }}>
          <div className="absolute inset-y-0 left-0 bg-black/40 rounded-l-lg" style={{ width: `${(trimStart/duration)*100}%` }} />
          <div className="absolute inset-y-0 bg-cyan-500/25 border-y-2 border-cyan-500/70" style={{ left: `${(trimStart/duration)*100}%`, right: `${((duration-trimEnd)/duration)*100}%` }} />
          <div className="absolute inset-y-0 right-0 bg-black/40 rounded-r-lg" style={{ width: `${((duration-trimEnd)/duration)*100}%` }} />
          <div tabIndex={0} className="absolute top-0 bottom-0 w-5 bg-cyan-400 rounded-l-md cursor-ew-resize flex items-center justify-center z-20 touch-none focus:outline-none focus:ring-1 focus:ring-cyan-300"
            style={{ left: `calc(${(trimStart/duration)*100}% - 10px)` }}
            onPointerDown={onTrimPointerDown("start")}
            onKeyDown={e => { const s = e.shiftKey?1:0.1; if(e.key==="ArrowLeft"){e.preventDefault();setTrimStart(v=>Math.max(0,Math.min(v-s,trimEnd-0.5)));} if(e.key==="ArrowRight"){e.preventDefault();setTrimStart(v=>Math.min(v+s,trimEnd-0.5));} }}>
            <div className="flex flex-col gap-0.5"><div className="w-0.5 h-2 bg-black/60 rounded"/><div className="w-0.5 h-2 bg-black/60 rounded"/></div>
          </div>
          <div tabIndex={0} className="absolute top-0 bottom-0 w-5 bg-cyan-400 rounded-r-md cursor-ew-resize flex items-center justify-center z-20 touch-none focus:outline-none focus:ring-1 focus:ring-cyan-300"
            style={{ left: `calc(${(trimEnd/duration)*100}% - 10px)` }}
            onPointerDown={onTrimPointerDown("end")}
            onKeyDown={e => { const s = e.shiftKey?1:0.1; if(e.key==="ArrowLeft"){e.preventDefault();setTrimEnd(v=>Math.max(v-s,trimStart+0.5));} if(e.key==="ArrowRight"){e.preventDefault();setTrimEnd(v=>Math.min(v+s,duration));} }}>
            <div className="flex flex-col gap-0.5"><div className="w-0.5 h-2 bg-black/60 rounded"/><div className="w-0.5 h-2 bg-black/60 rounded"/></div>
          </div>
          <div className="absolute top-0 bottom-0 w-0.5 bg-white/80 z-10 pointer-events-none" style={{ left: `${(currentTime/duration)*100}%` }} />
        </div>
      </div>
    ) : null
  );

  const PlaybackBar = () => (
    <div className="bg-[#111113] border-t border-white/8 px-3 pt-2 pb-1">
      <div className="flex items-center gap-3">
        <button onClick={() => playing ? getVid()?.pause() : getVid()?.play()} className="text-white shrink-0">
          {playing ? <Pause className="w-4 h-4"/> : <Play className="w-4 h-4"/>}
        </button>
        <button onClick={() => setMuted(!muted)} className="text-zinc-400 shrink-0">
          {muted ? <VolumeX className="w-4 h-4"/> : <Volume2 className="w-4 h-4"/>}
        </button>
        <span className="text-[10px] text-zinc-500 font-mono shrink-0">{fmtTime(currentTime)}</span>
        <div className="flex-1 h-1.5 bg-white/10 rounded-full relative cursor-pointer"
          onClick={e => { const rect = e.currentTarget.getBoundingClientRect(); const v = getVid(); if(v) v.currentTime = ((e.clientX-rect.left)/rect.width)*duration; }}>
          <div className="absolute inset-y-0 left-0 bg-cyan-500 rounded-full" style={{ width: `${duration?(currentTime/duration)*100:0}%` }} />
        </div>
        <span className="text-[10px] text-zinc-500 font-mono shrink-0">{fmtTime(duration)}</span>
        {videoUrl && <a href={videoUrl} download="redai_video.mp4" className="shrink-0"><Download className="w-4 h-4 text-zinc-400 hover:text-white transition-colors"/></a>}
      </div>
      <TrimBar />
    </div>
  );

  return (
    <div className="flex flex-col h-full bg-[#0a0a0b] text-white" style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>

      {/* Top Bar */}
      <div className="flex items-center justify-between px-3 md:px-4 py-2 border-b border-white/8 bg-[#0f0f11] shrink-0">
        <div className="flex items-center gap-1.5">
          <button onClick={() => setSimpleMode(false)} className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-all ${!simpleMode?"bg-cyan-500/20 border-cyan-500/40 text-cyan-300":"border-white/10 text-zinc-400"}`}>
            <Film className="w-3 h-3 inline mr-1"/>Pro Editor
          </button>
          <button onClick={() => setSimpleMode(true)} className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-all ${simpleMode?"bg-cyan-500/20 border-cyan-500/40 text-cyan-300":"border-white/10 text-zinc-400"}`}>
            <ImageIcon className="w-3 h-3 inline mr-1"/>Quick Video
          </button>
        </div>
        <h1 className="text-sm font-semibold text-white tracking-tight hidden md:flex items-center gap-2"><Film className="w-4 h-4 text-cyan-400"/>Video Maker</h1>
        <div className="flex items-center gap-2">
          {subChecking ? (
            <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-zinc-800 border border-white/10 text-zinc-400 text-xs"><span className="w-2.5 h-2.5 border border-zinc-400 border-t-transparent rounded-full animate-spin"/><span className="hidden sm:inline">Checking…</span></div>
          ) : !isPremium ? (
            <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs"><Crown className="w-3 h-3"/><span className="hidden sm:inline">Free</span></div>
          ) : (
            <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs"><Crown className="w-3 h-3"/><span className="hidden sm:inline">Premium</span></div>
          )}
        </div>
      </div>

      {/* Simple Mode */}
      {simpleMode ? (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="flex items-start gap-3 p-3 rounded-xl bg-cyan-500/8 border border-cyan-500/20">
            <Film className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0"/>
            <div>
              <p className="text-xs text-cyan-300 font-semibold mb-0.5">Quick Video mode</p>
              <p className="text-xs text-zinc-400">For trimming, filters, AI tools — <button onClick={() => setSimpleMode(false)} className="text-cyan-400 underline">switch to Pro Editor</button>.</p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-4">
              <div><label className="text-xs text-zinc-400 uppercase tracking-wider font-medium block mb-1.5">Description</label><textarea className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white resize-none outline-none focus:border-cyan-500/50" rows={3} placeholder="Describe your video..." value={simpleDesc} onChange={e => setSimpleDesc(e.target.value)}/></div>
              <div>
                <label className="text-xs text-zinc-400 uppercase tracking-wider font-medium block mb-1.5">Images <span className="text-zinc-600 normal-case">(optional)</span></label>
                <label className="flex flex-col items-center justify-center p-6 border-2 border-dashed border-white/15 rounded-xl cursor-pointer hover:border-cyan-500/40 transition-all">
                  <Upload className="w-8 h-8 text-zinc-500 mb-2"/>
                  <span className="text-sm text-zinc-400">{simpleImages.length > 0 ? `✅ ${simpleImages.length} image${simpleImages.length>1?"s":""}` : "Drop or click to upload"}</span>
                  <input type="file" accept="image/*" multiple className="hidden" onChange={e => { const n = e.target.files?Array.from(e.target.files):[]; setSimpleImages(p => { const ex=p.map(f=>f.name); return [...p,...n.filter(f=>!ex.includes(f.name))]; }); e.target.value=""; }}/>
                </label>
                {simpleImages.length > 0 && <button onClick={() => setSimpleImages([])} className="mt-1.5 text-xs text-red-400 underline">Clear all</button>}
              </div>
              <div><label className="text-xs text-zinc-400 uppercase tracking-wider font-medium block mb-1.5">Duration (s)</label><input type="number" min={10} max={300} value={simpleDuration} onChange={e => setSimpleDuration(parseInt(e.target.value))} className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white outline-none"/></div>
              <div><label className="text-xs text-zinc-400 uppercase tracking-wider font-medium block mb-1.5">Voice-over narration</label><textarea rows={3} className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white resize-none outline-none focus:border-cyan-500/50" placeholder="Narration text..." value={simpleVoice} onChange={e => setSimpleVoice(e.target.value)}/></div>
              <button onClick={runSimpleMode} disabled={!simpleDesc.trim()&&simpleImages.length===0} className="w-full py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-bold text-sm disabled:opacity-50 transition-colors">Generate Video</button>
            </div>
            <div className="space-y-4">
              {simpleLogs && <div className={`rounded-xl border p-3 text-sm flex items-center gap-2 ${simpleLogs.startsWith("❌")?"bg-red-500/10 border-red-500/20 text-red-300":simpleLogs.startsWith("✅")?"bg-emerald-500/10 border-emerald-500/20 text-emerald-300":"bg-white/5 border-white/10 text-zinc-300"}`}>{!simpleLogs.startsWith("✅")&&!simpleLogs.startsWith("❌")&&<span className="w-4 h-4 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin shrink-0"/>}{simpleLogs}</div>}
              {simpleVideoUrl ? (<div className="space-y-2"><video src={simpleVideoUrl} controls autoPlay className="w-full rounded-xl border border-white/10 bg-black"/><a href={simpleVideoUrl} download="redai_video.mp4" className="flex items-center justify-center gap-2 w-full py-2 rounded-lg bg-cyan-500 text-black text-sm font-bold"><Download className="w-4 h-4"/>Download MP4</a></div>
              ) : (<div className="flex flex-col items-center justify-center h-48 rounded-xl border-2 border-dashed border-white/8 text-center p-4"><Film className="w-10 h-10 text-zinc-700 mb-3"/><p className="text-sm text-zinc-500">Generated video will appear here</p></div>)}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* ══ DESKTOP LAYOUT ══ */}
          <div className="hidden md:flex flex-1 overflow-hidden">
            <div className="w-48 border-r border-white/8 bg-[#0f0f11] flex flex-col">
              <div className="p-3 border-b border-white/8">
                <p className="text-xs text-zinc-400 uppercase tracking-wider font-medium mb-2">Clips</p>
                <button onClick={() => videoInputRef.current?.click()} className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-xs hover:bg-cyan-500/25 transition-colors"><Plus className="w-3.5 h-3.5"/>Add Clip</button>
                <input ref={videoInputRef} type="file" accept="video/*" className="hidden" onChange={e => e.target.files?.[0] && uploadClip(e.target.files[0])}/>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                {clips.length === 0 && <div className="text-center py-8 px-2"><Film className="w-8 h-8 text-zinc-700 mx-auto mb-2"/><p className="text-xs text-zinc-600">Upload a video clip to start</p></div>}
                {clips.map(clip => (
                  <button key={clip.id} onClick={() => { setCurrentClip(clip); setTrimStart(0); setTrimEnd(clip.duration); }}
                    className={`w-full flex items-start gap-2 p-2 rounded-lg text-left transition-all ${currentClip?.id===clip.id?"bg-cyan-500/15 border border-cyan-500/30":"border border-transparent hover:bg-white/5"}`}>
                    <div className="w-full"><p className="text-xs text-white font-medium truncate">{clip.name}</p><p className="text-[10px] text-zinc-500 mt-0.5">{fmtTime(clip.duration)}</p></div>
                  </button>
                ))}
                {clips.length > 1 && <button onClick={doJoin} disabled={running} className="w-full py-1.5 rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-300 text-xs hover:bg-purple-500/25 transition-colors mt-2">Join All ({clips.length})</button>}
              </div>
            </div>

            <div className="flex-1 flex flex-col overflow-hidden">
              <div ref={videoContainerRef} className="relative flex-1 bg-black flex items-center justify-center overflow-hidden" style={{ minHeight: 0 }}>
                <video ref={videoRef} className="max-w-full max-h-full" style={{ display: videoUrl?"block":"none" }} muted={muted} preload="auto" playsInline
                  onClick={() => playing ? videoRef.current?.pause() : videoRef.current?.play()}/>
                {videoUrl && activeCaptions.map(cap => (
                  <div key={cap.id} className="absolute cursor-grab active:cursor-grabbing select-none" style={{ left:`${cap.x}%`, top:`${cap.y}%`, transform:"translate(-50%,-50%)", zIndex:10 }} onMouseDown={e => capMouseDown(cap.id, e)} onWheel={e => { e.preventDefault(); setCaptions(p => p.map(c => c.id===cap.id?{...c,size:Math.max(12,Math.min(80,c.size-e.deltaY*0.1))}:c)); }}>
                    <span className="font-black text-white" style={{ fontSize:`${cap.size}px`, textShadow:"0 2px 8px rgba(0,0,0,0.9)", display:"block", maxWidth:"80vw", textAlign:"center" }}>{cap.text}</span>
                  </div>
                ))}
                {!videoUrl && (
                  <div className="text-center">
                    <Film className="w-16 h-16 text-zinc-800 mx-auto mb-3"/>
                    <p className="text-zinc-600 text-sm">Upload a clip or create from photos</p>
                    <div className="flex gap-2 justify-center mt-3">
                      <button onClick={() => videoInputRef.current?.click()} className="px-4 py-2 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-xs">+ Add Clip</button>
                      <button onClick={() => setActiveTool("photos")} className="px-4 py-2 rounded-lg bg-blue-500/15 border border-blue-500/30 text-blue-300 text-xs">📷 Photos</button>
                    </div>
                  </div>
                )}
                {videoUrl && !playing && <div className="absolute inset-0 flex items-center justify-center cursor-pointer" onClick={() => videoRef.current?.play()}><div className="w-14 h-14 rounded-full bg-black/40 border border-white/20 flex items-center justify-center backdrop-blur-sm"><Play className="w-6 h-6 text-white ml-0.5"/></div></div>}
              </div>
              {videoUrl && <PlaybackBar/>}
              {logs && <div className="px-4 py-1.5 bg-[#0f0f11] border-t border-white/5 text-xs text-zinc-400 flex items-center gap-2">{running && <span className="w-3 h-3 border border-cyan-400 border-t-transparent rounded-full animate-spin"/>}{logs}</div>}
            </div>

            {/* Tool panel — now with Photos tab */}
            <div className="w-64 border-l border-white/8 bg-[#0f0f11] flex flex-col overflow-y-auto">
              <div className="grid grid-cols-4 gap-0.5 p-2 border-b border-white/8">
                <ToolBtn icon={<Scissors className="w-4 h-4"/>} label="Edit" active={activeTool==="edit"} onClick={() => setActiveTool("edit")}/>
                <ToolBtn icon={<ImageIcon className="w-4 h-4"/>} label="Photos" active={activeTool==="photos"} onClick={() => setActiveTool("photos")}/>
                <ToolBtn icon={<Music className="w-4 h-4"/>} label="Audio" active={activeTool==="audio"} onClick={() => setActiveTool("audio")}/>
                <ToolBtn icon={<Type className="w-4 h-4"/>} label="Text" active={activeTool==="text"} onClick={() => setActiveTool("text")}/>
                <ToolBtn icon={<Sparkles className="w-4 h-4"/>} label="Effects" active={activeTool==="effects"} onClick={() => setActiveTool("effects")}/>
                <ToolBtn icon={<Wand2 className="w-4 h-4"/>} label="AI" premium active={activeTool==="ai"} onClick={() => setActiveTool("ai")}/>
                <ToolBtn icon={<Download className="w-4 h-4"/>} label="Export" active={activeTool==="export"} onClick={() => setActiveTool("export")}/>
              </div>
              <div className="flex-1 p-3"><ToolContent/></div>
            </div>
          </div>

          {/* ══ MOBILE LAYOUT ══ */}
          <div className="flex md:hidden flex-col flex-1 overflow-hidden">
            <div ref={videoContainerRef} className="relative bg-black flex items-center justify-center shrink-0" style={{ height: "38vh" }}>
              <video ref={mobileVideoRef} className="max-w-full max-h-full" style={{ display: videoUrl?"block":"none" }} muted={muted} preload="auto" playsInline
                onClick={() => playing ? mobileVideoRef.current?.pause() : mobileVideoRef.current?.play()}/>
              {videoUrl && activeCaptions.map(cap => (
                <div key={cap.id} className="absolute select-none" style={{ left:`${cap.x}%`, top:`${cap.y}%`, transform:"translate(-50%,-50%)", zIndex:10 }}>
                  <span className="font-black text-white" style={{ fontSize:`${Math.round(cap.size*0.7)}px`, textShadow:"0 2px 8px rgba(0,0,0,0.9)", display:"block", textAlign:"center" }}>{cap.text}</span>
                </div>
              ))}
              {!videoUrl && <div className="text-center px-4"><Film className="w-10 h-10 text-zinc-800 mx-auto mb-2"/><p className="text-zinc-600 text-xs">Add a clip or tap Photos to create from images</p></div>}
              {videoUrl && !playing && (
                <div className="absolute inset-0 flex items-center justify-center" onClick={() => mobileVideoRef.current?.play()}>
                  <div className="w-11 h-11 rounded-full bg-black/50 border border-white/20 flex items-center justify-center"><Play className="w-5 h-5 text-white ml-0.5"/></div>
                </div>
              )}
              {logs && (
                <div className={`absolute bottom-2 left-2 right-2 rounded-lg px-3 py-1.5 text-xs flex items-center gap-2 ${logs.startsWith("❌")?"bg-red-900/90 text-red-300":logs.startsWith("✅")?"bg-emerald-900/90 text-emerald-300":"bg-black/80 text-zinc-300"}`}>
                  {running && <span className="w-3 h-3 border border-cyan-400 border-t-transparent rounded-full animate-spin shrink-0"/>}
                  <span className="truncate">{logs}</span>
                </div>
              )}
            </div>

            {videoUrl && <PlaybackBar/>}

            <div className="bg-[#0f0f11] border-t border-white/8 px-3 py-2 shrink-0">
              <div className="flex items-center gap-2 overflow-x-auto" style={{ WebkitOverflowScrolling:"touch", scrollbarWidth:"none" }}>
                <button onClick={() => videoInputRef.current?.click()}
                  className="shrink-0 flex flex-col items-center justify-center gap-1 w-14 h-14 rounded-xl bg-cyan-500/10 border-2 border-dashed border-cyan-500/40">
                  <Plus className="w-4 h-4 text-cyan-400"/><span className="text-[9px] text-cyan-400 font-medium">Add</span>
                </button>
                <input ref={videoInputRef} type="file" accept="video/*" className="hidden" onChange={e => e.target.files?.[0] && uploadClip(e.target.files[0])}/>
                {clips.map(clip => (
                  <button key={clip.id} onClick={() => { setCurrentClip(clip); setTrimStart(0); setTrimEnd(clip.duration); }}
                    className={`shrink-0 flex flex-col items-center justify-center gap-1 w-14 h-14 rounded-xl border-2 transition-all ${currentClip?.id===clip.id?"border-cyan-400 bg-cyan-500/15":"border-white/15 bg-white/5"}`}>
                    <Film className={`w-4 h-4 ${currentClip?.id===clip.id?"text-cyan-400":"text-zinc-500"}`}/>
                    <span className="text-[9px] text-zinc-400">{fmtTime(clip.duration)}</span>
                  </button>
                ))}
                {clips.length > 1 && (
                  <button onClick={doJoin} disabled={running} className="shrink-0 flex flex-col items-center justify-center gap-1 w-14 h-14 rounded-xl border-2 border-purple-500/40 bg-purple-500/10">
                    <Layers className="w-4 h-4 text-purple-400"/><span className="text-[9px] text-purple-400">Join</span>
                  </button>
                )}
              </div>
            </div>

            {mobileSheetOpen && (
              <>
                <div className="fixed inset-0 z-40 bg-black/50" onClick={() => setMobileSheetOpen(false)}/>
                <div className="fixed left-0 right-0 z-50 bg-[#141417] border-t border-white/10 rounded-t-2xl flex flex-col" style={{ bottom: "56px", maxHeight: "58vh" }}>
                  <div className="flex items-center justify-between px-4 pt-4 pb-2 border-b border-white/8">
                    <div className="absolute top-2 left-1/2 -translate-x-1/2 w-10 h-1 rounded-full bg-white/20"/>
                    <span className="text-sm font-semibold text-white capitalize">{activeTool === "ai" ? "AI Tools" : activeTool === "photos" ? "📷 Photos to Video" : activeTool}</span>
                    <button onClick={() => setMobileSheetOpen(false)} className="text-zinc-400 hover:text-white p-1 rounded-lg"><X className="w-4 h-4"/></button>
                  </div>
                  <div className="overflow-y-auto flex-1 p-4 space-y-3 pb-6">
                    <ToolContent/>
                  </div>
                </div>
              </>
            )}

            {/* Mobile tab bar — now with Photos */}
            <div className="bg-[#0f0f11] border-t border-white/10 shrink-0 flex items-stretch" style={{ height: "56px" }}>
              {([
                { id: "edit" as Tool,    icon: <Scissors className="w-4 h-4"/>,   label: "Edit" },
                { id: "photos" as Tool,  icon: <ImageIcon className="w-4 h-4"/>,  label: "Photos" },
                { id: "audio" as Tool,   icon: <Music className="w-4 h-4"/>,      label: "Audio" },
                { id: "text" as Tool,    icon: <Type className="w-4 h-4"/>,       label: "Text" },
                { id: "effects" as Tool, icon: <Sparkles className="w-4 h-4"/>,  label: "FX" },
                { id: "ai" as Tool,      icon: <Wand2 className="w-4 h-4"/>,     label: "AI", premium: true },
                { id: "export" as Tool,  icon: <Download className="w-4 h-4"/>,  label: "Save" },
              ] as const).map(tab => (
                <MobileTab key={tab.id}
                  icon={tab.icon} label={tab.label}
                  active={activeTool === tab.id && mobileSheetOpen}
                  premium={"premium" in tab ? tab.premium : false}
                  onClick={() => {
                    if (activeTool === tab.id && mobileSheetOpen) { setMobileSheetOpen(false); }
                    else { setActiveTool(tab.id); setMobileSheetOpen(true); }
                  }}
                />
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
