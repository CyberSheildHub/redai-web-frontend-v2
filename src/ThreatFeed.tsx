// src/ThreatFeed.tsx
import { useEffect, useMemo, useState } from "react";
import io from "socket.io-client";

interface ThreatItem {
  source: string;
  title: string;
  severity?: string;
  published?: string;
  published_iso?: string;
  link?: string;
}

const timeAgo = (iso?: string, fallback?: string) => {
  try {
    const d = iso ? new Date(iso) : (fallback ? new Date(fallback) : null);
    if (!d || isNaN(d.getTime())) return "";
    const sec = Math.floor((Date.now() - d.getTime()) / 1000);
    if (sec < 60) return `${sec}s ago`;
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h ago`;
    const day = Math.floor(hr / 24);
    return `${day}d ago`;
  } catch {
    return "";
  }
};

const SourceBadge = ({ source }: { source: string }) => {
  const isX = source.startsWith("X @");
  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-[2px] rounded-full text-xs"
      style={{
        background: "rgba(255,255,255,.06)",
        border: "1px solid rgba(255,255,255,.1)",
      }}
      title={source}
    >
      {isX ? "𝕏" : "📰"} <span>{source}</span>
    </span>
  );
};

export default function ThreatFeed() {
  const [feed, setFeed] = useState<ThreatItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastFetchedAt, setLastFetchedAt] = useState<string>("");

  const load = async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/threat_feed", {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache", "Pragma": "no-cache" },
      });
      const j = await r.json();
      setFeed(j.feed || []);
      setLastFetchedAt(j.fetched_at || "");
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const manualRefresh = async () => {
    try {
      await fetch("/api/threat_feed/refresh", {
        method: "POST",
        cache: "no-store",
        headers: { "Cache-Control": "no-cache", "Pragma": "no-cache" },
      });
      await load();
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    load();
    const socket = io("/", { path: "/socket.io" });
    const handler = (data: any) => {
      if (data?.feed) setFeed(data.feed);
    };
    socket.on("threat_feed_update", handler);
    return () => {
      socket.off("threat_feed_update", handler);
      socket.disconnect();
    };
  }, []);

  // Light UI-side dedupe
  const items = useMemo(() => {
    const seen = new Set<string>();
    const out: ThreatItem[] = [];
    for (const it of feed) {
      const k = (it.source + "||" + it.title).toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(it);
    }
    return out.slice(0, 80);
  }, [feed]);

  return (
    <div className="ra-panel ra-glow-cyan rounded-2xl p-4">
      <div className="flex flex-wrap gap-2 justify-between items-center mb-3">
        <div className="text-cyan-300 font-semibold">Threat Intelligence Feed</div>
        <div className="flex gap-2 items-center">
          {lastFetchedAt ? (
            <div className="text-xs text-zinc-400">updated {timeAgo(lastFetchedAt)}</div>
          ) : null}
          <button
            className="ra-btn px-3 py-1 text-sm"
            onClick={manualRefresh}
            disabled={loading}
            title="Force refresh"
          >
            🔄 Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-zinc-300">Loading…</div>
      ) : items.length ? (
        <ul className="space-y-3 max-h-[70vh] overflow-y-auto pr-2">
          {items.map((x, i) => {
            const when = timeAgo(x.published_iso, x.published);
            return (
              <li
                key={`${x.source}-${i}-${x.title.slice(0, 32)}`}
                className="border-b border-[var(--border)] pb-3 last:border-b-0 last:pb-0"
              >
                <a
                  href={x.link || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cyan-300 font-medium hover:underline"
                >
                  {x.title}
                </a>

                <div className="text-xs text-zinc-400 mt-1 flex items-center gap-2 flex-wrap">
                  <SourceBadge source={x.source} />
                  {x.severity ? <span>• {x.severity}</span> : null}
                  {when ? <span>• {when}</span> : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="text-zinc-300">No items.</div>
      )}
    </div>
  );
}

