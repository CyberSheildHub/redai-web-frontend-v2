// src/AIChat.tsx - Personalized greeting, friendly service notices, and retry on every RedAI response
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { io, Socket } from "socket.io-client";
import { Send, Loader2, Image as ImageIcon, Crown, X, RotateCw } from "lucide-react";
import FeedbackModal from "./FeedbackModal";

const BACKEND_URL = "https://web.redai.cybersheildhub.org";

// Sentinel links shown when RedAI is unavailable
const SENTINEL_WEB = "https://cyber-global.cybersheildhub.org";
const SENTINEL_PLAY = "https://play.google.com/store/apps/details?id=org.cybersheildhub.sentinel";

// Shown when RedAI is down. Edit the reason and timing line if the cause is known.
const UNAVAILABLE_TEXT =
  "RedAI is temporarily unavailable while we restore service. We'll bring it back as soon as it's ready, so please try again shortly.\n\n" +
  "There's more happening beyond digital security. Discover Sentinel, where technology, public safety, global developments and shared intelligence come together.";

// Remembers that the Sentinel welcome card was dismissed on this device.
const SENTINEL_CARD_KEY = "redai_sentinel_card_dismissed";

const SENTINEL_TODO = [
  "Introduce yourself",
  "Share what you're building",
  "Discuss technology and innovation",
  "Contribute to public safety conversations",
  "Share useful information and experiences",
];

/* === REDAI UX2 PATCH === */
// navigator.clipboard needs a secure context and is missing in some
// Android WebViews, so fall back to the legacy path rather than failing
// silently — a copy button that does nothing is worse than none.
async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const done = document.execCommand("copy");
    document.body.removeChild(ta);
    return done;
  } catch {
    return false;
  }
}

type Msg = { sender: "You" | "RedAI"; html: string; raw?: string; at?: string; notice?: boolean };
type Session = { session_id: string; title?: string; created: string; updated?: string };

