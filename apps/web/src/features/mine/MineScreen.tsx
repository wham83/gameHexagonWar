import { useEffect, useState } from "react";
import { PhaserGame } from "../../game/PhaserGame";
import { apiGet } from "../../lib/apiClient";
import { MineScene } from "./MineScene";
import type { MineState } from "./types";

const fallbackMineState: MineState = {
  workers: [
    { id: "worker-a", name: "Mina", level: 1, grade: "COMMON", miningPower: 2, assignedResource: "iron" },
    { id: "worker-b", name: "Brann", level: 1, grade: "COMMON", miningPower: 1, assignedResource: "stone" },
    { id: "worker-c", name: "Lyra", level: 1, grade: "COMMON", miningPower: 1, assignedResource: "crystal" },
  ],
  nodes: [
    { id: "node_iron", resource: "iron", x: 610, y: 210 },
    { id: "node_stone", resource: "stone", x: 720, y: 390 },
    { id: "node_crystal", resource: "crystal", x: 500, y: 440 },
  ],
};

export function MineScreen() {
  const [state, setState] = useState<MineState | null>(fallbackMineState);

  useEffect(() => {
    apiGet<MineState>("/api/mine/state").then(setState).catch(() => setState(fallbackMineState));
  }, []);

  return (
    <div className="screen-grid">
      <section className="canvas-panel">
        <PhaserGame scene={new MineScene(state ?? undefined)} sceneKey={`mine-${state?.workers.length ?? 0}`} />
      </section>
      <aside className="side-panel">
        <div className="detail-hero">
          <div className="resource-gem iron" />
          <div>
            <h2>Iron Mine</h2>
            <p>Level 1 operation</p>
          </div>
        </div>
        <div className="preview-frame mine-preview">
          <span>+210 / h</span>
        </div>
        <h2>Mine Crew</h2>
        <div className="stat-list">
          {(state?.workers ?? []).map((worker) => (
            <div className="stat-row" key={worker.id}>
              <span>{worker.name}</span>
              <strong>{worker.assignedResource} x{worker.miningPower}</strong>
            </div>
          ))}
        </div>
        <h2>Nodes</h2>
        <div className="chip-row">
          {(state?.nodes ?? []).map((node) => (
            <span className="chip" key={node.id}>{node.resource}</span>
          ))}
        </div>
      </aside>
    </div>
  );
}
