// src/FeedbackModal.tsx — periodic "how's RedAI working for you?" check-in
import { useState, useEffect } from "react";
import { X, Loader2, Check } from "lucide-react";

const BACKEND_URL = "https://web.redai.cybersheildhub.org";

// Target length for written feedback. The emoji alone is enough to submit —
// this only drives the encouragement line under the textarea.
const TARGET_WORDS = 50;

const RATINGS = [
  { value: 1, emoji: "😞", label: "Rough" },
  { value: 2, emoji: "😕", label: "Meh" },
  { value: 3, emoji: "🙂", label: "Fine" },
  { value: 4, emoji: "😄", label: "Great" },
  { value: 5, emoji: "🤩", label: "Love it" },
];

// What we ask depends on how they rated — a 2-star and a 5-star need
// completely different questions to get a useful answer.
const PROMPTS: Record<number, string> = {
  1: "What went wrong? The more specific, the faster we can fix it.",
  2: "What got in your way? Tell us the part that frustrated you.",
  3: "What would move this from fine to genuinely useful?",
  4: "What's working well — and what's still missing?",
  5: "What do you use it for most? It helps us know what to protect.",
};

interface Props {
  token: string;
  onClose: () => void;
}

export default function FeedbackModal({ token, onClose }: Props) {
  const [rating, setRating] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");

  const words = message.trim() ? message.trim().split(/\s+/).length : 0;

  // Escape closes it — same as "Later". Never trap the user.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && state !== "sending") later();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state]);

  const later = async (forever = false) => {
    try {
      await fetch(`${BACKEND_URL}/api/feedback/snooze`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ forever }),
      });
    } catch {
      // Snoozing is best-effort — closing still works offline.
    }
    onClose();
  };

  const submit = async () => {
    if (rating === null || state === "sending") return;
    setState("sending");
    setError("");
    try {
      const r = await fetch(`${BACKEND_URL}/api/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          rating,
          emoji: RATINGS.find((x) => x.value === rating)?.emoji || "",
          message: message.trim(),
          platform: (window as any).isRedAIMobile ? "mobile" : "web",
        }),
      });
      if (!r.ok) throw new Error(`Failed (${r.status})`);
      setState("done");
      setTimeout(onClose, 1600);
    } catch (e: any) {
      setState("idle");
      setError(e.message || "Couldn't send that. Try again in a moment.");
    }
  };

  if (state === "done") {
    return (
      <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm">
        <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-emerald-500/40 p-8 text-center">
          <Check className="w-10 h-10 text-emerald-400 mx-auto mb-4" />
          <h3 className="text-lg font-bold text-white mb-1.5">Thank you</h3>
          <p className="text-sm text-slate-400">
            James reads these personally. It shapes what gets built next.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm"
      onClick={() => state !== "sending" && later()}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl p-6 sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between mb-1">
          <h3 className="text-lg font-bold text-white pr-4">
            How's RedAI working for you?
          </h3>
          <button
            onClick={() => later()}
            disabled={state === "sending"}
            className="text-slate-500 hover:text-white transition shrink-0 -mt-1 -mr-1 p-1"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-sm text-slate-400 mb-6">
          Takes ten seconds. One tap is enough.
        </p>

        {/* Rating */}
        <div className="flex justify-between gap-1.5 mb-6">
          {RATINGS.map((r) => {
            const active = rating === r.value;
            return (
              <button
                key={r.value}
                onClick={() => setRating(r.value)}
                className={`flex-1 flex flex-col items-center gap-1.5 py-3 rounded-xl border transition-all ${
                  active
                    ? "border-emerald-500 bg-emerald-500/10 scale-105"
                    : "border-slate-700 hover:border-slate-500 hover:bg-slate-800/60"
                }`}
                aria-label={r.label}
                aria-pressed={active}
              >
                <span className={`text-2xl transition-transform ${active ? "scale-110" : ""}`}>
                  {r.emoji}
                </span>
                <span
                  className={`text-[10px] font-medium ${
                    active ? "text-emerald-400" : "text-slate-500"
                  }`}
                >
                  {r.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Written feedback — only appears once they've rated, so the first
            interaction is a single tap rather than a wall of text. */}
        {rating !== null && (
          <div className="mb-5">
            <label className="block text-sm text-slate-300 mb-2">
              {PROMPTS[rating]}
            </label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={4}
              autoFocus
              placeholder="Optional — but the written ones are the useful ones."
              className="w-full px-3.5 py-3 bg-slate-800 border border-slate-700 rounded-xl text-white text-sm
                placeholder-slate-600 focus:outline-none focus:border-emerald-500 resize-none leading-relaxed"
            />
            <div className="flex items-center justify-between mt-2 text-[11px]">
              <span className="text-slate-500">
                {words === 0
                  ? "Skip it if you're busy — the rating alone helps."
                  : words < TARGET_WORDS
                  ? `${words} words · a couple more sentences makes this much more useful`
                  : `${words} words · this is exactly what we need`}
              </span>
            </div>
          </div>
        )}

        {error && <p className="text-red-400 text-xs mb-4">{error}</p>}

        <div className="flex gap-3">
          <button
            onClick={submit}
            disabled={rating === null || state === "sending"}
            className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm
              disabled:opacity-40 disabled:cursor-not-allowed transition flex items-center justify-center gap-2"
          >
            {state === "sending" ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Sending
              </>
            ) : (
              "Send feedback"
            )}
          </button>
          <button
            onClick={() => later()}
            disabled={state === "sending"}
            className="px-5 py-3 rounded-xl border border-slate-700 text-slate-400 hover:text-white
              hover:border-slate-500 text-sm font-medium transition"
          >
            Later
          </button>
        </div>

        <button
          onClick={() => later(true)}
          disabled={state === "sending"}
          className="w-full mt-3 text-[11px] text-slate-600 hover:text-slate-400 transition"
        >
          Don't ask me again
        </button>
      </div>
    </div>
  );
}
