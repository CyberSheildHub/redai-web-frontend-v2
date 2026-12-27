// src/Landing.tsx - Personalized greetings + motivational lines
import { useState, useEffect } from "react";
import AIChat from "./AIChat";

const BACKEND_URL = "https://web.redai.cybersheildhub.org";

export default function Landing() {
  const [entered, setEntered] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [hasPreferences, setHasPreferences] = useState(false);
  const [greeting, setGreeting] = useState("");
  const [motivational, setMotivational] = useState("");

  const token = localStorage.getItem("redai_jwt");

  const getTimeGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    if (hour < 21) return "Good evening";
    return "Good night";
  };

  const getMotivationalLine = (role: string) => {
    const r = role.toLowerCase();
    if (r.includes("red team") || r.includes("pentest") || r.includes("offensive") || r.includes("exploit"))
      return "🔴 Ready to break things (ethically)?";
    if (r.includes("soc") || r.includes("blue team") || r.includes("dfir") || r.includes("incident") || r.includes("defense"))
      return "🛡️ Your threat dashboard is ready.";
    if (r.includes("research") || r.includes("analyst") || r.includes("intelligence"))
      return "🔬 Let's dig into the intelligence.";
    if (r.includes("developer") || r.includes("engineer") || r.includes("builder") || r.includes("devops"))
      return "⚙️ Time to build something secure.";
    if (r.includes("student") || r.includes("learn") || r.includes("beginner") || r.includes("junior"))
      return "📚 Ready to level up your skills?";
    if (r.includes("hacker") || r.includes("ctf"))
      return "💻 The terminal awaits.";
    if (r.includes("manager") || r.includes("ciso") || r.includes("lead"))
      return "📊 Let's assess the risk landscape.";
    if (r.includes("malware") || r.includes("reverse") || r.includes("forensic"))
      return "🧬 Time to dissect something interesting.";
    return "🧠 What are we securing today?";
  };

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }

    (async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/api/preferences/get`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (res.ok) {
          const data = await res.json();
          const prefs = data.preferences || {};

          if (prefs.name && prefs.description) {
            setName(prefs.name);
            setDescription(prefs.description);
            setHasPreferences(true);
            setGreeting(`${getTimeGreeting()}, ${prefs.name.split(" ")[0]}! 👋`);
            setMotivational(getMotivationalLine(prefs.description));
          } else {
            // Fall back to Google name from email
            const fallbackName = localStorage.getItem("redai_email")?.split("@")[0] || "";
            const displayName = fallbackName
              ? fallbackName.charAt(0).toUpperCase() + fallbackName.slice(1)
              : "";
            setGreeting(displayName
              ? `${getTimeGreeting()}, ${displayName}! 👋`
              : `${getTimeGreeting()}! 👋`
            );
            setMotivational("🧠 What are we securing today?");
          }
        }
      } catch (err) {
        console.error("Failed to load preferences:", err);
        setGreeting(`${getTimeGreeting()}! 👋`);
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  const savePreferences = async () => {
    if (!name.trim() || !description.trim()) {
      setMessage("⚠️ Please fill in both your name and description.");
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      const res = await fetch(`${BACKEND_URL}/api/preferences/update`, {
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

      if (res.ok) {
        setMessage("✅ Preferences saved!");
        setHasPreferences(true);
        setGreeting(`${getTimeGreeting()}, ${name.trim().split(" ")[0]}! 👋`);
        setMotivational(getMotivationalLine(description.trim()));
        setTimeout(() => {
          setShowSettings(false);
          setMessage("");
        }, 1500);
      } else {
        setMessage("❌ Failed to save. Please try again.");
      }
    } catch {
      setMessage("🌐 Network error. Check your connection.");
    } finally {
      setSaving(false);
    }
  };

  if (entered) return <AIChat onLogout={() => setEntered(false)} />;

  if (loading) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-cyan-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-slate-400 text-sm">Loading RedAI...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black relative overflow-hidden">
      {/* Header */}
      {/* Header */}
      <header className="border-b border-cyan-600/40 bg-slate-900/80 backdrop-blur sticky top-0 z-50">
        <div className="relative flex items-center px-4 h-14 max-w-7xl mx-auto">
          {/* Left */}
          <button
            onClick={() => setEntered(true)}
            className="flex items-center gap-2 text-white hover:text-cyan-400 transition z-10"
          >
            <span className="text-lg">☰</span>
            <span className="font-medium text-sm">Menu</span>
          </button>

          {/* Right */}
          <div className="flex items-center gap-2 ml-auto z-10">
            <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
            <span className="text-xs text-slate-400">Connected</span>
            <button
              onClick={() => setShowSettings(true)}
              className="text-slate-300 hover:text-white transition p-1.5 rounded-lg hover:bg-slate-700/50 ml-1"
              aria-label="Settings"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      {/* Background glow */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="w-72 h-72 md:w-96 md:h-96 bg-red-600/20 rounded-full blur-3xl animate-pulse" />
        <div className="absolute w-56 h-56 md:w-80 md:h-80 bg-cyan-600/10 rounded-full blur-3xl" />
      </div>

      {/* Main content */}
      <div className="relative z-10 flex items-center justify-center min-h-[calc(100vh-60px)] px-4">
        <div className="text-center w-full max-w-2xl space-y-6">

          {/* Hero card */}
          <div className="border border-cyan-600/40 rounded-2xl p-8 bg-slate-900/40 backdrop-blur">
            <img
              src="/redai-logo.png"
              alt="RedAI Logo"
              className="w-24 h-24 md:w-32 md:h-32 mx-auto mb-5"
              style={{ filter: "drop-shadow(0 0 30px #ff0000)" }}
            />

            {/* Greeting */}
            {greeting && (
              <h2 className="text-2xl md:text-3xl font-bold text-white mb-1 animate-fade-in">
                {greeting}
              </h2>
            )}

            {/* Motivational line */}
            {motivational && (
              <p className="text-cyan-400 text-base md:text-lg font-medium mb-5 animate-fade-in">
                {motivational}
              </p>
            )}

            <h1
              className="text-4xl md:text-5xl font-extrabold tracking-tight mb-5"
              style={{
                background: "linear-gradient(90deg, #06b6d4, #67e8f9, #06b6d4)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
              }}
            >
              RedAI Web
            </h1>

            {hasPreferences ? (
              <div className="space-y-3">
                <p className="text-slate-400 text-sm">
                  Tailored for{" "}
                  <span className="text-cyan-400 font-semibold">{description}</span>
                </p>
                <button
                  onClick={() => setEntered(true)}
                  className="px-8 py-3 bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-600 hover:to-cyan-600 rounded-xl font-bold text-white shadow-lg transition transform hover:scale-105"
                >
                  Continue →
                </button>
                <div>
                  <button
                    onClick={() => setShowSettings(true)}
                    className="text-xs text-slate-500 hover:text-slate-300 transition mt-1"
                  >
                    ✏️ Update preferences
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-slate-400 text-sm">The Ultimate Cybersecurity Copilot</p>
                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                  <button
                    onClick={() => setEntered(true)}
                    className="px-6 py-2.5 bg-emerald-600/80 hover:bg-emerald-600 border border-emerald-500 rounded-lg font-medium text-white transition"
                  >
                    Enter RedAI →
                  </button>
                  <button
                    onClick={() => setShowSettings(true)}
                    className="px-6 py-2.5 bg-cyan-600/20 hover:bg-cyan-600/40 border border-cyan-500/50 rounded-lg font-medium text-cyan-300 transition"
                  >
                    ⚙️ Personalize
                  </button>
                </div>
              </div>
            )}

            <p className="text-slate-500 text-xs mt-6">
              Tap <span className="text-slate-400 font-mono">☰ Menu</span> to access all tools
            </p>
          </div>

          {/* Feature cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { icon: "🔴", title: "Red Team", desc: "Exploit dev, pentesting, OSINT" },
              { icon: "🛡️", title: "Blue Team", desc: "Threat hunting, DFIR, IR" },
              { icon: "🔬", title: "Research", desc: "Real-time CVEs, exploit DBs" },
            ].map((f) => (
              <div
                key={f.title}
                onClick={() => setEntered(true)}
                className="bg-slate-900/40 backdrop-blur border border-slate-700 hover:border-cyan-600/50 rounded-xl p-4 cursor-pointer transition hover:bg-slate-800/40"
              >
                <div className="text-3xl mb-2">{f.icon}</div>
                <h3 className="font-bold text-white mb-1 text-sm">{f.title}</h3>
                <p className="text-slate-400 text-xs">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Settings modal */}
      {showSettings && (
        <>
          <div
            className="fixed inset-0 bg-black/90 backdrop-blur-md z-40"
            onClick={() => !saving && setShowSettings(false)}
          />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="bg-gradient-to-br from-slate-900 to-black rounded-2xl border border-cyan-500/50 shadow-2xl shadow-cyan-500/20 max-w-md w-full p-6 animate-scale-in">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-bold text-cyan-300">⚙️ Customize RedAI</h2>
                <button
                  onClick={() => !saving && setShowSettings(false)}
                  className="text-slate-400 hover:text-white transition text-2xl leading-none"
                >×</button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-2">Your Name</label>
                  <input
                    type="text"
                    placeholder="e.g. James, Cipher, Alex..."
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-4 py-3 bg-slate-800/70 border border-slate-600 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400 transition text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-2">
                    Who are you in cybersecurity?
                  </label>
                  <textarea
                    placeholder="e.g. a red team operator, a SOC analyst, a penetration tester, a security researcher..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={3}
                    className="w-full px-4 py-3 bg-slate-800/70 border border-slate-600 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400 resize-none transition text-sm"
                  />
                  <p className="text-xs text-slate-500 mt-1.5">
                    💡 RedAI uses this to tailor every response to your expertise
                  </p>
                </div>

                {message && (
                  <p className={`text-center text-sm py-2 rounded-lg ${
                    message.includes("✅")
                      ? "bg-emerald-900/40 text-emerald-300 border border-emerald-700"
                      : "bg-red-900/40 text-red-300 border border-red-700"
                  }`}>
                    {message}
                  </p>
                )}

                <div className="flex gap-3 pt-1">
                  <button
                    onClick={savePreferences}
                    disabled={saving}
                    className="flex-1 py-3 bg-gradient-to-r from-cyan-500 to-emerald-600 hover:from-cyan-600 hover:to-emerald-700 rounded-lg font-bold text-white disabled:opacity-60 transition text-sm"
                  >
                    {saving ? (
                      <span className="flex items-center justify-center gap-2">
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        Saving...
                      </span>
                    ) : "Save Preferences"}
                  </button>
                  <button
                    onClick={() => !saving && setShowSettings(false)}
                    className="flex-1 py-3 bg-slate-700 hover:bg-slate-600 rounded-lg font-bold text-white transition text-sm"
                  >
                    {hasPreferences ? "Cancel" : "Skip"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      <style>{`
        @keyframes fade-in {
          from { opacity: 0; transform: translateY(-8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes scale-in {
          from { opacity: 0; transform: scale(0.96); }
          to { opacity: 1; transform: scale(1); }
        }
        .animate-fade-in { animation: fade-in 0.5s ease-out; }
        .animate-scale-in { animation: scale-in 0.25s ease-out; }
      `}</style>
    </div>
  );
}