const md = (s: string) => {
  if (!s) return "";
  const codeBlocks: string[] = [];
  let html = s.replace(/```([a-z]*)\n?([\s\S]*?)```/g, (_match, lang, code) => {
    const cleanCode = code.trim()
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
    const placeholder = `__CODE_BLOCK_${codeBlocks.length}__`;
    codeBlocks.push(`<pre class="code-block" data-lang="${lang || "text"}"><button class="copy-btn" type="button" aria-label="Copy code"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg><span class="copy-label">Copy</span></button><code>${cleanCode}</code></pre>`);
    return placeholder;
  });

  const inlineCodes: string[] = [];
  html = html.replace(/`([^`]+)`/g, (_match, code) => {
    const cleanCode = code
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
    const placeholder = `__INLINE_CODE_${inlineCodes.length}__`;
    inlineCodes.push(`<code class="inline-code">${cleanCode}</code>`);
    return placeholder;
  });

  html = html.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\)]+)\)/g,
    (_match, text, url) => {
      const safeText = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="link-style">${safeText}</a>`;
    }
  );

  html = html.replace(
    /(?<!href="|href='|src="|src=')(https?:\/\/[^\s<>"']+)/g,
    (url) => `<a href="${url}" target="_blank" rel="noopener noreferrer" class="link-style">${url}</a>`
  );

  html = html
    .replace(/&(?!amp;|lt;|gt;|quot;|#39;)/g, "&amp;")
    .replace(/<(?!\/?(a|pre|code|br)[\s>])/g, "&lt;");

  // Headers
  html = html.replace(/^### (.+)$/gm, '<h3 style="font-size:13px;font-weight:700;color:#e2e8f0;margin:10px 0 4px;letter-spacing:0.3px">$1</h3>');
  html = html.replace(/^## (.+)$/gm, '<h2 style="font-size:14px;font-weight:700;color:#e2e8f0;margin:12px 0 4px">$1</h2>');
  html = html.replace(/^# (.+)$/gm, '<h1 style="font-size:15px;font-weight:700;color:#e2e8f0;margin:12px 0 6px">$1</h1>');

  // Bold & italic
  html = html.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>');
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong style="color:#f1f5f9;font-weight:600">$1</strong>');
  html = html.replace(/\*(.+?)\*/g, '<em style="color:#cbd5e1">$1</em>');

  // Bullet lists
  html = html.replace(/^[\*\-] (.+)$/gm, '<li style="margin:2px 0;padding-left:4px">$1</li>');
  html = html.replace(/(<li[^>]*>.*<\/li>\n?)+/g, (m) => `<ul style="padding-left:16px;margin:6px 0;list-style:disc">${m}</ul>`);

  // Numbered lists
  html = html.replace(/^\d+\. (.+)$/gm, '<li style="margin:2px 0;padding-left:4px">$1</li>');

  // Horizontal rule
  html = html.replace(/^---$/gm, '<hr style="border:none;border-top:1px solid #334155;margin:10px 0"/>');

  html = html.replace(/\n/g, "<br/>");

  codeBlocks.forEach((block, i) => { html = html.replace(`__CODE_BLOCK_${i}__`, block); });
  inlineCodes.forEach((code, i) => { html = html.replace(`__INLINE_CODE_${i}__`, code); });

  return html;
};

// ── Service notices ──────────────────────────────────────────
// Provider and server errors (quota, outages, rate limits) are never shown to users.
// They get the friendly notice instead, with links to Sentinel.
function isServiceError(text: string): boolean {
  const t = (text || "").trim();
  if (/^(AI error|Error code|Error:)/i.test(t)) return true;
  return /insufficient_quota|credit_balance_exhausted|rate limit exceeded/i.test(t);
}

function noticeMsg(): Msg {
  return { sender: "RedAI", html: md(UNAVAILABLE_TEXT), raw: UNAVAILABLE_TEXT, notice: true };
}

// A failure can arrive twice (HTTP error and socket error). This adds the notice only once.
function addNoticeOnce(prev: Msg[]): Msg[] {
  return prev[prev.length - 1]?.notice ? prev : [...prev, noticeMsg()];
}

// The question a RedAI response answers: the closest text message from the user above it.
function findQuestion(list: Msg[], i: number): string | null {
  for (let j = i - 1; j >= 0; j--) {
    if (list[j].sender === "You" && list[j].raw && list[j].raw !== "[image]") return list[j].raw || null;
  }
  return null;
}

const noticeLinkStyle: React.CSSProperties = {
  padding: "6px 12px",
  borderRadius: 8,
  fontSize: 12,
  textDecoration: "none",
  color: "#10b981",
  border: "1px solid rgba(16,185,129,0.4)",
  background: "rgba(16,185,129,0.08)",
};

const actionBtnStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 4,
  padding: "4px 10px",
  borderRadius: 8,
  cursor: "pointer",
  background: "rgba(255,255,255,0.05)",
  border: "1px solid rgba(255,255,255,0.08)",
  color: "rgba(255,255,255,0.5)",
  fontSize: 11,
  transition: "all 0.2s",
};

// ── Greeting helpers ─────────────────────────────────────────
const CODE_TRIGGERS = [
  "write code","debug","review code","refactor","script",
  "explain this code","fix this","build a","create a function",
  "malware","exploit","penetration","pentest","red team",
  "analyse","analyze","deep analysis","security audit",
  "vulnerability","cve","payload","reverse shell",
  "forensic","dfir","incident response","threat model",
  "architecture","design pattern","best practice",
];
function isCodeQuery(msg: string) {
  return CODE_TRIGGERS.some(kw => msg.toLowerCase().includes(kw));
}

function getTimeGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  if (h < 21) return "Good evening";
  return "Good night";
}

function getMotivationalLine(role: string) {
  const r = role.toLowerCase();
  if (r.includes("red team") || r.includes("pentest") || r.includes("offensive") || r.includes("exploit"))
    return "Ready to break things (ethically)? Let's get to work. 🔴";
  if (r.includes("soc") || r.includes("blue team") || r.includes("dfir") || r.includes("incident"))
    return "Your threat dashboard is live. What needs investigating? 🛡️";
  if (r.includes("research") || r.includes("analyst") || r.includes("intelligence"))
    return "Let's dig into the intelligence. What's on your radar? 🔬";
  if (r.includes("developer") || r.includes("engineer") || r.includes("builder"))
    return "Time to build something secure. What are we working on? ⚙️";
  if (r.includes("student") || r.includes("learn") || r.includes("beginner"))
    return "Let's level up your skills today. What are we learning? 📚";
  if (r.includes("hacker") || r.includes("ctf"))
    return "The terminal is yours. What are we hacking today? 💻";
  if (r.includes("manager") || r.includes("ciso") || r.includes("lead"))
    return "Let's assess the risk landscape. What's the priority? 📊";
  if (r.includes("malware") || r.includes("reverse") || r.includes("forensic"))
    return "Ready to dissect something interesting? Let's go. 🧬";
  return "I'm fully loaded and ready. What are we securing today? 🧠";
}

function buildWelcomeMessage(prefs: { name?: string; description?: string }) {
  const firstName = prefs.name?.split(" ")[0] || "";
  const role = prefs.description || "";
  const timeGreet = getTimeGreeting();
  const motivational = role ? getMotivationalLine(role) : "What are we securing today? 🧠";

  if (firstName && role) {
    return `${timeGreet}, **${firstName}**! 👋\n\n${motivational}\n\nI'm RedAI — your cybersecurity copilot from Cybershield Hub. I have real-time web search, threat intelligence, and deep security knowledge ready for you. Just ask.`;
  }
  if (firstName) {
    return `${timeGreet}, **${firstName}**! 👋\n\nI'm RedAI — your cybersecurity copilot from Cybershield Hub. ${motivational}\n\nI have real-time web search, threat intelligence, and full security expertise ready. Just ask.`;
  }
  return `${timeGreet}! 👋\n\nI'm **RedAI**, your cybersecurity copilot from Cybershield Hub. ${motivational}\n\nAsk me anything — exploits, CVEs, DFIR, malware analysis, secure coding, or anything security-related.`;
}

// Welcome card for RedAI users: introduces Sentinel and what to do there.
function SentinelWelcomeCard({ onDismiss }: { onDismiss: () => void }) {
  const primary: React.CSSProperties = {
    padding: "8px 14px", borderRadius: 10, fontSize: 13, fontWeight: 700,
    textDecoration: "none", background: "#00e5ff", color: "#0f172a",
  };
  return (
    <section
      aria-label="Welcome to Sentinel"
      style={{
        position: "relative", padding: "16px 18px", borderRadius: 16, color: "#e2e8f0",
        background: "linear-gradient(135deg, rgba(0,229,255,0.08), rgba(16,185,129,0.06))",
        border: "1px solid rgba(0,229,255,0.25)",
      }}
    >
      <button
        onClick={onDismiss}
        aria-label="Dismiss"
        style={{ position: "absolute", top: 8, right: 8, background: "none", border: "none", color: "#94a3b8", cursor: "pointer", padding: 6 }}
      >
        <X size={16} />
      </button>
      <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6, paddingRight: 24 }}>
        Welcome to the wider Cybershield Hub community
      </div>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: "#cbd5e1" }}>
        You already discovered Red AI. Now explore Sentinel, connect with other members, share your interests and contribute to conversations that matter.
      </p>
      <ul style={{ margin: "12px 0 0", paddingLeft: 18, fontSize: 13, lineHeight: 1.8, color: "#cbd5e1" }}>
        {SENTINEL_TODO.map((t) => <li key={t}>{t}</li>)}
      </ul>
      <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
        <a href={SENTINEL_PLAY} target="_blank" rel="noopener noreferrer" style={primary}>Download Sentinel</a>
        <a href={SENTINEL_WEB} target="_blank" rel="noopener noreferrer" style={noticeLinkStyle}>Open on the web</a>
      </div>
    </section>
  );
}

