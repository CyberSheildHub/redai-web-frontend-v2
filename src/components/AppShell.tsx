import type { ReactNode } from "react";

type Props = {
  title?: string;
  onMenu?: () => void;
  right?: ReactNode;
  children: ReactNode;
};

export default function AppShell({ onMenu, right, children }: Props) {
  return (
    <div className="min-h-screen">
      {/* Top bar — clean single row */}
      <header className="sticky top-0 z-[50] bg-slate-900/90 backdrop-blur border-b border-cyan-600/30 px-4 h-12 flex items-center justify-between">
        {/* Left: Menu */}
        <button
          type="button"
          onClick={() => onMenu?.()}
          className="flex items-center gap-1.5 text-white hover:text-cyan-400 transition"
          aria-label="Open menu"
        >
          <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" d="M3 6h18M3 12h18M3 18h18"/>
          </svg>
          <span className="text-sm font-medium">Menu</span>
        </button>

        {/* Center: Connected status only */}
        <div className="flex items-center gap-1.5">
          <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
          <span className="text-xs text-slate-400">Connected</span>
        </div>

        {/* Right: Settings */}
        <div className="flex items-center gap-2">
          {right}
          <button type="button" aria-label="Settings" className="text-slate-400 hover:text-white transition">
            <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
            </svg>
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6">{children}</main>
    </div>
  );
}
