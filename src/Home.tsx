export default function Home() {
  return (
    <div className="flex items-center justify-center min-h-[calc(100vh-48px)] px-4">
      <div className="ra-panel ra-glow-cyan rounded-2xl p-8 text-center w-full max-w-sm mx-auto">
        <img
          src="/redai-logo.png"
          alt="Red AI Logo"
          className="w-20 h-20 mx-auto mb-5 opacity-90"
          style={{ filter: "drop-shadow(0 0 20px #ff0000)" }}
        />
        <h1
          className="text-4xl font-extrabold text-cyan-300 mb-3"
          style={{ textShadow: "0 0 24px rgba(0,229,255,.35)" }}
        >
          Red AI
        </h1>
        <p className="text-zinc-400 text-sm">
          Tap <b className="text-zinc-200">☰ Menu</b> to open plugins.
        </p>
      </div>
    </div>
  );
}
