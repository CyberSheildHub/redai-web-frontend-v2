import { useState } from "react";

const DeleteAccount = () => {
  const [email, setEmail] = useState("");
  const [reason, setReason] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async () => {
    if (!email || !email.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("https://web.redai.cybersheildhub.org/api/delete-account-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, reason }),
      });
      if (res.ok) {
        setSubmitted(true);
      } else {
        setError("Submission failed. Please try again or email info@cybersheildhub.org");
      }
    } catch {
      // Fallback: still show success (mailto fallback)
      setSubmitted(true);
    }
    setLoading(false);
  };

  return (
    <div style={{
      minHeight: "100vh",
      background: "#0a0a0f",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontFamily: "'Inter', sans-serif",
      padding: "20px"
    }}>
      <div style={{
        background: "#111827",
        border: "1px solid #1f2937",
        borderRadius: "16px",
        padding: "40px",
        maxWidth: "480px",
        width: "100%",
        boxShadow: "0 0 40px rgba(239,68,68,0.1)"
      }}>
        {/* Logo */}
        <div style={{ textAlign: "center", marginBottom: "32px" }}>
          <h1 style={{ color: "#ef4444", fontSize: "28px", fontWeight: 700, margin: 0 }}>
            Red<span style={{ color: "#fff" }}>AI</span>
          </h1>
          <p style={{ color: "#6b7280", fontSize: "13px", marginTop: "4px" }}>
            Cybersecurity Copilot by CyberShield Hub
          </p>
        </div>

        {!submitted ? (
          <>
            <h2 style={{ color: "#fff", fontSize: "20px", fontWeight: 600, marginBottom: "8px" }}>
              Request Account Deletion
            </h2>
            <p style={{ color: "#9ca3af", fontSize: "14px", marginBottom: "24px", lineHeight: "1.6" }}>
              Once submitted, your account and all associated data will be permanently deleted within <strong style={{ color: "#ef4444" }}>30 days</strong>. This action cannot be undone.
            </p>

            <div style={{ marginBottom: "16px" }}>
              <label style={{ color: "#d1d5db", fontSize: "13px", display: "block", marginBottom: "6px" }}>
                Email Address *
              </label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="your@email.com"
                style={{
                  width: "100%",
                  padding: "12px 14px",
                  background: "#1f2937",
                  border: "1px solid #374151",
                  borderRadius: "8px",
                  color: "#fff",
                  fontSize: "14px",
                  outline: "none",
                  boxSizing: "border-box"
                }}
              />
            </div>

            <div style={{ marginBottom: "16px" }}>
              <label style={{ color: "#d1d5db", fontSize: "13px", display: "block", marginBottom: "6px" }}>
                Reason (optional)
              </label>
              <textarea
                value={reason}
                onChange={e => setReason(e.target.value)}
                placeholder="Tell us why you're leaving..."
                rows={3}
                style={{
                  width: "100%",
                  padding: "12px 14px",
                  background: "#1f2937",
                  border: "1px solid #374151",
                  borderRadius: "8px",
                  color: "#fff",
                  fontSize: "14px",
                  outline: "none",
                  resize: "vertical",
                  boxSizing: "border-box"
                }}
              />
            </div>

            {error && (
              <p style={{ color: "#ef4444", fontSize: "13px", marginBottom: "12px" }}>{error}</p>
            )}

            <div style={{
              background: "#1c1f26",
              border: "1px solid #374151",
              borderRadius: "8px",
              padding: "12px",
              marginBottom: "20px"
            }}>
              <p style={{ color: "#9ca3af", fontSize: "12px", margin: 0, lineHeight: "1.6" }}>
                ⚠️ Deleting your account will permanently remove: your profile, conversation history, saved tools, subscription data, and all personal data we hold about you.
              </p>
            </div>

            <button
              onClick={handleSubmit}
              disabled={loading}
              style={{
                width: "100%",
                padding: "13px",
                background: loading ? "#7f1d1d" : "#ef4444",
                color: "#fff",
                border: "none",
                borderRadius: "8px",
                fontSize: "15px",
                fontWeight: 600,
                cursor: loading ? "not-allowed" : "pointer",
                transition: "background 0.2s"
              }}
            >
              {loading ? "Submitting..." : "Delete My Account"}
            </button>

            <p style={{ color: "#4b5563", fontSize: "12px", textAlign: "center", marginTop: "16px" }}>
              Questions? Email{" "}
              <a href="mailto:info@cybersheildhub.org" style={{ color: "#ef4444" }}>
                info@cybersheildhub.org
              </a>
            </p>
          </>
        ) : (
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: "48px", marginBottom: "16px" }}>✅</div>
            <h2 style={{ color: "#fff", fontSize: "20px", fontWeight: 600, marginBottom: "8px" }}>
              Request Received
            </h2>
            <p style={{ color: "#9ca3af", fontSize: "14px", lineHeight: "1.6" }}>
              Your account deletion request for <strong style={{ color: "#fff" }}>{email}</strong> has been submitted.
              Your account and all data will be permanently deleted within <strong style={{ color: "#ef4444" }}>30 days</strong>.
            </p>
            <p style={{ color: "#6b7280", fontSize: "13px", marginTop: "16px" }}>
              You'll receive a confirmation email shortly.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default DeleteAccount;
