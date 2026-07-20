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

const MineScreen = lazy(() => import("../features/mine/MineScreen").then((module) => ({ default: module.MineScreen })));
const WorldScreen = lazy(() => import("../features/world/WorldScreen").then((module) => ({ default: module.WorldScreen })));

type Overview = {
  objectives: { label: string; progress: string; tone: "teal" | "gold" | "violet" }[];
  feed: { title: string; detail: string; time: string; symbol: string }[];
};

export function App() {
  const [view, setView] = useState<ViewKey>("world");
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined);
  const [overview, setOverview] = useState<Overview>({ objectives: [], feed: [] });

  useEffect(() => {
    apiGet<AuthUser>("/api/auth/me").then(setUser).catch(() => setUser(null));
  }, []);

  useEffect(() => {
    if (!user) return;
    const load = () => apiGet<Overview>("/api/overview").then(setOverview).catch(() => undefined);
    load();
    const id = window.setInterval(load, 10_000);
    return () => window.clearInterval(id);
  }, [user]);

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
      <ResourceBar nickname={user.nickname} onLogout={logout} />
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
                    <small>{objective.progress}</small>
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
