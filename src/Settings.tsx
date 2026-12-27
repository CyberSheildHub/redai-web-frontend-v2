// src/Settings.tsx
import { useState, useEffect } from "react";

const BACKEND_URL = "https://web.redai.cybersheildhub.org";

declare global {
  interface Window {
    isRedAIMobile?: boolean;
    redaiSignOut?: () => void;
  }
}

interface SettingsProps {
  open: boolean;
  onClose: () => void;
}

export default function Settings({ open, onClose }: SettingsProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [confirmOut, setConfirmOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const token = localStorage.getItem("redai_jwt");
  const email = localStorage.getItem("redai_email") || "";

  // Load saved preferences each time the modal opens, so the fields show
  // what's actually stored instead of starting blank.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setConfirmOut(false);
    setMessage("");
    (async () => {
      try {
        const r = await fetch(`${BACKEND_URL}/api/preferences/get`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!r.ok) return;
        const j = await r.json();
        if (!alive) return;
        setName(j?.preferences?.name || "");
        setDescription(j?.preferences?.description || "");
      } catch {
        // Non-fatal — the user can still type fresh values.
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, token]);

  const savePreferences = async () => {
    if (!name.trim() || !description.trim()) {
      setMessage("Please fill both fields");
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      const r = await fetch(`${BACKEND_URL}/api/preferences/update`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
        }),
      });

      if (r.ok) {
        setMessage("✅ Preferences saved! RedAI will now address you personally.");
        setTimeout(() => onClose(), 1500);
      } else {
        setMessage("❌ Failed to save. Try again.");
      }
    } catch (err) {
      setMessage("🌐 Network error. Check your connection.");
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);

    // In the mobile app the native shell owns the session: it revokes the
    // token, clears storage, signs out of Google and returns to the welcome
    // screen. Hand off and stop here.
    if (window.isRedAIMobile && window.redaiSignOut) {
      window.redaiSignOut();
      return;
    }

    // Browser path — revoke server-side, then clear locally.
    try {
      if (token) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 5000);
        await fetch(`${BACKEND_URL}/api/auth/logout`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          signal: ctrl.signal,
        });
        clearTimeout(timer);
      }
    } catch {
      // Revoking is best-effort — clear the local session either way.
    }

    localStorage.removeItem("redai_jwt");
    localStorage.removeItem("redai_email");
    window.location.href = "/";
  };

  if (!open) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="bg-slate-900 rounded-2xl border border-cyan-500/30 shadow-2xl shadow-cyan-500/20 max-w-md w-full p-8 max-h-[90vh] overflow-y-auto">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-bold text-cyan-300">⚙️ RedAI Settings</h2>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white text-2xl"
            >
              ×
            </button>
          </div>

          <div className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Your Name
              </label>
              <input
                type="text"
                placeholder="e.g. James, Alex, Cipher..."
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-4 py-3 bg-slate-800 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                How should RedAI address you?
              </label>
              <textarea
                placeholder="e.g. a cybersecurity expert, a beginner developer, a red team operator, a curious hacker..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
                className="w-full px-4 py-3 bg-slate-800 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 resize-none"
              />
            </div>

            {message && (
              <p
                className={`text-center text-sm ${
                  message.includes("✅") ? "text-emerald-400" : "text-red-400"
                }`}
              >
                {message}
              </p>
            )}

            <div className="flex gap-3 pt-2">
              <button
                onClick={savePreferences}
                disabled={saving}
                className="flex-1 py-3 bg-gradient-to-r from-cyan-500 to-emerald-600 hover:from-cyan-600 hover:to-emerald-700 rounded-lg font-bold text-white disabled:opacity-70"
              >
                {saving ? "Saving..." : "Save Preferences"}
              </button>
              <button
                onClick={onClose}
                className="flex-1 py-3 bg-slate-700 hover:bg-slate-600 rounded-lg font-bold text-white"
              >
                Cancel
              </button>
            </div>
          </div>

          {/* ── Account ─────────────────────────────────────────── */}
          <div className="mt-8 pt-6 border-t border-slate-700/70">
            <h3 className="text-sm font-semibold text-slate-300 mb-1">Account</h3>
            {email && (
              <p className="text-xs text-slate-500 mb-4 truncate">
                Signed in as {email}
              </p>
            )}

            {!confirmOut ? (
              <button
                data-redai-signout
                onClick={() => setConfirmOut(true)}
                className="w-full py-3 rounded-lg font-semibold text-red-300 bg-red-500/10 border border-red-500/30 hover:bg-red-500/20 transition-colors"
              >
                Sign out
              </button>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-slate-400">
                  You'll need to sign in with Google again to get back to your
                  chats and scans.
                </p>
                <div className="flex gap-3">
                  <button
                    onClick={handleSignOut}
                    disabled={signingOut}
                    className="flex-1 py-3 rounded-lg font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-70"
                  >
                    {signingOut ? "Signing out..." : "Yes, sign out"}
                  </button>
                  <button
                    onClick={() => setConfirmOut(false)}
                    disabled={signingOut}
                    className="flex-1 py-3 rounded-lg font-bold text-white bg-slate-700 hover:bg-slate-600 disabled:opacity-70"
                  >
                    Stay signed in
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
