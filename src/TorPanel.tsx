// src/TorPanel.tsx
import { useEffect, useState } from "react";
import { Crown, Globe, Shield, Loader2, MapPin, Zap } from "lucide-react";

const BACKEND_URL = "https://web.redai.cybersheildhub.org";

type TorCheck = {
  ip?: string;
  is_tor?: boolean;
  ok?: boolean;
  country_code?: string;
  country_name?: string;
};

type TorCircuit = {
  path?: string[];
  circuit_id?: string;
};

type Country = {
  code: string;
  name: string;
};

export default function TorPanel() {
  const token = localStorage.getItem("redai_jwt") || "";

  const [subscription, setSubscription] = useState<"active" | "inactive" | "loading">("loading");
  const [active, setActive] = useState<boolean>(false);
  const [check, setCheck] = useState<TorCheck | null>(null);
  const [circuit, setCircuit] = useState<TorCircuit | null>(null);
  const [message, setMessage] = useState<string>("");
  const [countries, setCountries] = useState<Country[]>([]);
  const [selectedCountry, setSelectedCountry] = useState<string>("");
  const [showCountryPicker, setShowCountryPicker] = useState(false);

  // Load subscription status
  useEffect(() => {
    if (!token) {
      setSubscription("inactive");
      return;
    }
    (async () => {
      try {
        setSubscription("loading");
        const r = await fetch(`${BACKEND_URL}/api/subscription/status`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (r.ok) {
          const j = await r.json();
          setSubscription(j.subscription?.status === "active" ? "active" : "inactive");
        } else {
          setSubscription("inactive");
        }
      } catch (e) {
        console.error("Subscription check failed", e);
        setSubscription("inactive");
      }
    })();
  }, [token]);

  // Load countries list
  useEffect(() => {
    if (subscription === "active") {
      (async () => {
        try {
          const r = await fetch(`${BACKEND_URL}/api/tor/countries`);
          const j = await r.json();
          setCountries(j.countries || []);
        } catch (e) {
          console.error("Failed to load countries", e);
        }
      })();
    }
  }, [subscription]);

  async function getStatus() {
    if (subscription !== "active") return;
    try {
      const r = await fetch(`${BACKEND_URL}/api/tor/status`);
      const j = await r.json();
      setActive(!!j.active);
      setCheck(j.check || null);
      setCircuit(j.circuit || null);
    } catch {
      setMessage("⚠️ Could not fetch Tor status");
    }
  }

  async function callApi(url: string, label: string, body?: any) {
    if (subscription !== "active") {
      setMessage("⚠️ Premium required");
      return;
    }
    try {
      setMessage(`${label}…`);
      const r = await fetch(`${BACKEND_URL}${url}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const j = await r.json();
      if (j.error) {
        setMessage(`❌ ${j.error}`);
      } else {
        setMessage(`✅ ${label} successful`);
        if (j.check) setCheck(j.check);
        if (j.circuit) setCircuit(j.circuit);
        if (j.last_exit) {
          setMessage(`🛑 Tor stopped (last exit: ${j.last_country || j.last_exit})`);
        }
      }
      await getStatus();
    } catch (e) {
      setMessage(`❌ ${label} failed`);
    }
  }

  useEffect(() => {
    if (subscription === "active") {
      getStatus();
      const id = setInterval(getStatus, 8000);
      return () => clearInterval(id);
    }
  }, [subscription]);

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
        alert("Failed to start subscription");
      }
    } catch (e) {
      alert("Network error");
    }
  };

  const startWithCountry = () => {
    callApi("/api/tor/start", "Starting Tor", {
      exit_country: selectedCountry || undefined,
    });
    setShowCountryPicker(false);
  };

  const rotateWithCountry = () => {
    callApi("/api/tor/rotate", "Rotating Circuit", {
      exit_country: selectedCountry || undefined,
    });
    setShowCountryPicker(false);
  };

  // Loading
  if (subscription === "loading") {
    return (
      <div className="ra-panel ra-glow-cyan p-8 text-center">
        <Loader2 className="w-10 h-10 animate-spin text-cyan-400 mx-auto" />
      </div>
    );
  }

  // Paywall
  if (subscription !== "active") {
    return (
      <div className="ra-panel ra-glow-cyan p-8 text-center">
        <Shield className="w-16 h-16 mx-auto mb-6 text-cyan-400" />
        <h2 className="text-3xl font-bold text-white mb-4">Tor Anonymity is Premium</h2>
        <p className="text-zinc-300 text-lg mb-8 max-w-md mx-auto">
          Route your RedAI traffic through the Tor network for maximum privacy — hide your IP and bypass censorship.
        </p>
        <button
          onClick={startSubscription}
          className="ra-btn-big bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-600 hover:to-cyan-600 text-white font-bold py-4 px-10 rounded-xl text-xl shadow-lg"
        >
          <Crown className="w-6 h-6 inline mr-2" />
          Upgrade to Premium
        </button>
        <p className="text-xs text-zinc-500 mt-6">
          Instant access after secure Paystack payment
        </p>
      </div>
    );
  }

  // Full Tor Panel (only for paid users)
  return (
    <div className="ra-panel ra-glow-cyan p-6 space-y-6">
      <div className="flex items-center gap-4">
        <Globe className="w-10 h-10 text-cyan-400" />
        <div>
          <h2 className="text-2xl font-bold text-cyan-300">Tor Privacy Bridge</h2>
          <p className="text-sm text-zinc-400">Anonymize your connection</p>
        </div>
      </div>

      <div className="bg-black/30 rounded-xl p-4 space-y-3">
        <div className="flex items-center gap-3 text-lg">
          <span>Status:</span>
          <span className={active ? "text-green-400 font-bold" : "text-red-400 font-bold"}>
            {active ? "🧅 Active" : "Inactive"}
          </span>
        </div>

        {check?.ip && (
          <>
            <div className="text-sm">
              <span className="text-zinc-400">Current Exit IP:</span>{" "}
              <span className="text-cyan-300 font-mono">{check.ip}</span>
            </div>
            {check.country_name && (
              <div className="text-sm flex items-center gap-2">
                <MapPin className="w-4 h-4 text-zinc-400" />
                <span className="text-zinc-400">Location:</span>
                <span className="text-emerald-400 font-semibold">
                  {check.country_name} ({check.country_code})
                </span>
              </div>
            )}
          </>
        )}

        {typeof check?.is_tor === "boolean" && (
          <div className="text-sm">
            <span className="text-zinc-400">Tor Circuit:</span>{" "}
            <span className={check.is_tor ? "text-green-400" : "text-red-400"}>
              {check.is_tor ? "✓ Verified" : "✗ Not detected"}
            </span>
          </div>
        )}

        {circuit?.path && circuit.path.length > 0 && (
          <div className="text-xs bg-black/40 rounded-lg p-3 mt-2">
            <div className="text-zinc-400 mb-1">Circuit Path:</div>
            <div className="font-mono text-cyan-300">
              {circuit.path.map((node, i) => (
                <span key={i}>
                  {node.split("~")[0]}
                  {i < circuit.path!.length - 1 && " → "}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Country Picker */}
      {showCountryPicker && (
        <div className="bg-black/50 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-white flex items-center gap-2">
              <MapPin className="w-5 h-5" />
              Select Exit Country
            </h3>
            <button
              onClick={() => setShowCountryPicker(false)}
              className="text-zinc-400 hover:text-white"
            >
              ✕
            </button>
          </div>

          <select
            value={selectedCountry}
            onChange={(e) => setSelectedCountry(e.target.value)}
            className="w-full bg-black/60 border border-cyan-500/30 rounded-lg p-3 text-white focus:outline-none focus:border-cyan-400"
          >
            <option value="">🌍 Random (Any Country)</option>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={active ? rotateWithCountry : startWithCountry}
              className="ra-btn py-2 bg-emerald-600/30 hover:bg-emerald-600/50"
            >
              <Zap className="w-4 h-4 inline mr-1" />
              {active ? "Rotate Now" : "Start Now"}
            </button>
            <button
              onClick={() => {
                setSelectedCountry("");
                setShowCountryPicker(false);
              }}
              className="ra-btn py-2 bg-zinc-700/30 hover:bg-zinc-700/50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-3">
        <button
          onClick={() => setShowCountryPicker(true)}
          className="ra-btn py-3 text-lg font-medium bg-gradient-to-r from-emerald-600/30 to-cyan-600/30 hover:from-emerald-600/50 hover:to-cyan-600/50"
        >
          <Globe className="w-5 h-5 inline mr-1" />
          ▶️ Start
        </button>
        <button
          onClick={() => setShowCountryPicker(true)}
          disabled={!active}
          className="ra-btn py-3 text-lg font-medium disabled:opacity-50"
        >
          🔄 Rotate
        </button>
        <button
          onClick={() => callApi("/api/tor/stop", "Stopping Tor")}
          disabled={!active}
          className="ra-btn py-3 text-lg font-medium disabled:opacity-50 bg-red-600/30 hover:bg-red-600/50"
        >
          ⏹️ Stop
        </button>
      </div>

      {message && (
        <div className="text-center text-sm text-zinc-300 bg-black/40 rounded-lg py-2 px-4">
          {message}
        </div>
      )}

      <p className="text-xs text-zinc-500 text-center">
        Tor bridge runs on the server • Your traffic is routed anonymously when active
      </p>
    </div>
  );
}
