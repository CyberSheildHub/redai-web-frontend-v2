// src/VoiceMode.tsx
import { useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import { Crown, Mic, MicOff, Send, Loader2 } from "lucide-react";

const BACKEND_URL = "https://web.redai.cybersheildhub.org";

type Msg = { who: "You" | "RedAI"; text: string };

// Detect native mobile bridge (set by index.tsx)
const IS_MOBILE = !!(window as any).isRedAIMobile;

export default function VoiceMode() {
  const token = localStorage.getItem("redai_jwt") || "";

  const [subscription, setSubscription] = useState<"active" | "inactive" | "loading">("loading");
  const [isRecording,  setIsRecording]  = useState(false);
  const [isUploading,  setIsUploading]  = useState(false);
  const [conversation, setConversation] = useState<Msg[]>([]);
  const [currentReply, setCurrentReply] = useState("");
  const [statusMsg,    setStatusMsg]    = useState("Tap the mic to start speaking");

  const [provider, setProvider] = useState<"gtts" | "coqui" | "azure">("gtts");
  const [voice,    setVoice]    = useState("en-uk");
  const [locale,   setLocale]   = useState("en-US");

  // Web-only refs
  const socketRef        = useRef<Socket | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef        = useRef<Blob[]>([]);
  const mimeRef          = useRef("audio/webm");
  const [canSend, setCanSend] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);

  // Auto-scroll transcript
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [conversation, currentReply]);

  // ── Subscription check ──────────────────────────────────
  useEffect(() => {
    if (!token) { setSubscription("inactive"); return; }
    (async () => {
      try {
        const r = await fetch(`${BACKEND_URL}/api/subscription/status`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (r.ok) {
          const j = await r.json();
          setSubscription(j.subscription?.status === "active" ? "active" : "inactive");
        } else {
          setSubscription("inactive");
        }
      } catch {
        setSubscription("inactive");
      }
    })();
  }, [token]);

  // ── Web socket (web browser only) ──────────────────────
  useEffect(() => {
    if (subscription !== "active" || IS_MOBILE) return;

    const s = io(BACKEND_URL, { path: "/socket.io", transports: ["websocket"] });
    socketRef.current = s;

    s.on("voice_transcript", ({ text }: { text: string }) =>
      setConversation((p) => [...p, { who: "You", text }])
    );
    s.on("voice_reply_delta", ({ delta }: { delta: string }) =>
      setCurrentReply((p) => p + (delta || ""))
    );
    s.on("voice_reply_done", ({ text }: { text: string }) => {
      const final = (text || currentReply).trim();
      if (final) setConversation((p) => [...p, { who: "RedAI", text: final }]);
      setCurrentReply("");
      setStatusMsg("Tap the mic to start speaking");
    });
    s.on("voice_audio", ({ audio }: { audio: string }) => {
      try {
        const bytes = new Uint8Array(audio.match(/.{1,2}/g)!.map((b) => parseInt(b, 16)));
        const url   = URL.createObjectURL(new Blob([bytes], { type: "audio/mp3" }));
        new Audio(url).play().catch(() => {});
      } catch {}
    });
    s.on("voice_error", ({ error }: { error: string }) => {
      setStatusMsg(`Error: ${error}`);
    });

    return () => { s.disconnect(); socketRef.current = null; };
  }, [subscription]);

  // ── Native bridge event listener ────────────────────────
  useEffect(() => {
    if (!IS_MOBILE || subscription !== "active") return;

    const handler = (e: Event) => {
      const data = (e as CustomEvent).detail;
      console.log("[VoiceMode] Native event:", data.type);

      switch (data.type) {
        case "RECORDING_STARTED":
          setIsRecording(true);
          setStatusMsg("🔴 Recording... Tap stop when done");
          break;

        case "UPLOADING":
          setIsRecording(false);
          setIsUploading(true);
          setStatusMsg("⏳ Processing your voice...");
          break;

        case "VOICE_RESULT": {
          setIsUploading(false);
          setStatusMsg("Tap the mic to start speaking");

          if (data.transcript) {
            setConversation((p) => [...p, { who: "You", text: data.transcript }]);
          }
          if (data.reply) {
            setConversation((p) => [...p, { who: "RedAI", text: data.reply }]);
          }

          // Play audio if provided
          if (data.audio_b64) {
            try {
              const byteStr  = atob(data.audio_b64);
              const bytes    = new Uint8Array(byteStr.length);
              for (let i = 0; i < byteStr.length; i++) bytes[i] = byteStr.charCodeAt(i);
              const url = URL.createObjectURL(new Blob([bytes], { type: "audio/mp3" }));
              new Audio(url).play().catch(() => {});
            } catch (err) {
              console.error("[VoiceMode] Audio play failed:", err);
            }
          }
          break;
        }

        case "VOICE_ERROR":
          setIsRecording(false);
          setIsUploading(false);
          setStatusMsg(`❌ Error: ${data.message || "Unknown error"}`);
          break;

        case "MIC_DENIED":
          setIsRecording(false);
          setStatusMsg("❌ Microphone permission denied");
          break;
      }
    };

    window.addEventListener("redai_native_event", handler);
    return () => window.removeEventListener("redai_native_event", handler);
  }, [subscription]);

  // ── Start recording ─────────────────────────────────────
  const startRecording = async () => {
    setCanSend(false);
    setStatusMsg("Requesting microphone...");

    if (IS_MOBILE) {
      // Trigger native recording via bridge
      try {
        await navigator.mediaDevices.getUserMedia({ audio: true });
        // RECORDING_STARTED event will update state
      } catch {
        setStatusMsg("❌ Microphone denied. Check app permissions.");
      }
      return;
    }

    // Web browser path
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime   = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      mimeRef.current = mime;

      const rec = new MediaRecorder(stream, { mimeType: mime });
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data?.size) chunksRef.current.push(e.data); };
      rec.onstop = () => setCanSend(chunksRef.current.length > 0);
      rec.start();
      mediaRecorderRef.current = rec;
      setIsRecording(true);
      setStatusMsg("🔴 Recording... Tap stop when done");
    } catch {
      setStatusMsg("❌ Microphone access denied or unavailable.");
    }
  };

  // ── Stop recording ──────────────────────────────────────
  const stopRecording = () => {
    if (IS_MOBILE) {
      // Signal native to stop AND send (all-in-one)
      setIsRecording(false);
      setStatusMsg("⏳ Stopping recording...");
      (window as any).ReactNativeWebView?.postMessage(JSON.stringify({
        type:     "STOP_AND_SEND",
        provider,
        voice,
        locale,
      }));
      return;
    }

    // Web path
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    rec.stop();
    rec.stream.getTracks().forEach((t) => t.stop());
    setIsRecording(false);
    setStatusMsg("✅ Recording ready — tap Send");
  };

  // ── Send recording (web only) ───────────────────────────
  const sendRecording = async () => {
    if (!socketRef.current || !chunksRef.current.length) return;
    setStatusMsg("⏳ Processing...");
    const blob  = new Blob(chunksRef.current, { type: mimeRef.current });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    socketRef.current.emit("voice_cfg", { provider, voice, locale });
    socketRef.current.emit("voice_blob", { mime: mimeRef.current, data: Array.from(bytes) });
    chunksRef.current = [];
    setCanSend(false);
  };

  // ── Subscription init ───────────────────────────────────
  const startSubscription = async () => {
    try {
      const r = await fetch(`${BACKEND_URL}/api/subscription/init`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (r.ok) {
        const j = await r.json();
        window.location.href = j.authorization_url;
      } else {
        alert("Failed to start subscription. Try again.");
      }
    } catch {
      alert("Network error. Check your connection.");
    }
  };

  // ── Loading ─────────────────────────────────────────────
  if (subscription === "loading") {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8 flex items-center justify-center">
        <Loader2 className="w-10 h-10 animate-spin text-cyan-400" />
      </div>
    );
  }

  // ── Paywall ─────────────────────────────────────────────
  if (subscription !== "active") {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8">
        <div className="ra-panel ra-glow-cyan rounded-2xl p-8 text-center">
          <Crown className="w-16 h-16 mx-auto mb-6 text-yellow-500" />
          <h2 className="text-3xl font-bold text-white mb-4">Voice Mode is Premium</h2>
          <p className="text-zinc-300 text-lg mb-8 max-w-md mx-auto">
            Talk to RedAI naturally — real-time speech-to-text, intelligent replies,
            and text-to-speech voice output.
          </p>
          <button
            onClick={startSubscription}
            className="ra-btn-big bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-600 hover:to-cyan-600 text-white font-bold py-4 px-10 rounded-xl text-xl shadow-lg"
          >
            Upgrade to Premium
          </button>
          <p className="text-xs text-zinc-500 mt-6">
            Secure payment via Paystack • Instant access after payment
          </p>
        </div>
      </div>
    );
  }

  // ── Full Voice Mode ─────────────────────────────────────
  return (
    <div className="max-w-3xl mx-auto px-4 py-4">
      {/* Transcript */}
      <div className="ra-panel ra-glow-cyan rounded-2xl p-4 h-[46vh] overflow-y-auto mb-4">
        {conversation.length === 0 && (
          <p className="text-zinc-500 text-sm text-center mt-8">
            Your conversation will appear here...
          </p>
        )}
        {conversation.map((m, i) => (
          <div key={i} className={`mb-4 ${m.who === "You" ? "text-cyan-300" : "text-zinc-200"}`}>
            <span className="font-semibold">{m.who}:</span> {m.text}
          </div>
        ))}
        {!!currentReply && (
          <div className="text-zinc-200">
            <span className="font-semibold">RedAI:</span> {currentReply}
            <span className="animate-pulse"> ▋</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Voice Config */}
      <div className="grid gap-3 text-sm mb-4">
        <label className="flex items-center gap-3">
          <span className="w-24 text-zinc-400">Provider</span>
          <select
            className="flex-1 bg-black/40 border border-white/10 rounded px-3 py-2 text-white"
            value={provider}
            onChange={(e) => setProvider(e.target.value as any)}
          >
            <option value="gtts">gTTS (fast & free)</option>
            <option value="coqui">Coqui (if enabled)</option>
            <option value="azure">Azure TTS (if enabled)</option>
          </select>
        </label>
        <label className="flex items-center gap-3">
          <span className="w-24 text-zinc-400">Voice</span>
          <input
            className="flex-1 bg-black/40 border border-white/10 rounded px-3 py-2 text-white"
            value={voice}
            onChange={(e) => setVoice(e.target.value)}
            placeholder="e.g. en-uk, Joanna"
          />
        </label>
        <label className="flex items-center gap-3">
          <span className="w-24 text-zinc-400">Locale</span>
          <input
            className="flex-1 bg-black/40 border border-white/10 rounded px-3 py-2 text-white"
            value={locale}
            onChange={(e) => setLocale(e.target.value)}
            placeholder="en-US"
          />
        </label>
        <p className="text-xs text-zinc-400">
          {IS_MOBILE
            ? "🟢 Native microphone active — tap mic, speak, tap stop to send automatically"
            : "Tip: On mobile browser, unmute the tab and tap the screen if no sound."}
        </p>
      </div>

      {/* Controls */}
      <div className="ra-panel ra-glow-cyan p-4 rounded-2xl flex flex-col items-center gap-4">
        <div className="flex items-center gap-4">
          {/* Mic button */}
          <button
            onClick={isRecording ? stopRecording : startRecording}
            disabled={isUploading}
            className={`ra-btn-big w-20 h-20 rounded-full flex items-center justify-center ${
              isUploading
                ? "bg-zinc-700 cursor-not-allowed"
                : isRecording
                ? "bg-red-600 hover:bg-red-700 animate-pulse"
                : "bg-emerald-600 hover:bg-emerald-700"
            }`}
          >
            {isUploading ? (
              <Loader2 className="w-8 h-8 animate-spin" />
            ) : isRecording ? (
              <MicOff className="w-10 h-10" />
            ) : (
              <Mic className="w-10 h-10" />
            )}
          </button>

          {/* Send button — web only, mobile auto-sends on stop */}
          {!IS_MOBILE && (
            <button
              onClick={sendRecording}
              disabled={!canSend || isUploading}
              className="ra-btn-big px-8 py-4 rounded-xl disabled:opacity-50"
            >
              <Send className="w-6 h-6 inline mr-2" />
              Send Recording
            </button>
          )}
        </div>

        <p className="text-sm text-zinc-400 text-center">{statusMsg}</p>
      </div>
    </div>
  );
}
