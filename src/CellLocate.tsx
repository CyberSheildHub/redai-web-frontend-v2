// src/CellLocate.tsx - Premium with Paywall
import { useState, useEffect } from "react";
import { Crown, MapPin, Shield, Zap, Clock, Phone, Mail, CheckCircle, Lock } from "lucide-react";

const BACKEND_URL = "https://web.redai.cybersheildhub.org";

export default function CellLocate() {
  const [phone, setPhone] = useState("");
  const [accept, setAccept] = useState(false);
  const [ttl, setTtl] = useState(60);
  const [loading, setLoading] = useState(false);
  const [logs, setLogs] = useState("");
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [isPremium, setIsPremium] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(true);

  // Check premium status
  useEffect(() => {
    const checkPremium = async () => {
      const token = localStorage.getItem("redai_jwt");
      if (!token) {
        setCheckingStatus(false);
        return;
      }

      try {
        const r = await fetch(`${BACKEND_URL}/api/subscription/status`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (r.ok) {
          const data = await r.json();
          setIsPremium(data.subscription?.status === "active");
        }
      } catch (e) {
        console.error("Failed to check premium status:", e);
      } finally {
        setCheckingStatus(false);
      }
    };

    checkPremium();
  }, []);

  const startSession = async () => {
    setError("");

    if (!accept) {
      setError("You must accept the terms & conditions");
      return;
    }

    if (!phone.trim()) {
      setError("Phone number is required");
      return;
    }

    setLoading(true);
    setLogs("🚀 Starting Cell Locate session...\n");

    try {
      const payload = {
        phone: phone.trim(),
        accept_terms: accept,
        ttl_minutes: ttl,
      };

      const token = localStorage.getItem("redai_jwt");
      const r = await fetch(`${BACKEND_URL}/api/cell_locate/start`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const text = await r.text();

      if (text.trim().startsWith("<")) {
        throw new Error("Backend returned HTML - check server configuration");
      }

      const j = JSON.parse(text);

      if (!r.ok) {
        throw new Error(j.error || `HTTP ${r.status}: ${r.statusText}`);
      }

      const secureShare = j.share_url.replace(/^http:/, "https:");
      const secureViewer = j.viewer_url.replace(/^http:/, "https:");

      setShareUrl(secureShare);
      setViewerUrl(secureViewer);

      setLogs(
        `✅ Session started successfully!\n\n` +
        `📱 Phone: ${phone}\n` +
        `⏱️  Expires: ${new Date(j.expires_at).toLocaleString()}\n` +
        `📩 SMS Status: ${j.sms_status}\n\n` +
        `🔗 Share Link:\n${secureShare}\n\n` +
        `🗺️  Viewer Link:\n${secureViewer}\n\n` +
        `💡 Send the share link to the target phone number.\n` +
        `   They must open it and allow location access.`
      );
    } catch (e: any) {
      const errorMsg = e.message || "Unknown error occurred";
      setError(errorMsg);
      setLogs(`❌ Failed: ${errorMsg}`);
    } finally {
      setLoading(false);
    }
  };

  const copyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      alert("✅ Share link copied to clipboard!");
    } catch {
      prompt("Copy this link:", shareUrl);
    }
  };

  const openViewer = () => {
    if (!viewerUrl) return;
    window.open(viewerUrl, "_blank", "noopener,noreferrer");
  };

  const handleUpgrade = async () => {
    const token = localStorage.getItem("redai_jwt");
    if (!token) {
      alert("Please login first");
      return;
    }

    try {
      const r = await fetch(`${BACKEND_URL}/api/subscription/init`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (r.ok) {
        const j = await r.json();
        window.location.href = j.authorization_url;
      }
    } catch (e) {
      alert("Failed to initiate upgrade. Please try again.");
    }
  };

  const contactUs = () => {
    window.location.href = "mailto:info@cybersheildhub.org?subject=Cell%20Locate%20Premium%20Inquiry";
  };

  if (checkingStatus) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <div className="animate-spin w-8 h-8 border-4 border-cyan-500 border-t-transparent rounded-full mx-auto mb-4"></div>
          <p className="text-zinc-400">Checking premium status...</p>
        </div>
      </div>
    );
  }

  // Premium Paywall
  if (!isPremium) {
    return (
      <div className="max-w-4xl mx-auto p-4 space-y-6">
        {/* Hero Section */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-cyan-900/40 via-blue-900/40 to-purple-900/40 border border-cyan-500/30 p-8 md:p-12">
          <div className="absolute top-0 right-0 w-64 h-64 bg-cyan-500/10 rounded-full blur-3xl"></div>
          <div className="absolute bottom-0 left-0 w-48 h-48 bg-blue-500/10 rounded-full blur-3xl"></div>
          
          <div className="relative z-10">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 bg-gradient-to-br from-yellow-400 to-yellow-600 rounded-xl">
                <Crown className="w-8 h-8 text-white" />
              </div>
              <div>
                <h1 className="text-3xl md:text-4xl font-bold text-white">Cell Locate Premium</h1>
                <p className="text-cyan-300">Real-Time Device Tracking</p>
              </div>
            </div>

            <p className="text-lg text-zinc-300 max-w-2xl leading-relaxed mb-6">
              Unlock professional-grade location tracking capabilities. Send SMS-based tracking links 
              and monitor devices in real-time with consent-based precision.
            </p>

            <div className="flex flex-wrap gap-3">
              <button
                onClick={handleUpgrade}
                className="px-6 py-3 bg-gradient-to-r from-yellow-500 to-yellow-600 hover:from-yellow-600 hover:to-yellow-700 text-white font-bold rounded-xl shadow-lg shadow-yellow-500/25 transition-all flex items-center gap-2"
              >
                <Crown className="w-5 h-5" />
                Upgrade to Premium
              </button>
              <button
                onClick={contactUs}
                className="px-6 py-3 bg-white/10 hover:bg-white/20 text-white font-semibold rounded-xl border border-white/20 transition-all flex items-center gap-2"
              >
                <Mail className="w-5 h-5" />
                Contact Us
              </button>
            </div>
          </div>
        </div>

        {/* Features Grid */}
        <div className="grid md:grid-cols-2 gap-4">
          <div className="bg-gradient-to-br from-zinc-900 to-zinc-950 border border-zinc-800 rounded-2xl p-6">
            <div className="flex items-start gap-4">
              <div className="p-3 bg-cyan-500/10 rounded-xl">
                <MapPin className="w-6 h-6 text-cyan-400" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-white mb-2">Real-Time GPS Tracking</h3>
                <p className="text-zinc-400 text-sm leading-relaxed">
                  Live location updates with pinpoint accuracy. Track movement in real-time with interactive maps.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-gradient-to-br from-zinc-900 to-zinc-950 border border-zinc-800 rounded-2xl p-6">
            <div className="flex items-start gap-4">
              <div className="p-3 bg-green-500/10 rounded-xl">
                <Phone className="w-6 h-6 text-green-400" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-white mb-2">Automated SMS Links</h3>
                <p className="text-zinc-400 text-sm leading-relaxed">
                  Send tracking links via SMS automatically. Target receives one-click consent link.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-gradient-to-br from-zinc-900 to-zinc-950 border border-zinc-800 rounded-2xl p-6">
            <div className="flex items-start gap-4">
              <div className="p-3 bg-purple-500/10 rounded-xl">
                <Shield className="w-6 h-6 text-purple-400" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-white mb-2">Consent-Based & Legal</h3>
                <p className="text-zinc-400 text-sm leading-relaxed">
                  Full compliance with privacy laws. Target must explicitly consent to location sharing.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-gradient-to-br from-zinc-900 to-zinc-950 border border-zinc-800 rounded-2xl p-6">
            <div className="flex items-start gap-4">
              <div className="p-3 bg-orange-500/10 rounded-xl">
                <Clock className="w-6 h-6 text-orange-400" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-white mb-2">Configurable Sessions</h3>
                <p className="text-zinc-400 text-sm leading-relaxed">
                  Set tracking duration from 5 minutes to 24 hours. Sessions auto-expire for security.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-gradient-to-br from-zinc-900 to-zinc-950 border border-zinc-800 rounded-2xl p-6">
            <div className="flex items-start gap-4">
              <div className="p-3 bg-blue-500/10 rounded-xl">
                <Zap className="w-6 h-6 text-blue-400" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-white mb-2">Live Movement Path</h3>
                <p className="text-zinc-400 text-sm leading-relaxed">
                  See complete movement history with path visualization on interactive maps.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-gradient-to-br from-zinc-900 to-zinc-950 border border-zinc-800 rounded-2xl p-6">
            <div className="flex items-start gap-4">
              <div className="p-3 bg-red-500/10 rounded-xl">
                <CheckCircle className="w-6 h-6 text-red-400" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-white mb-2">Address Resolution</h3>
                <p className="text-zinc-400 text-sm leading-relaxed">
                  Automatic reverse geocoding shows human-readable addresses for each location ping.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Use Cases */}
        <div className="bg-gradient-to-br from-zinc-900 to-zinc-950 border border-zinc-800 rounded-2xl p-6">
          <h3 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
            <Shield className="w-6 h-6 text-cyan-400" />
            Professional Use Cases
          </h3>
          <div className="grid md:grid-cols-3 gap-4">
            <div className="bg-black/30 rounded-xl p-4 border border-zinc-800">
              <h4 className="font-semibold text-white mb-2">Security Operations</h4>
              <p className="text-sm text-zinc-400">Track assets, personnel, or investigate incidents with consent.</p>
            </div>
            <div className="bg-black/30 rounded-xl p-4 border border-zinc-800">
              <h4 className="font-semibold text-white mb-2">Family Safety</h4>
              <p className="text-sm text-zinc-400">Monitor loved ones' locations during emergencies or travel.</p>
            </div>
            <div className="bg-black/30 rounded-xl p-4 border border-zinc-800">
              <h4 className="font-semibold text-white mb-2">Fleet Management</h4>
              <p className="text-sm text-zinc-400">Track vehicles and delivery personnel in real-time.</p>
            </div>
          </div>
        </div>

        {/* Contact CTA */}
        <div className="bg-gradient-to-r from-cyan-900/20 to-blue-900/20 border border-cyan-500/30 rounded-2xl p-6 text-center">
          <h3 className="text-xl font-bold text-white mb-2">Need Enterprise Solutions?</h3>
          <p className="text-zinc-300 mb-4">
            Contact us for custom tracking solutions, API access, and bulk pricing.
          </p>
          <button
            onClick={contactUs}
            className="px-6 py-3 bg-cyan-600 hover:bg-cyan-700 text-white font-semibold rounded-xl transition-all inline-flex items-center gap-2"
          >
            <Mail className="w-5 h-5" />
            info@cybersheildhub.org
          </button>
        </div>

        {/* Locked Feature Preview */}
        <div className="relative rounded-2xl overflow-hidden border border-zinc-800">
          <div className="absolute inset-0 bg-gradient-to-br from-zinc-900/95 to-black/95 backdrop-blur-sm z-10 flex items-center justify-center">
            <div className="text-center">
              <Lock className="w-12 h-12 text-zinc-600 mx-auto mb-3" />
              <p className="text-zinc-500 font-semibold">Premium Feature Locked</p>
            </div>
          </div>
          <div className="opacity-30 p-6 space-y-4">
            <input className="w-full bg-black/40 border border-white/10 rounded-lg px-4 py-3" placeholder="+2348012345678" disabled />
            <button className="w-full py-3 bg-cyan-600 text-white font-semibold rounded-lg" disabled>
              Start Tracking Session
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Premium User Interface
  return (
    <div className="ra-panel ra-glow-cyan p-4 space-y-4 max-w-2xl mx-auto">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-xl font-semibold text-cyan-300 flex items-center gap-2">
          <Crown className="w-6 h-6 text-yellow-500" />
          📍 Cell Locate Premium
        </h2>
        <span className="px-3 py-1 bg-yellow-500/20 text-yellow-400 text-xs font-bold rounded-full border border-yellow-500/30">
          PREMIUM
        </span>
      </div>

      {error && (
        <div className="bg-red-900/30 border border-red-500/50 text-red-200 p-3 rounded-lg text-sm">
          ❌ {error}
        </div>
      )}

      <label className="block text-sm text-zinc-300">
        <span className="font-semibold">Phone Number (E.164 format)</span>
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="mt-1 w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-white"
          placeholder="+2348012345678"
          disabled={loading}
        />
        <span className="text-xs text-zinc-500 mt-1 block">
          Must include country code (e.g., +234 for Nigeria)
        </span>
      </label>

      <label className="block text-sm text-zinc-300">
        <span className="font-semibold">Session Duration (minutes)</span>
        <input
          type="number"
          value={ttl}
          onChange={(e) => setTtl(parseInt(e.target.value) || 60)}
          className="mt-1 w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-white"
          min="5"
          max="1440"
          disabled={loading}
        />
      </label>

      <label className="flex items-start gap-2 text-sm text-zinc-300">
        <input
          type="checkbox"
          checked={accept}
          onChange={(e) => setAccept(e.target.checked)}
          className="mt-1"
          disabled={loading}
        />
        <span>
          I confirm this is for <b>lawful, consent-based tracking only</b> and I have proper authorization.
        </span>
      </label>

      <div className="flex gap-2">
        <button
          onClick={startSession}
          disabled={loading || !accept || !phone.trim()}
          className="ra-btn px-4 py-2 flex-1 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? "⏳ Starting..." : "🚀 Start Session"}
        </button>

        {shareUrl && (
          <>
            <button onClick={copyLink} className="ra-btn px-4 py-2">
              📋 Copy
            </button>
            <button onClick={openViewer} className="ra-btn px-4 py-2">
              🗺️ Map
            </button>
          </>
        )}
      </div>

      {logs && (
        <pre className="text-xs text-zinc-300 whitespace-pre-wrap bg-black/40 border border-white/10 rounded-lg p-3 max-h-64 overflow-y-auto font-mono">
          {logs}
        </pre>
      )}

      <div className="text-xs text-zinc-500 bg-zinc-900/50 border border-white/10 rounded-lg p-3">
        <div className="font-semibold mb-2">⚠️ Requirements:</div>
        <ul className="list-disc list-inside space-y-1">
          <li>Backend must have Twilio credentials configured</li>
          <li>Target must open link in browser (not in-app browser)</li>
          <li>Target must grant location permission</li>
          <li>Link must be opened over HTTPS</li>
          <li>Session expires after configured duration</li>
        </ul>
      </div>

      <div className="bg-cyan-900/20 border border-cyan-500/30 rounded-lg p-3 text-center">
        <p className="text-sm text-cyan-300 mb-2">Need help or custom solutions?</p>
        <button
          onClick={contactUs}
          className="text-cyan-400 hover:text-cyan-300 font-semibold text-sm flex items-center gap-2 mx-auto"
        >
          <Mail className="w-4 h-4" />
          info@cybersheildhub.org
        </button>
      </div>
    </div>
  );
}
