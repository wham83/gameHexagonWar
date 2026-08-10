import { useEffect, useState } from "react";
import { apiGet } from "../../lib/apiClient";
import { CommandProgress, type GameCommand } from "./CommandProgress";

type Command = GameCommand;

const commandLabels: Record<string, string> = {
  BUILDING_UPGRADE: "Building upgrade",
  CLAIM_EMPTY_REGION: "Territory claim",
  ATTACK_REGION: "Combat deployment",
  TRADE_SEND: "Trade caravan",
  TRAIN_UNITS: "Unit training",
  RESEARCH: "Research project",
  UPGRADE_DEFENSE: "Defense upgrade",
  DEVELOP_SPECIALIZATION: "Sector development",
  UPGRADE_WORKER: "Worker training",
  GARRISON_TROOPS: "Garrison movement",
  SCOUT_REGION: "Frontier scouting",
};

function commandSummary(command: Command) {
  const payload = command.payloadJson;
  if (command.type === "ATTACK_REGION") return `${payload.infantry ?? 0} infantry · ${payload.cavalry ?? 0} cavalry · ${payload.siege ?? 0} siege`;
  if (command.type === "TRADE_SEND") return `${payload.contractTitle ?? "Caravan"}: ${payload.amount} ${payload.resource} → ${payload.quotedReturn} ${payload.rewardResource ?? "cargo"}`;
  if (command.type === "BUILDING_UPGRADE") return `${payload.buildingType} · level ${payload.nextLevel}`;
  if (command.type === "TRAIN_UNITS") {
    const units = payload.units as Record<string, unknown> | undefined;
    return `${units?.infantry ?? 0} infantry · ${units?.cavalry ?? 0} cavalry · ${units?.siege ?? 0} siege`;
  }
  if (command.type === "RESEARCH") return `${payload.researchType} · level ${payload.nextLevel}`;
  if (command.type === "UPGRADE_DEFENSE") return `Sector defense · level ${payload.nextLevel}`;
  if (command.type === "DEVELOP_SPECIALIZATION") return `${payload.specialization} · level ${payload.nextLevel}`;
  if (command.type === "UPGRADE_WORKER") return `${payload.workerName ?? "Worker"} · level ${payload.nextLevel}`;
  if (command.type === "GARRISON_TROOPS") {
    const units = payload.units as Record<string, unknown> | undefined;
    return `${payload.mode} · ${units?.infantry ?? 0} infantry · ${units?.cavalry ?? 0} cavalry · ${units?.siege ?? 0} siege`;
  }
  if (command.type === "SCOUT_REGION") return `${payload.distance ?? "?"} hexes · reconnaissance`;
  return `Sector ${String(payload.regionId ?? "pending")}`;
}

export function CommandPanel() {
  const [commands, setCommands] = useState<Command[]>([]);

  const load = () => apiGet<Command[]>("/api/commands").then(setCommands).catch(() => setCommands([]));

  useEffect(() => {
    load();
    const id = window.setInterval(load, 3000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <section className="panel-screen">
      <div className="section-title">
        <h1>Commands</h1>
        <p>Orders resolve automatically on the server.</p>
      </div>
      <div className="command-list">
        {commands.map((command) => (
          <article className="command-row" key={command.id}>
            <div>
              <strong>{commandLabels[command.type] ?? command.type}</strong>
              <span>{commandSummary(command)}</span>
              {command.error && <small className="form-error">{command.error}</small>}
            </div>
            <em className={command.status.toLowerCase()}>{command.status}</em>
            <time>{command.status === "RUNNING" ? <CommandProgress command={command} label="" onComplete={load} /> : "done"}</time>
          </article>
        ))}
      </div>
    </section>
  );
}
