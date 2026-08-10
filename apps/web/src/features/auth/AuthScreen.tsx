import { FormEvent, useEffect, useState } from "react";
import { apiPost } from "../../lib/apiClient";

export type AuthUser = { id: string; email: string | null; nickname: string };
type Mode = "login" | "register" | "forgot" | "reset";

export function AuthScreen({ onAuthenticated }: { onAuthenticated: (user: AuthUser) => void }) {
  const params = new URLSearchParams(window.location.search);
  const resetToken = params.get("reset");
  const verifyToken = params.get("verify");
  const [mode, setMode] = useState<Mode>(resetToken ? "reset" : "login");
  const [email, setEmail] = useState("commander@hexagon.local");
  const [password, setPassword] = useState("command123");
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(Boolean(verifyToken));

  function cleanUrl() {
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  useEffect(() => {
    if (!verifyToken) return;
    apiPost<void>("/api/auth/verify-email", { token: verifyToken })
      .then(() => { setNotice("Email verified. You can now enter command."); cleanUrl(); })
      .catch((err) => { setError(err instanceof Error ? err.message : "Verification failed"); cleanUrl(); })
      .finally(() => setBusy(false));
  // The URL token is intentionally handled once on first render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function switchMode(next: Mode) {
    setMode(next);
    setError("");
    setNotice("");
    if (next !== "reset") cleanUrl();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (mode === "forgot") {
        const result = await apiPost<{ message: string }>("/api/auth/request-password-reset", { email });
        setNotice(result.message);
      } else if (mode === "reset") {
        if (!resetToken) throw new Error("This password reset link is invalid or has expired");
        await apiPost<void>("/api/auth/reset-password", { token: resetToken, password });
        cleanUrl();
        setMode("login");
        setPassword("");
        setNotice("Password reset. Sign in with your new password.");
      } else {
        const user = await apiPost<AuthUser>(`/api/auth/${mode}`, { email, password, ...(mode === "register" ? { nickname } : {}) });
        onAuthenticated(user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  const heading = mode === "login" ? "Return to the frontier" : mode === "register" ? "Establish your command" : mode === "forgot" ? "Recover your command" : "Choose a new password";

  return (
    <main className="auth-screen">
      <section className="auth-card">
        <div className="auth-brand"><span>H</span><div><strong>HEXAGON WAR</strong><small>Frontier Command Network</small></div></div>
        <p className="auth-kicker">SECURE COMMAND UPLINK</p>
        <h1>{heading}</h1>
        <p>{mode === "forgot" ? "We will send a one-hour recovery link if this email has an account." : mode === "reset" ? "Your other signed-in devices will be disconnected." : "Your campaign is stored behind an encrypted, HttpOnly session."}</p>
        <form onSubmit={submit}>
          {mode === "register" && <label>Commander name<input value={nickname} onChange={(event) => setNickname(event.target.value)} minLength={2} required /></label>}
          {mode !== "reset" && <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required /></label>}
          {mode !== "forgot" && <label>{mode === "reset" ? "New password" : "Password"}<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "login" ? 1 : 8} required /></label>}
          {error && <p className="form-error">{error}</p>}
          {notice && <p className="form-notice">{notice}</p>}
          <button disabled={busy}>{busy ? "Connecting…" : mode === "login" ? "Enter command" : mode === "register" ? "Create commander" : mode === "forgot" ? "Send recovery link" : "Reset password"}</button>
        </form>
        {mode === "login" && <><button className="auth-switch" onClick={() => switchMode("register")}>Create a new commander</button><button className="auth-switch" onClick={() => switchMode("forgot")}>Forgot your password?</button><small className="seed-hint">Local seed: commander@hexagon.local / command123</small></>}
        {mode === "register" && <button className="auth-switch" onClick={() => switchMode("login")}>Use an existing account</button>}
        {mode === "forgot" && <button className="auth-switch" onClick={() => switchMode("login")}>Back to sign in</button>}
      </section>
    </main>
  );
}
