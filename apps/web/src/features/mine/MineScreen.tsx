import { useEffect, useState } from "react";
import { PhaserGame } from "../../game/PhaserGame";
import { apiGet, apiPost } from "../../lib/apiClient";
import { formatNumber } from "../../lib/format";
import { notifyGame } from "../../lib/gameFeedback";
import { CommandProgress, type GameCommand } from "../commands/CommandProgress";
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

const workerResources = ["iron", "stone", "food", "gold", "crystal"];

export function MineScreen() {
  const [state, setState] = useState<MineState | null>(fallbackMineState);
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const [commands, setCommands] = useState<GameCommand[]>([]);
  const [busyWorkerId, setBusyWorkerId] = useState<string | null>(null);

  const load = () => Promise.all([apiGet<MineState>("/api/mine/state"), apiGet<GameCommand[]>("/api/commands")])
    .then(([nextState, nextCommands]) => {
      setState(nextState);
      setAssignments(Object.fromEntries(nextState.workers.map((worker) => [worker.id, worker.assignedResource])));
      setCommands(nextCommands.filter((command) => command.status === "RUNNING"));
    })
    .catch(() => setState(fallbackMineState));

  useEffect(() => {
    load();
  }, []);

  async function assign(workerId: string) {
    const resource = assignments[workerId];
    if (!resource) return;
    setBusyWorkerId(workerId);
    try {
      await apiPost(`/api/mine/workers/${workerId}/assign`, { resource });
      await load();
      window.dispatchEvent(new Event("game:resources-changed"));
      notifyGame(`Worker reassigned to ${resource}.`, "success");
    } catch (err) {
      notifyGame(err instanceof Error ? err.message : "Worker could not be reassigned", "error");
    } finally {
      setBusyWorkerId(null);
    }
  }

  async function upgrade(workerId: string) {
    setBusyWorkerId(workerId);
    try {
      const command = await apiPost<GameCommand>(`/api/mine/workers/${workerId}/upgrade`);
      setCommands((current) => [...current.filter((item) => !(item.type === "UPGRADE_WORKER" && item.payloadJson.workerId === workerId)), command]);
      window.dispatchEvent(new Event("game:resources-changed"));
      notifyGame("Worker training queued.", "success");
    } catch (err) {
      notifyGame(err instanceof Error ? err.message : "Worker training could not be queued", "error");
    } finally {
      setBusyWorkerId(null);
    }
  }

  const sceneKey = `mine-${(state?.workers ?? []).map((worker) => `${worker.id}-${worker.assignedResource}-${worker.level}`).join("_")}`;

  return (
    <div className="screen-grid">
      <section className="canvas-panel">
        <PhaserGame scene={new MineScene(state ?? undefined)} sceneKey={sceneKey} />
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
          <span>+{formatNumber(state?.productionPerHour?.iron ?? 0)} iron / h</span>
        </div>
        <h2>Mine Crew</h2>
        <div className="stat-list">
          {(state?.workers ?? []).map((worker) => {
            const training = commands.find((command) => command.type === "UPGRADE_WORKER" && command.payloadJson.workerId === worker.id);
            return <article className="worker-card" key={worker.id}>
              <div className="worker-card-header"><div><strong>{worker.name} · Lv. {worker.level}</strong><small>{worker.grade} · power {worker.miningPower}</small></div><em>{worker.assignedResource}</em></div>
              {training ? <CommandProgress command={training} label={`Training ${worker.name} · level ${training.payloadJson.nextLevel ?? worker.level + 1}`} onComplete={load} /> : <>
                <label>Assignment<select value={assignments[worker.id] ?? worker.assignedResource} onChange={(event) => setAssignments((current) => ({ ...current, [worker.id]: event.target.value }))}>{workerResources.map((resource) => <option key={resource}>{resource}</option>)}</select></label>
                <div className="worker-actions"><button className="secondary" disabled={busyWorkerId === worker.id || (assignments[worker.id] ?? worker.assignedResource) === worker.assignedResource} onClick={() => assign(worker.id)}>Reassign</button><button disabled={busyWorkerId === worker.id} onClick={() => upgrade(worker.id)}>Train · {worker.upgradeDurationSec ?? 30}s</button></div>
                <small className="worker-cost">Next level: {Object.entries(worker.nextUpgradeCost ?? {}).map(([resource, amount]) => `${resource} ${formatNumber(amount)}`).join(" · ") || "loading…"}</small>
              </>}
            </article>;
          })}
        </div>
        <h2>Production forecast</h2>
        <div className="stat-list">
          {workerResources.map((resource) => <div className="stat-row" key={resource}><span>{resource}</span><strong>+{formatNumber(state?.productionPerHour?.[resource] ?? 0)} / h</strong></div>)}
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