interface AIChatProps {
  onLogout?: () => void;
}

export default function AIChat({ onLogout }: AIChatProps = {}) {
  const token = useMemo(() => localStorage.getItem("redai_jwt") || "", []);

  const [sessions, setSessions] = useState<Session[]>([]);
  const [activeSession, setActiveSession] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [streamingHtml, setStreamingHtml] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState<number | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const feedbackCheckedRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [subscription, setSubscription] = useState<"active" | "inactive" | "loading">("loading");
  const [showPremiumNag, setShowPremiumNag] = useState(false);
  const [codeUsage, setCodeUsage] = useState<{used:number,limit:number,remaining:number,reset_at:string,exhausted:boolean}|null>(null);
  const [showCodeLimit, setShowCodeLimit] = useState(false);
  const [userPrefs, setUserPrefs] = useState<{ name?: string; description?: string }>({});
  const [showSentinelCard, setShowSentinelCard] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SENTINEL_CARD_KEY) !== "1";
    } catch {
      return true;
    }
  });
  const dismissSentinelCard = () => {
    try {
      localStorage.setItem(SENTINEL_CARD_KEY, "1");
    } catch {
      /* storage blocked: the card shows again next visit */
    }
    setShowSentinelCard(false);
  };
  const [deletingSession, setDeletingSession] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ sid: string; title: string } | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleLogout = () => {
    localStorage.removeItem("redai_jwt");
    localStorage.removeItem("redai_email");
    onLogout?.();
  };

  // Load code usage
  useEffect(() => {
    if (!token) return;
    (async () => {
      try {
        const r = await fetch(`${BACKEND_URL}/api/code/usage`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (r.ok) { const j = await r.json(); setCodeUsage(j); }
      } catch {}
    })();
  }, [token]);

  // Load user preferences for greeting
  useEffect(() => {
    if (!token) return;
    (async () => {
      try {
        const r = await fetch(`${BACKEND_URL}/api/preferences/get`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (r.ok) {
          const j = await r.json();
          setUserPrefs(j.preferences || {});
        }
      } catch {}
    })();
  }, [token]);

  // Subscription check
  useEffect(() => {
    if (!token) { setSubscription("inactive"); return; }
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
      } catch {
        setSubscription("inactive");
      }
    })();
  }, [token]);

  // Premium nag timer
  useEffect(() => {
    if (subscription !== "inactive") return;
    const t1 = setTimeout(() => setShowPremiumNag(true), 3 * 60 * 1000);
    const t2 = setInterval(() => setShowPremiumNag(true), 4 * 60 * 1000);
    return () => { clearTimeout(t1); clearInterval(t2); };
  }, [subscription]);

  // Load sessions
  useEffect(() => {
    if (!token) return;
    (async () => {
      try {
        const r = await fetch(`${BACKEND_URL}/api/chat/sessions`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (r.ok) {
          const j = await r.json();
          setSessions(j.sessions || []);
          if (j.sessions?.length && !activeSession) {
            setActiveSession(j.sessions[0].session_id);
          }
        }
      } catch {}
    })();
  }, [token, activeSession]);

  // Load history for active session
  useEffect(() => {
    if (!token || !activeSession) return;
    (async () => {
      try {
        const r = await fetch(`${BACKEND_URL}/api/chat/history/${activeSession}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (r.ok) {
          const j = await r.json();
          const history: Msg[] = (j.messages || []).map((m: any): Msg => {
            // Failed attempts saved by older versions show as the friendly notice, never the raw error.
            if (m.role !== "user" && isServiceError(m.content || "")) return noticeMsg();
            return {
              sender: m.role === "user" ? "You" : "RedAI",
              html: md(m.content || ""),
              raw: m.content,
            };
          });

          // ── If brand new session (no history), inject greeting ──
          if (history.length === 0) {
            const welcomeRaw = buildWelcomeMessage(userPrefs);
            setMessages([{ sender: "RedAI", html: md(welcomeRaw), raw: welcomeRaw }]);
          } else {
            // Consecutive stored failures collapse into one notice.
            setMessages(history.filter((m, k) => !(m.notice && history[k - 1]?.notice)));
          }
        } else {
          setMessages([]);
        }
        setStreamingHtml("");
      } catch {
        setMessages([]);
      }
    })();
  }, [token, activeSession, userPrefs]);

  // Socket.IO
  useEffect(() => {
    if (!token || !activeSession) return;
    if (socketRef.current) socketRef.current.disconnect();

    const socket = io(BACKEND_URL, {
      path: "/socket.io",
      transports: ["websocket", "polling"],
      auth: { token },
      reconnectionAttempts: 20,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000,
    });
    socketRef.current = socket;

    socket.on("ai_delta", (m: any) => {
      if (m.session_id !== activeSession) return;
      setStreamingHtml((prev) => {
        const prevText = prev.replace(/<br\/>/g, "\n").replace(/<[^>]+>/g, "");
        return md(prevText + (m.delta ?? ""));
      });
    });

    socket.on("ai_done", (m: any) => {
      if (m.session_id !== activeSession) return;
      if (m.code_usage) setCodeUsage(m.code_usage);
      if (m.code_limit_reached) { setShowCodeLimit(true); setSending(false); setStreamingHtml(""); return; }
      if (isServiceError(m.reply)) {
        setMessages(addNoticeOnce);
        setStreamingHtml("");
        setSending(false);
        return;
      }
      setMessages((prev) => [...prev, { sender: "RedAI", html: md(m.reply), raw: m.reply }]);
      setStreamingHtml("");
      setSending(false);
    });

    socket.on("chat_error", (m: any) => {
      // Only for this chat. Any failure from the AI service gets the friendly notice; the raw error is never shown.
      if (m?.session_id && m.session_id !== activeSession) return;
      setMessages(addNoticeOnce);
      setSending(false);
      setStreamingHtml("");
    });

    return () => { socket.disconnect(); };
  }, [token, activeSession]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingHtml]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 120) + "px";
    }
  }, [input]);

  // One delegated listener on the document beats re-querying every
  // .code-block on the page each time a token streams in.
  useEffect(() => {
    const onClick = async (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest?.(".copy-btn") as HTMLElement | null;
      if (!btn) return;
      const code = btn.closest(".code-block")?.querySelector("code")?.textContent || "";
      if (!code) return;
      const okCopy = await writeClipboard(code);
      const label = btn.querySelector(".copy-label");
      if (label) {
        label.textContent = okCopy ? "Copied" : "Press Ctrl+C";
        btn.classList.add("copied");
        setTimeout(() => {
          label.textContent = "Copy";
          btn.classList.remove("copied");
        }, 1800);
      }
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  const createSession = async () => {
    if (!token) return;
    try {
      const r = await fetch(`${BACKEND_URL}/api/chat/new_session`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (r.ok) {
        const j = await r.json();
        const newSess = { session_id: j.session_id, title: "New Chat", created: new Date().toISOString() };
        setSessions((prev) => [newSess, ...prev]);
        setActiveSession(j.session_id);
        // Greeting will be injected by the history useEffect (empty history = new session)
        setMessages([]);
        setSidebarOpen(false);
      }
    } catch {
      setErrorMsg("Failed to create session");
    }
  };

  const deleteSession = async (sid: string) => {
    if (!token) return;
    setDeletingSession(sid);
    try {
      const r = await fetch(`${BACKEND_URL}/api/chat/session/delete`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ session_id: sid }),
      });
      if (r.ok) {
        setSessions((prev) => prev.filter((s) => s.session_id !== sid));
        if (activeSession === sid) {
          setActiveSession(null);
          setMessages([]);
        }
      }
    } catch {}
    setDeletingSession(null);
  };

  const autoNameSession = async (sid: string, firstMsg: string) => {
    if (!token || !firstMsg.trim()) return;
    try {
      const r = await fetch(`${BACKEND_URL}/api/chat/session/auto_name`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ session_id: sid, first_message: firstMsg }),
      });
      if (r.ok) {
        const j = await r.json();
        if (j.title) {
          setSessions((prev) => prev.map((s) => (s.session_id === sid ? { ...s, title: j.title } : s)));
        }
      }
    } catch {}
  };

  const handleImageUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (subscription !== "active") { setShowPremiumNag(true); e.target.value = ""; return; }
      const reader = new FileReader();
      reader.onload = () => setImagePreview(reader.result as string);
      reader.readAsDataURL(file);
      e.target.value = "";
    },
    [subscription]
  );

  const removeImagePreview = () => {
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // Asks the backend for a reply and waits for it. Used by Send and by Retry.
  const requestReply = async (text: string, image: string | null) => {
    try {
      const payload: any = {
        message: text,
        session_id: activeSession,
        deep_search: subscription === "active",
      };
      if (image) payload.images = [image];

      const r = await fetch(`${BACKEND_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });

      if (!r.ok) {
        if (r.status === 401) {
          setErrorMsg("Your session has expired. Please sign in again.");
        } else {
          // Quota, outage or server errors: show the friendly notice, not the status code.
          setMessages(addNoticeOnce);
        }
      }

      if (text && activeSession) {
        const current = sessions.find((s) => s.session_id === activeSession);
        if (!current?.title || current.title === "New Chat" || current.title === "Untitled") {
          // Fire AI auto-naming (async, non-blocking)
          autoNameSession(activeSession, text);
        }
      }
    } catch {
      // Network failure: same friendly notice.
      setMessages(addNoticeOnce);
    } finally {
      setSending(false);
    }
  };

  const sendMessage = async (text: string = input.trim()) => {
    const hasContent = text || imagePreview;
    if (!hasContent || !token || !activeSession || sending) return;

    const image = imagePreview;
    setInput("");
    setSending(true);
    setErrorMsg("");
    setImagePreview(null);

    if (text) setMessages((prev) => [...prev, { sender: "You", html: md(text), raw: text }]);
    if (image) {
      setMessages((prev) => [...prev, {
        sender: "You",
        html: `<img src="${image}" class="max-w-full max-h-64 rounded-lg object-contain" alt="Uploaded" />`,
        raw: "[image]"
      }]);
    }

    await requestReply(text, image);
  };

  // Retry: removes the response shown and asks again with the question above it.
  const retryAt = async (i: number) => {
    if (sending || !token || !activeSession) return;
    const question = findQuestion(messages, i);
    if (!question) return;
    setMessages((prev) => prev.filter((_, k) => k !== i));
    setSending(true);
    setErrorMsg("");
    await requestReply(question, null);
  };

  // Feedback check-in. Deliberately conservative about timing: only after
  // the user has actually had a conversation, never while a reply is
  // streaming, and never in the first minute of a session.
  useEffect(() => {
    if (!token || feedbackCheckedRef.current) return;
    if (sending || streamingHtml) return;
    if (messages.filter((m) => m.sender === "You").length < 2) return;

    feedbackCheckedRef.current = true;
    const timer = setTimeout(async () => {
      try {
        const r = await fetch(`${BACKEND_URL}/api/feedback/status`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!r.ok) return;
        const j = await r.json();
        if (j.should_ask) setShowFeedback(true);
      } catch { /* never block the app on this */ }
    }, 60_000);

    return () => clearTimeout(timer);
  }, [token, messages, sending, streamingHtml]);

  const canSend = (!!input.trim() || !!imagePreview) && !sending;

  const copyMsg = async (raw: string, idx: number) => {
    const okCopy = await writeClipboard(raw || "");
    if (okCopy) {
      setCopiedMsg(idx);
      setTimeout(() => setCopiedMsg(null), 1800);
    }
  };

  const shareMsg = (raw: string) => {
    const text = raw || "";
    // On mobile WebView, navigator.share is overridden by the RN bridge to use native Share
    // On desktop, fall back to clipboard
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      navigator.share({ title: "RedAI", text }).catch(() => {
        navigator.clipboard?.writeText(text).catch(() => {});
      });
    } else {
      navigator.clipboard?.writeText(text).catch(() => {});
    }
  };

  // ── Greeting badge in header ─────────────────────────────
  const headerGreeting = userPrefs.name
    ? `${getTimeGreeting()}, ${userPrefs.name.split(" ")[0]}`
    : null;

  return (
    <div className="flex h-screen w-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white overflow-hidden">
      <style>{`
        .code-block {
          position: relative;
          background: #1e293b;
          border: 1px solid #334155;
          border-radius: 8px;
          padding: 12px;
          margin: 10px 0;
          overflow-x: auto;
          max-width: 100%;
          font-family: 'Fira Code', 'Consolas', 'Monaco', monospace;
        }
        .code-block code {
          color: #e2e8f0;
          white-space: pre-wrap;
          word-wrap: break-word;
          word-break: break-word;
          display: block;
          font-size: 13px;
          line-height: 1.7;
        }
        .inline-code {
          background: #1e293b;
          color: #10b981;
          padding: 2px 6px;
          border-radius: 4px;
          border: 1px solid #334155;
          font-size: 13px;
          font-family: 'Fira Code', 'Consolas', monospace;
        }
        .copy-btn {
          position: absolute;
          top: 8px;
          right: 8px;
          background: #334155;
          color: #e2e8f0;
          border: none;
          border-radius: 6px;
          padding: 6px;
          cursor: pointer;
          opacity: 0.7;
          transition: all 0.2s;
          z-index: 10;
        }
        .copy-btn:hover { background: #475569; opacity: 1; }
        .copy-btn {
          display: flex; align-items: center; gap: 5px;
          font-size: 11px; font-weight: 600; line-height: 1;
          padding: 5px 9px;
        }
        .copy-btn.copied {
          background: rgba(16,185,129,0.2);
          color: #10b981;
          border: 1px solid rgba(16,185,129,0.4);
          opacity: 1;
        }
        .code-block { padding-top: 36px; }
        .link-style {
          color: #60a5fa !important;
          text-decoration: underline;
          word-break: break-word;
          cursor: pointer;
        }
        .link-style:hover { color: #93c5fd !important; }
        .message-bubble { cursor: default; }
        .message-bubble a { cursor: pointer; }
        .image-preview-container {
          position: relative;
          max-width: 200px;
          max-height: 150px;
          border-radius: 8px;
          overflow: hidden;
          border: 2px solid #334155;
        }
        .image-preview-container img { width: 100%; height: 100%; object-fit: cover; }
        .remove-image-btn {
          position: absolute;
          top: 4px; right: 4px;
          background: rgba(0,0,0,0.7);
          color: white;
          border: none;
          border-radius: 50%;
          width: 24px; height: 24px;
          display: flex; align-items: center; justify-content: center;
          cursor: pointer; transition: background 0.2s;
        }
        .remove-image-btn:hover { background: rgba(239,68,68,0.9); }
        @keyframes fadeIn { from{opacity:0;transform:translateY(4px)} to{opacity:1;transform:translateY(0)} }
        @keyframes spinRetry { to { transform: rotate(360deg); } }
        .streaming-cursor {
          display: inline-block;
          width: 2px; height: 14px;
          background: #00e5ff;
          margin-left: 2px;
          vertical-align: middle;
          border-radius: 1px;
          animation: blink 0.8s ease infinite;
        }
        @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }
        @media (min-width: 768px) {
          .code-block { padding: 16px; margin: 14px 0; }
          .code-block code { font-size: 14px; line-height: 1.9; }
          .inline-code { font-size: 14px; padding: 3px 8px; }
        }
        .code-block[data-lang="python"] code { color: #fbbf24; }
        .code-block[data-lang="bash"] code { color: #34d399; }
        .code-block[data-lang="javascript"] code { color: #60a5fa; }
        .code-block[data-lang="c"] code { color: #f87171; }
      `}</style>

      {/* Sidebar backdrop - closes on tap */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside className={`${sidebarOpen ? "translate-x-0" : "-translate-x-full"} md:translate-x-0 fixed md:relative z-40 w-72 md:w-64 h-full bg-slate-950 border-r border-slate-700 flex flex-col transition-transform duration-200`}>
        <div className="p-3 md:p-4 border-b border-slate-700 space-y-2">
          <div className="flex items-center justify-between md:hidden mb-1">
            <span className="text-xs text-slate-400 font-medium uppercase tracking-wider">Chat History</span>
            <button onClick={() => setSidebarOpen(false)} className="p-1 text-slate-400 hover:text-white transition">
              <X className="w-5 h-5" />
            </button>
          </div>
          <button onClick={createSession} className="w-full py-2 md:py-3 bg-emerald-600 hover:bg-emerald-700 rounded-lg font-medium text-sm transition">
            + New Chat
          </button>
          <button onClick={handleLogout} className="w-full py-2 md:py-3 bg-red-900/50 hover:bg-red-800/60 rounded-lg text-red-400 font-medium text-sm transition">
            Logout
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 md:p-3 space-y-1.5">
          {sessions.map((s) => (
            <div
              key={s.session_id}
              className={`group flex items-center gap-1 rounded-lg transition ${
                activeSession === s.session_id
                  ? "bg-emerald-900/60 border border-emerald-600"
                  : "hover:bg-slate-800"
              }`}
            >
              <button
                onClick={() => { setActiveSession(s.session_id); setSidebarOpen(false); }}
                className="flex-1 text-left px-3 py-3 text-sm truncate min-w-0"
                title={s.title || "Untitled"}
              >
                {s.title || "Untitled"}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmDelete({ sid: s.session_id, title: s.title || 'this chat' });
                }}
                disabled={deletingSession === s.session_id}
                title="Delete chat"
                className="opacity-0 group-hover:opacity-100 md:flex hidden items-center justify-center shrink-0 w-7 h-7 mr-1 rounded text-slate-500 hover:text-red-400 hover:bg-red-900/30 transition-all disabled:opacity-30"
              >
                {deletingSession === s.session_id
                  ? <span className="text-xs animate-spin">⟳</span>
                  : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
                }
              </button>
              {/* Mobile: long-press delete via tap button always visible on active */}
              {activeSession === s.session_id && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setConfirmDelete({ sid: s.session_id, title: s.title || 'this chat' });
                  }}
                  disabled={deletingSession === s.session_id}
                  title="Delete chat"
                  className="md:hidden flex items-center justify-center shrink-0 w-7 h-7 mr-1 rounded text-slate-500 hover:text-red-400 transition-all disabled:opacity-30"
                >
                  {deletingSession === s.session_id
                    ? <span className="text-xs animate-spin">⟳</span>
                    : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
                  }
                </button>
              )}
            </div>
          ))}
        </div>
      </aside>

      {/* Main chat */}
      <main className="flex-1 flex flex-col w-full min-w-0">
        <header className="h-12 md:h-16 border-b border-slate-700 px-3 md:px-4 flex items-center justify-between text-sm shrink-0">
          <button onClick={() => setSidebarOpen(true)} className="md:hidden p-1 text-xl">☰</button>
          <div className="flex flex-col">
            <h1 className="font-semibold text-base md:text-lg truncate">🔴 RedAI — Cybersecurity Copilot</h1>
            {headerGreeting && (
              <span className="text-xs text-cyan-400 hidden md:block">{headerGreeting} 👋</span>
            )}
          </div>
          <div className="w-6 md:w-8" />
        </header>

        <div className="flex-1 overflow-y-auto px-2 py-3 pb-20 md:px-4 md:py-6 md:pb-32">
          <div className="max-w-4xl mx-auto space-y-3 md:space-y-6">
            {showSentinelCard && <SentinelWelcomeCard onDismiss={dismissSentinelCard} />}
            {messages.map((m, i) => {
              const question = m.sender === "RedAI" ? findQuestion(messages, i) : null;
              return (
              <div key={i} className={`flex flex-col ${m.sender === "You" ? "items-end" : "items-start"}`}>
                <div className={`flex ${m.sender === "You" ? "justify-end" : "justify-start"} w-full`}>
                  {m.sender === "RedAI" && (
                    <div style={{
                      width: 28, height: 28, borderRadius: "50%", flexShrink: 0,
                      background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.4)",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontSize: 12, marginRight: 8, marginTop: 4,
                    }}>🔴</div>
                  )}
                  <div
                    className="message-bubble"
                    style={{
                      maxWidth: "88%",
                      padding: "10px 14px",
                      borderRadius: m.sender === "You" ? "18px 18px 4px 18px" : "4px 18px 18px 18px",
                      fontSize: 14,
                      lineHeight: 1.7,
                      wordBreak: "break-word",
                      overflowWrap: "break-word",
                      background: m.sender === "You"
                        ? "linear-gradient(135deg,#059669,#10b981)"
                        : "rgba(30,41,59,0.95)",
                      border: m.sender === "You"
                        ? "none"
                        : "1px solid rgba(51,65,85,0.8)",
                      color: "#e2e8f0",
                      boxShadow: m.sender === "You"
                        ? "0 2px 12px rgba(16,185,129,0.25)"
                        : "0 2px 12px rgba(0,0,0,0.3)",
                    }}
                    dangerouslySetInnerHTML={{ __html: m.html }}
                  />
                </div>

                {/* Sentinel links on service notices */}
                {m.notice && (
                  <div style={{ display: "flex", gap: 8, marginTop: 8, marginLeft: 36, flexWrap: "wrap" }}>
                    <a href={SENTINEL_PLAY} target="_blank" rel="noopener noreferrer" style={noticeLinkStyle}>
                      Download Sentinel
                    </a>
                    <a href={SENTINEL_WEB} target="_blank" rel="noopener noreferrer" style={noticeLinkStyle}>
                      Open Sentinel on the web
                    </a>
                  </div>
                )}

                {/* Copy, Share and Retry row — for RedAI replies and notices */}
                {m.sender === "RedAI" && (m.raw || m.notice) && (
                  <div style={{
                    display: "flex", gap: 6, marginTop: 6, marginLeft: 36,
                    animation: "fadeIn 0.2s ease", flexWrap: "wrap",
                  }}>
                    {m.raw && (
                      <button
                        onClick={() => copyMsg(m.raw || "", i)}
                        title="Copy response"
                        style={actionBtnStyle}
                        onMouseEnter={e => {
                          e.currentTarget.style.background = "rgba(0,229,255,0.1)";
                          e.currentTarget.style.color = "#00e5ff";
                          e.currentTarget.style.borderColor = "rgba(0,229,255,0.3)";
                        }}
                        onMouseLeave={e => {
                          e.currentTarget.style.background = "rgba(255,255,255,0.05)";
                          e.currentTarget.style.color = "rgba(255,255,255,0.5)";
                          e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)";
                        }}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                        </svg>
                        {copiedMsg === i ? "Copied" : "Copy"}
                      </button>
                    )}
                    {m.raw && (
                      <button
                        onClick={() => shareMsg(m.raw || "")}
                        title="Share response"
                        style={actionBtnStyle}
                        onMouseEnter={e => {
                          e.currentTarget.style.background = "rgba(16,185,129,0.1)";
                          e.currentTarget.style.color = "#10b981";
                          e.currentTarget.style.borderColor = "rgba(16,185,129,0.3)";
                        }}
                        onMouseLeave={e => {
                          e.currentTarget.style.background = "rgba(255,255,255,0.05)";
                          e.currentTarget.style.color = "rgba(255,255,255,0.5)";
                          e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)";
                        }}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
                          <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
                        </svg>
                        Share
                      </button>
                    )}
                    {question !== null && (
                      <button
                        onClick={() => retryAt(i)}
                        disabled={sending}
                        title="Ask again"
                        style={{ ...actionBtnStyle, opacity: sending ? 0.4 : 1, cursor: sending ? "not-allowed" : "pointer" }}
                        onMouseEnter={e => {
                          if (sending) return;
                          e.currentTarget.style.background = "rgba(245,158,11,0.1)";
                          e.currentTarget.style.color = "#f59e0b";
                          e.currentTarget.style.borderColor = "rgba(245,158,11,0.3)";
                        }}
                        onMouseLeave={e => {
                          e.currentTarget.style.background = "rgba(255,255,255,0.05)";
                          e.currentTarget.style.color = "rgba(255,255,255,0.5)";
                          e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)";
                        }}
                      >
                        <RotateCw size={12} />
                        Retry
                      </button>
                    )}
                  </div>
                )}
              </div>
              );
            })}

            {streamingHtml && (
              <div className="flex justify-start">
                <div style={{
                  width: 28, height: 28, borderRadius: "50%", flexShrink: 0,
                  background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.4)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 12, marginRight: 8, marginTop: 4,
                }}>🔴</div>
                <div
                  className="message-bubble"
                  style={{
                    maxWidth: "88%", padding: "10px 14px",
                    borderRadius: "4px 18px 18px 18px", fontSize: 14, lineHeight: 1.7,
                    wordBreak: "break-word", overflowWrap: "break-word",
                    background: "rgba(30,41,59,0.95)", border: "1px solid rgba(51,65,85,0.8)",
                    color: "#e2e8f0", boxShadow: "0 2px 12px rgba(0,0,0,0.3)",
                  }}
                  dangerouslySetInnerHTML={{ __html: streamingHtml + "<span class='streaming-cursor'>▋</span>" }}
                />
              </div>
            )}
            <div ref={endRef} />
          </div>
        </div>

        {/* Input bar */}
        <div className="fixed bottom-0 left-0 right-0 bg-slate-900/95 backdrop-blur border-t border-slate-700 p-2 md:p-4 md:left-64">
          <div className="max-w-4xl mx-auto">
            {/* Code usage bar */}
        {codeUsage && isCodeQuery(input) && (
          <div className="mb-2 px-1">
            <div className="flex justify-between text-xs text-slate-400 mb-1">
              <span>⚡ Daily coding words: {codeUsage.used}/{codeUsage.limit}</span>
              <span className={codeUsage.remaining < 200 ? "text-red-400" : "text-emerald-400"}>
                {codeUsage.remaining} remaining
              </span>
            </div>
            <div className="w-full bg-slate-700 rounded-full h-1.5">
              <div
                className={`h-1.5 rounded-full transition-all ${
                  codeUsage.used / codeUsage.limit > 0.8 ? "bg-red-500" :
                  codeUsage.used / codeUsage.limit > 0.5 ? "bg-yellow-500" : "bg-emerald-500"
                }`}
                style={{ width: `${Math.min(100, (codeUsage.used / codeUsage.limit) * 100)}%` }}
              />
            </div>
            {codeUsage.exhausted && (
              <p className="text-red-400 text-xs mt-1">Limit reached. Resets {new Date(codeUsage.reset_at).toLocaleTimeString()}</p>
            )}
          </div>
        )}

        {imagePreview && (
              <div className="mb-2 flex justify-start">
                <div className="image-preview-container">
                  <img src={imagePreview} alt="Preview" />
                  <button onClick={removeImagePreview} className="remove-image-btn" title="Remove image">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-end gap-2 md:gap-3 bg-slate-800 rounded-xl md:rounded-2xl border border-slate-700 p-2 md:p-3">
              {subscription === "active" && (
                <label className="p-1.5 md:p-2 hover:bg-slate-700 rounded-lg cursor-pointer shrink-0 transition">
                  <ImageIcon className="w-5 h-5 md:w-6 md:h-6 text-slate-400" />
                  <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                </label>
              )}

              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  // On mobile/touch devices, Enter inserts newline — only send on desktop
                  const isTouchDevice = typeof navigator !== "undefined" && navigator.maxTouchPoints > 0;
                  if (e.key === "Enter" && !e.shiftKey && !isTouchDevice) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder={
                  userPrefs.name
                    ? `Ask RedAI anything, ${userPrefs.name.split(" ")[0]}...`
                    : "Ask RedAI anything about cybersecurity..."
                }
                className="flex-1 bg-transparent outline-none resize-none text-white placeholder-slate-500 text-sm md:text-base py-2 md:py-3 min-w-0 leading-relaxed"
                rows={1}
              />

              <button
                onClick={() => sendMessage()}
                disabled={!canSend}
                className="p-2 md:p-3 bg-emerald-600 hover:bg-emerald-700 rounded-lg md:rounded-xl disabled:opacity-50 shrink-0 transition"
              >
                {sending ? <Loader2 className="w-5 h-5 md:w-6 md:h-6 animate-spin" /> : <Send className="w-5 h-5 md:w-6 md:h-6" />}
              </button>
            </div>
            {errorMsg && <p className="text-red-400 text-xs md:text-sm text-center mt-2">{errorMsg}</p>}
            <p style={{ fontSize: 11, color: "rgba(255,255,255,0.2)", textAlign: "center", marginTop: 4 }}>
              {typeof navigator !== "undefined" && navigator.maxTouchPoints > 0
                ? "Press Send to submit · Enter inserts new line"
                : "Enter to send · Shift+Enter for new line"}
            </p>
          </div>
        </div>
      </main>

      {/* Code limit modal */}
      {showCodeLimit && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 rounded-2xl border border-red-500/40 shadow-2xl w-full max-w-md p-6">
            <div className="flex justify-between items-start mb-4">
              <span className="text-3xl">⚡</span>
              <button onClick={() => setShowCodeLimit(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <h3 className="text-xl font-bold text-white mb-2">Daily Coding Limit Reached</h3>
            <p className="text-slate-300 text-sm mb-2">
              You have used all {codeUsage?.limit} coding words for today.
            </p>
            {codeUsage?.reset_at && (
              <p className="text-cyan-400 text-sm mb-6">
                Resets at {new Date(codeUsage.reset_at).toLocaleString()}
              </p>
            )}
            <p className="text-slate-400 text-xs mb-6">You can still ask general questions — only coding and security analysis is limited.</p>
            <button
              onClick={async () => {
                try {
                  const r = await fetch(`${BACKEND_URL}/api/subscription/init`, {
                    method: "POST", headers: { Authorization: `Bearer ${token}` },
                  });
                  if (r.ok) { const j = await r.json(); window.location.href = j.authorization_url; }
                } catch {}
              }}
              className="w-full py-3 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 rounded-xl font-bold text-white transition mb-3"
            >
              Upgrade for Unlimited
            </button>
            <button onClick={() => setShowCodeLimit(false)} className="w-full text-slate-400 text-sm hover:text-white transition">
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Delete confirm modal */}
      {confirmDelete && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 rounded-2xl border border-red-500/40 shadow-2xl w-full max-w-sm p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-900/40 border border-red-500/40 flex items-center justify-center text-lg">🗑️</div>
              <div>
                <h3 className="font-bold text-white text-base">Delete Chat</h3>
                <p className="text-slate-400 text-sm mt-0.5">This cannot be undone</p>
              </div>
            </div>
            <p className="text-slate-300 text-sm mb-6">
              Delete <span className="text-white font-medium">"{confirmDelete.title}"</span>?
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setConfirmDelete(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-600 text-slate-300 hover:text-white hover:border-slate-500 transition text-sm font-medium"
              >
                Cancel
              </button>
              <button
                onClick={() => { deleteSession(confirmDelete.sid); setConfirmDelete(null); }}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white transition text-sm font-bold"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {showFeedback && (
        <FeedbackModal token={token} onClose={() => setShowFeedback(false)} />
      )}

      {/* Premium nag */}
      {showPremiumNag && subscription === "inactive" && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-3 md:p-4">
          <div className="bg-gradient-to-b from-slate-900 to-slate-950 rounded-2xl md:rounded-3xl border border-emerald-500/30 shadow-2xl shadow-emerald-500/20 w-full max-w-md p-5 md:p-8">
            <div className="flex justify-between items-start mb-4 md:mb-6">
              <Crown className="w-8 h-8 md:w-12 md:h-12 text-yellow-500" />
              <button onClick={() => setShowPremiumNag(false)} className="text-slate-400 hover:text-white transition">
                <X className="w-5 h-5 md:w-6 md:h-6" />
              </button>
            </div>
            <h3 className="text-xl md:text-2xl font-bold text-white mb-2 md:mb-4">Unlock RedAI Premium</h3>
            <p className="text-slate-300 text-sm md:text-base mb-6 md:mb-8 leading-relaxed">
              Get deep web search, image analysis, unlimited history, exploit databases, and advanced research.
            </p>
            <button
              onClick={async () => {
                try {
                  const r = await fetch(`${BACKEND_URL}/api/subscription/init`, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${token}` },
                  });
                  if (r.ok) {
                    const j = await r.json();
                    window.location.href = j.authorization_url;
                  }
                } catch {}
              }}
              className="w-full py-3 md:py-4 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 rounded-xl font-bold text-white text-base md:text-lg transition"
            >
              Upgrade Now
            </button>
            <button onClick={() => setShowPremiumNag(false)} className="w-full mt-3 text-slate-400 text-sm hover:text-white transition">
              Maybe later
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
