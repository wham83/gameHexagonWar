import { useState } from "react";
import { BottomNav, type ViewKey } from "../components/BottomNav";
import { ResourceBar } from "../components/ResourceBar";
import { BuildingPanel } from "../features/buildings/BuildingPanel";
import { CommandPanel } from "../features/commands/CommandPanel";
import { MineScreen } from "../features/mine/MineScreen";
import { BattleReportList } from "../features/reports/BattleReportList";
import { WorldScreen } from "../features/world/WorldScreen";

const objectives = [
  { label: "Upgrade Mine to Lv. 3", progress: "1 / 3", tone: "teal" },
  { label: "Claim two border sectors", progress: "1 / 2", tone: "gold" },
  { label: "Win first skirmish", progress: "0 / 1", tone: "violet" },
];

const feed = [
  { title: "Crystal vein detected", time: "2m ago", symbol: "C" },
  { title: "Mine upgrade queued", time: "6m ago", symbol: "M" },
  { title: "Scout report received", time: "12m ago", symbol: "S" },
  { title: "Barracks crews idle", time: "18m ago", symbol: "B" },
];

export function App() {
  const [view, setView] = useState<ViewKey>("world");

  return (
    <main className="app-shell">
      <ResourceBar />
      <div className="content-shell">
        <aside className="left-rail">
          <section className="hud-panel">
            <div className="panel-heading">
              <h2>Objectives</h2>
              <span>View All</span>
            </div>
            <div className="objective-list">
              {objectives.map((objective) => (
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
              {feed.map((item) => (
                <div className="feed-item" key={item.title}>
                  <span>{item.symbol}</span>
                  <div>
                    <strong>{item.title}</strong>
                    <small>{item.time}</small>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </aside>
        <div className="primary-stage">
          {view === "mine" && <MineScreen />}
          {view === "world" && <WorldScreen />}
          {view === "buildings" && <BuildingPanel />}
          {view === "commands" && <CommandPanel />}
          {view === "reports" && <BattleReportList />}
        </div>
      </div>
      <BottomNav active={view} onChange={setView} />
    </main>
  );
}
