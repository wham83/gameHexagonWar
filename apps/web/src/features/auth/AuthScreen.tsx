import { FormEvent, useState } from "react";
import { apiPost } from "../../lib/apiClient";

export type AuthUser = { id: string; email: string | null; nickname: string };

export function AuthScreen({ onAuthenticated }: { onAuthenticated: (user: AuthUser) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("commander@hexagon.local");
  const [password, setPassword] = useState("command123");
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const user = await apiPost<AuthUser>(`/api/auth/${mode}`, { email, password, ...(mode === "register" ? { nickname } : {}) });
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-screen">
      <section className="auth-card">
        <div className="auth-brand"><span>H</span><div><strong>HEXAGON WAR</strong><small>Frontier Command Network</small></div></div>
        <p className="auth-kicker">SECURE COMMAND UPLINK</p>
        <h1>{mode === "login" ? "Return to the frontier" : "Establish your command"}</h1>
        <p>Your campaign is stored behind an encrypted, HttpOnly session.</p>
        <form onSubmit={submit}>
          {mode === "register" && <label>Commander name<input value={nickname} onChange={(event) => setNickname(event.target.value)} minLength={2} required /></label>}
          <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required /></label>
          <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "register" ? 8 : 1} required /></label>
          {error && <p className="form-error">{error}</p>}
          <button disabled={busy}>{busy ? "Connecting…" : mode === "login" ? "Enter command" : "Create commander"}</button>
        </form>
        <button className="auth-switch" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>
          {mode === "login" ? "Create a new commander" : "Use an existing account"}
        </button>
        {mode === "login" && <small className="seed-hint">Local seed: commander@hexagon.local / command123</small>}
      </section>
    </main>
  );
}
