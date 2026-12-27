import { useState } from "react";

type Props = { onSelect: (key: "chat"|"voice"|"scanner"|"threat") => void };

export default function Navbar({ onSelect }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {/* Hamburger */}
      <button
        aria-label="Open menu"
        className="fixed top-3 right-3 z-50 h-10 w-10 rounded-lg border border-cyan-400/40
                   bg-black/60 backdrop-blur hover:bg-black/80"
        onClick={() => setOpen(true)}
      >
        <div className="mx-auto mt-2 h-0.5 w-6 bg-cyan-300"></div>
        <div className="mx-auto mt-1.5 h-0.5 w-6 bg-cyan-300"></div>
        <div className="mx-auto mt-1.5 h-0.5 w-6 bg-cyan-300"></div>
      </button>

      {/* Overlay menu */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/70"
          onClick={() => setOpen(false)}
        >
          <div
            className="absolute right-3 top-14 w-72 rounded-2xl border border-cyan-400/30
                       bg-[#0a0a0a] shadow-[0_0_40px_#00fff566]"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-cyan-400/20">
              <span className="text-cyan-200 font-bold tracking-wider">RedAI Plugins</span>
              <button
                className="text-cyan-300 hover:text-white"
                onClick={() => setOpen(false)}
                aria-label="Close menu"
              >✕</button>
            </div>

            <nav className="p-2">
              {[
                {k:"chat",    label:"🤖 AI Chat"},
                {k:"voice",   label:"🎙 Voice Mode"},
                {k:"scanner", label:"🔍 Network Scanner"},
                {k:"threat",  label:"📊 Threat Feed"},
              ].map(i => (
                <button
                  key={i.k}
                  className="w-full text-left px-4 py-3 rounded-lg my-1 bg-black/60
                             border border-cyan-400/20 hover:border-cyan-300
                             text-cyan-100"
                  onClick={() => { onSelect(i.k as any); setOpen(false); }}
                >
                  {i.label}
                </button>
              ))}
            </nav>
          </div>
        </div>
      )}
    </>
  );
}

