import { lazy, Suspense, useEffect, useState } from "react";
import { BottomNav, type ViewKey } from "../components/BottomNav";
import { ResourceBar } from "../components/ResourceBar";
import { BuildingPanel } from "../features/buildings/BuildingPanel";
import { CommandPanel } from "../features/commands/CommandPanel";
import { BattleReportList } from "../features/reports/BattleReportList";
import { AuthScreen, type AuthUser } from "../features/auth/AuthScreen";
import { apiGet, apiPost } from "../lib/apiClient";
import { PwaStatus } from "../components/PwaStatus";
import { MarketPanel } from "../features/market/MarketPanel";
import { ResearchPanel } from "../features/research/ResearchPanel";
import { GameNotifications } from "../components/GameNotifications";
import { EconomyPanel } from "../features/economy/EconomyPanel";
import { AccountSecurity } from "../features/auth/AccountSecurity";

const MineScreen = lazy(() => import("../features/mine/MineScreen").then((module) => ({ default: module.MineScreen })));
const WorldScreen = lazy(() => import("../features/world/WorldScreen").then((module) => ({ default: module.WorldScreen })));

type Overview = {
  objectives: { stage: string; label: string; progress: string; tone: "teal" | "gold" | "violet"; rewardLabel: string; complete: boolean; claimed: boolean; unlocked: boolean }[];
  feed: { title: string; detail: string; time: string; symbol: string }[];
};

export function App() {
  const [view, setView] = useState<ViewKey>("world");
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined);
  const [overview, setOverview] = useState<Overview>({ objectives: [], feed: [] });
  const [securityOpen, setSecurityOpen] = useState(false);

  const loadOverview = () => apiGet<Overview>("/api/overview").then(setOverview).catch(() => undefined);

  useEffect(() => {
    apiGet<AuthUser>("/api/auth/me").then(setUser).catch(() => setUser(null));
  }, []);

  useEffect(() => {
    if (!user) return;
    loadOverview();
    const id = window.setInterval(loadOverview, 10_000);
    return () => window.clearInterval(id);
  }, [user]);

  async function claimCampaignReward(stage: string) {
    await apiPost(`/api/overview/campaign/${stage}/claim`);
    await loadOverview();
    window.dispatchEvent(new Event("game:resources-changed"));
  }

  if (user === undefined) return <main className="auth-screen"><div className="auth-loading">Connecting to command network…</div></main>;
  if (!user) return <AuthScreen onAuthenticated={setUser} />;

  async function logout() {
    await apiPost<void>("/api/auth/logout");
    setUser(null);
  }

  return (
    <main className="app-shell">
      <PwaStatus />
      <GameNotifications />
      <ResourceBar nickname={user.nickname} onLogout={logout} onSecurity={() => setSecurityOpen(true)} />
      {securityOpen && <AccountSecurity onClose={() => setSecurityOpen(false)} />}
      <div className="content-shell">
        <aside className="left-rail">
          <section className="hud-panel">
            <div className="panel-heading">
              <h2>Objectives</h2>
              <span>View All</span>
            </div>
            <div className="objective-list">
              {overview.objectives.map((objective) => (
                <div className={`objective-item ${objective.tone}`} key={objective.label}>
                  <span className="objective-icon">{objective.tone[0].toUpperCase()}</span>
                  <div>
                    <strong>{objective.label}</strong>
                    <small>{objective.progress} · reward: {objective.rewardLabel}</small>
                    {objective.complete && !objective.claimed && objective.unlocked && <button className="objective-claim" onClick={() => claimCampaignReward(objective.stage)}>Claim reward</button>}
                    {objective.claimed && <small className="objective-claimed">Reward claimed</small>}
                    {!objective.unlocked && <small className="objective-locked">Complete the prior campaign step</small>}
                  </div>
                </div>
              ))}
            </div>
          </section>
          <section className="hud-panel">
            <div className="panel-heading">
              <h2>Activity Feed</h2>
              <span>Reports</span>
            </div>
            <div className="feed-list">
              {overview.feed.map((item) => (
                <div className="feed-item" key={item.title}>
                  <span>{item.symbol}</span>
                  <div>
                    <strong>{item.title}</strong>
                    <small>{item.detail} · {new Date(item.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</small>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </aside>
        <div className="primary-stage">
          <Suspense fallback={<div className="stage-loading">Loading tactical view…</div>}>
            {view === "mine" && <MineScreen />}
            {view === "world" && <WorldScreen />}
          </Suspense>
          {view === "buildings" && <BuildingPanel />}
          {view === "research" && <ResearchPanel />}
          {view === "market" && <MarketPanel />}
          {view === "commands" && <CommandPanel />}
          {view === "reports" && <BattleReportList />}
          {view === "economy" && <EconomyPanel />}
        </div>
      </div>
      <BottomNav active={view} onChange={setView} />
    </main>
  );
}
