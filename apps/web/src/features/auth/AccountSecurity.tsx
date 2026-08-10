import { useEffect, useState } from "react";
import { apiDelete, apiGet, apiPost } from "../../lib/apiClient";

type Session = { id: string; createdAt: string; lastSeenAt: string; expiresAt: string; userAgent: string | null; ipAddress: string | null; current: boolean };

export function AccountSecurity({ onClose }: { onClose: () => void }) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => apiGet<Session[]>("/api/auth/sessions").then(setSessions).catch((err) => setError(err instanceof Error ? err.message : "Could not load sessions"));
  useEffect(() => { load(); }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(""); setNotice("");
    try { await action(); } catch (err) { setError(err instanceof Error ? err.message : "Account action failed"); } finally { setBusy(false); }
  }

  return <div className="security-backdrop" role="dialog" aria-modal="true" aria-labelledby="security-title">
    <section className="security-card">
      <div><p className="auth-kicker">ACCOUNT SECURITY</p><h2 id="security-title">Devices & verification</h2><p>Review active devices and secure your command access.</p></div>
      {error && <p className="form-error">{error}</p>}
      {notice && <p className="form-notice">{notice}</p>}
      <div className="security-actions">
        <button disabled={busy} onClick={() => run(async () => { const result = await apiPost<{ message: string }>("/api/auth/resend-verification"); setNotice(result.message); })}>Resend verification email</button>
        <button className="secondary" disabled={busy} onClick={() => run(async () => { const result = await apiPost<{ revoked: number }>("/api/auth/sessions/revoke-others"); setNotice(`${result.revoked} other device${result.revoked === 1 ? "" : "s"} signed out.`); await load(); })}>Sign out other devices</button>
      </div>
      <div className="session-list">
        {sessions.map((session) => <article key={session.id} className="session-row">
          <div><strong>{session.current ? "This device" : "Signed-in device"}</strong><small>{session.userAgent || "Unknown browser"} · {session.ipAddress || "Unknown network"}</small><small>Last active {new Date(session.lastSeenAt).toLocaleString()}</small></div>
          {!session.current && <button className="secondary" disabled={busy} onClick={() => run(async () => { await apiDelete<void>(`/api/auth/sessions/${session.id}`); setNotice("Device signed out."); await load(); })}>Sign out</button>}
        </article>)}
        {!sessions.length && <p className="security-empty">No active sessions found.</p>}
      </div>
      <button className="auth-switch" onClick={onClose}>Close</button>
    </section>
  </div>;
}
