type PluginKey =
  | "home" | "chat" | "voice" | "scanner" | "threat"
  | "tor" | "vpn" | "safelocate";

type Props = {
  open: boolean;
  onClose: () => void;
  onSelect: (key: PluginKey) => void;
};

export default function DrawerMenu({ open, onClose, onSelect }: Props) {
  if (!open) return null;

  const items: { key: PluginKey; label: string }[] = [
    { key: "home",    label: "🏠 Home" },
    { key: "chat",    label: "🤖 AI Chat" },
    { key: "voice",   label: "🎙️ Voice Mode" },
    { key: "scanner", label: "🔍 Network Scanner" },
    { key: "threat",  label: "📊 Threat Feed" },
    { key: "tor",     label: "🧅 Tor Bridge" },
    { key: "vpn",     label: "🛡️ VPN" },
    { key: "safelocate", label: "📍 Safe Locate" },
  ];

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9998]"
      />
      {/* Drawer — safe insets, never overflows */}
      <div
        className="fixed z-[9999] flex flex-col"
        style={{
          top: 0,
          left: 0,
          bottom: 0,
          width: "min(85vw, 320px)",
          background: "rgba(10,14,20,0.97)",
          borderRight: "1px solid rgba(0,229,255,0.2)",
          boxShadow: "0 0 40px rgba(0,229,255,0.1)",
          paddingTop: "env(safe-area-inset-top, 0px)",
          paddingBottom: "env(safe-area-inset-bottom, 16px)",
        }}
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-4 border-b border-cyan-900/40">
          <span className="text-cyan-300 font-bold text-base tracking-wide">RedAI Plugins</span>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-700 transition"
          >
            ✕
          </button>
        </div>

        {/* Menu items — scrollable */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {items.map((item) => (
            <button
              key={item.key}
              onClick={() => { onSelect(item.key); onClose(); }}
              className="w-full text-left px-4 py-3 rounded-xl text-sm text-slate-200 hover:text-white hover:bg-cyan-900/30 border border-transparent hover:border-cyan-800/40 transition font-medium"
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>
    </>
  );
}
