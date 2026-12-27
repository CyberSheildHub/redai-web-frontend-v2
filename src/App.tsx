// src/App.tsx
import { useState } from "react";
import AIChat from "./AIChat";
import VoiceMode from "./VoiceMode";
import Scanner from "./Scanner";
import ThreatFeed from "./ThreatFeed";
import DrawerMenu from "./components/DrawerMenu";
import Home from "./Home";
import TorPanel from "./TorPanel";
import AuthScreen from "./AuthScreen";
import Settings from "./Settings";
import VpnPanel from "./Vpnpanel";
import DeleteAccount from "./pages/DeleteAccount";
import SafeLocate from "./pages/SafeLocate";

type PluginKey =
  | "home"
  | "chat"
  | "voice"
  | "scanner"
  | "threat"
  | "tor"
  | "vpn"
  | "safelocate";

// ✅ Standalone public page — no auth required
if (window.location.pathname === "/delete-account") {
  const root = document.getElementById("root");
  if (root) {
    import("react-dom/client").then(({ createRoot }) => {
      createRoot(root).render(<DeleteAccount />);
    });
  }
}

// ✅ Friend's consent link from the Safe Locate SMS: /locate/<token>
const locateToken = (() => {
  const m = window.location.pathname.match(/^\/locate\/([A-Za-z0-9_-]{20,})$/);
  return m ? m[1] : null;
})();

export default function App() {
  // ✅ Render DeleteAccount directly if on that path
  if (window.location.pathname === "/delete-account") {
    return <DeleteAccount />;
  }

  const [plugin, setPlugin] = useState<PluginKey>(
    window.location.pathname === "/safe-locate" ? "safelocate" : "home"
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [token, setToken] = useState<string | null>(
    localStorage.getItem("redai_jwt")
  );
  const openFromMenu = (key: PluginKey) => {
    setPlugin(key);
    setMenuOpen(false);
  };
  const handleAuth = (t: string, e: string) => {
    localStorage.setItem("redai_jwt", t);
    localStorage.setItem("redai_email", e);
    setToken(t);
  };
  const handleLogout = () => {
    localStorage.removeItem("redai_jwt");
    localStorage.removeItem("redai_email");
    setToken(null);
    setPlugin("home");
  };

  // Friend's link: shown on its own, without the app shell
  if (locateToken) {
    return <SafeLocate token={locateToken} />;
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-black to-slate-950">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-slate-900/90 backdrop-blur border-b border-cyan-600/30 px-4 h-12 flex items-center justify-between">
        <button className="flex items-center gap-1.5 text-white hover:text-cyan-400 transition text-sm font-medium" onClick={() => setMenuOpen(true)}>
          ☰ Menu
        </button>
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse block" />
          <span className="text-xs text-slate-400">Connected</span>
        </div>
        <button onClick={() => setSettingsOpen(true)} className="text-slate-400 hover:text-white transition text-lg">⚙️</button>
      </header>
      {/* Drawer Menu */}
      <DrawerMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onSelect={openFromMenu}
      />
      {/* Settings Modal */}
      <Settings open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 py-8">
        {plugin === "home" && <Home />}
        {plugin === "chat" &&
          (token ? (
            <AIChat onLogout={handleLogout} />
          ) : (
            <AuthScreen onAuth={handleAuth} />
          ))}
        {plugin === "voice" && <VoiceMode />}
        {plugin === "scanner" && <Scanner />}
        {plugin === "threat" && <ThreatFeed />}
        {plugin === "tor" && <TorPanel />}
        {plugin === "vpn" &&
          (token ? (
            <VpnPanel token={token} />
          ) : (
            <AuthScreen onAuth={handleAuth} />
          ))}
        {plugin === "safelocate" &&
          (token ? <SafeLocate /> : <AuthScreen onAuth={handleAuth} />)}
      </main>
    </div>
  );
}
