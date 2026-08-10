import { useEffect, useState } from "react";
import { apiGet, apiPost } from "../../lib/apiClient";
import { formatNumber } from "../../lib/format";
import { notifyGame } from "../../lib/gameFeedback";
import { CommandProgress, type GameCommand } from "../commands/CommandProgress";

type Building = {
  id: string;
  type: string;
  label: string;
  level: number;
  nextCost: Record<string, number>;
  durationSec: number;
};

type ArmyUnits = { infantry: number; cavalry: number; siege: number };
type Army = ArmyUnits & { morale?: number; upkeepPerHour?: { food: number; gold: number } };
type TrainingInfo = { barracksLevel: number; foundryLevel: number; perOrderLimit: number; unitCosts: Record<keyof ArmyUnits, Record<string, number>> };

export function BuildingPanel() {
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [message, setMessage] = useState("");
  const [army, setArmy] = useState<Army | null>(null);
  const [recruits, setRecruits] = useState<ArmyUnits>({ infantry: 5, cavalry: 0, siege: 0 });
  const [trainingInfo, setTrainingInfo] = useState<TrainingInfo | null>(null);
  const [commands, setCommands] = useState<GameCommand[]>([]);

  const load = () => Promise.all([apiGet<Building[]>("/api/buildings"), apiGet<GameCommand[]>("/api/commands")])
    .then(([nextBuildings, nextCommands]) => { setBuildings(nextBuildings); setCommands(nextCommands.filter((command) => command.status === "RUNNING")); })
    .catch(() => { setBuildings([]); setCommands([]); });
  const loadArmy = () => apiGet<Army>("/api/commands/army").then(setArmy).catch(() => setArmy(null));
  const loadTrainingInfo = () => apiGet<TrainingInfo>("/api/commands/army/training-info").then(setTrainingInfo).catch(() => setTrainingInfo(null));

  useEffect(() => {
    load();
    loadArmy();
    loadTrainingInfo();
  }, []);

  const trainingCost = (Object.keys(recruits) as (keyof ArmyUnits)[]).reduce<Record<string, number>>((total, unit) => {
    for (const [resource, amount] of Object.entries(trainingInfo?.unitCosts[unit] ?? {})) total[resource] = (total[resource] ?? 0) + amount * recruits[unit];
    return total;
  }, {});
  const trainingWorkload = recruits.infantry + recruits.cavalry * 2 + recruits.siege * 4;
  const trainingDuration = Math.max(12, Math.ceil((12 + trainingWorkload * 3) * Math.max(0.45, 1 - ((trainingInfo?.barracksLevel ?? 1) - 1) * 0.08 - (trainingInfo?.foundryLevel ?? 0) * 0.1)));

  async function upgrade(type: string) {
    try {
      const command = await apiPost<GameCommand>(`/api/buildings/${type}/upgrade`);
      setCommands((current) => [...current.filter((item) => !(item.type === "BUILDING_UPGRADE" && item.payloadJson.buildingType === type)), command]);
      window.dispatchEvent(new Event("game:resources-changed"));
      setMessage(`${type} upgrade queued.`);
      notifyGame(`${type} upgrade queued.`, "success");
    } catch (err) {
      const failure = err instanceof Error ? err.message : "Upgrade could not be queued";
      setMessage(failure);
      notifyGame(failure, "error");
    }
  }

  async function train() {
    try {
      const command = await apiPost<GameCommand>("/api/commands/army/train", recruits);
      setCommands((current) => [...current.filter((item) => item.type !== "TRAIN_UNITS"), command]);
      window.dispatchEvent(new Event("game:resources-changed"));
      setMessage("Unit training queued. Troops join the army when the order completes.");
      notifyGame("Unit training queued. Troops join the army when the order completes.", "success");
    } catch (err) {
      const failure = err instanceof Error ? err.message : "Training could not be queued";
      setMessage(failure);
      notifyGame(failure, "error");
    }
  }

  return (
    <section className="panel-screen">
      <div className="section-title">
        <h1>Buildings</h1>
        <p>Upgrade infrastructure to raise production and unlock future systems.</p>
      </div>
      <div className="card-grid">
        {buildings.map((building) => (
          <article className="game-card" key={building.id}>{(() => {
            const activeUpgrade = commands.find((command) => command.type === "BUILDING_UPGRADE" && command.payloadJson.buildingType === building.type);
            return <>
            <div>
              <h2>{building.label}</h2>
              <p>Level {building.level}</p>
              {building.type === "warehouse" && <small>+{formatNumber(building.level * 1_000)} capacity in every owned sector</small>}
              {building.type === "mine" && <small>+{building.level * 15}% base production in every owned sector</small>}
            </div>
            <div className="cost-line">
              {Object.entries(building.nextCost).map(([resource, amount]) => (
                <span key={resource}>{resource} {formatNumber(amount)}</span>
              ))}
            </div>
            {activeUpgrade ? <CommandProgress command={activeUpgrade} label={`Upgrading to level ${activeUpgrade.payloadJson.nextLevel ?? building.level + 1}`} onComplete={load} /> : <button onClick={() => upgrade(building.type)}>Upgrade {building.durationSec}s</button>}
            </>;
          })()}</article>
        ))}
      </div>
      <section className="training-panel">
        <div>
          <h2>Barracks training</h2>
          <p>Current army: {army ? `${army.infantry} infantry · ${army.cavalry} cavalry · ${army.siege} siege · morale ${army.morale ?? 100}%` : "loading…"}</p>
          {army?.upkeepPerHour && <small>Hourly upkeep: {army.upkeepPerHour.food.toFixed(1)} food · {army.upkeepPerHour.gold.toFixed(1)} gold, including stationed garrisons.</small>}
          <small>Level {trainingInfo?.barracksLevel ?? "—"} barracks · foundry bonus {trainingInfo?.foundryLevel ? `-${trainingInfo.foundryLevel * 10}%` : "—"} · max {trainingInfo?.perOrderLimit ?? "—"} units per order.</small>
        </div>
        <div className="unit-grid">
          {(["infantry", "cavalry", "siege"] as const).map((unit) => <label key={unit}>{unit}<input type="number" min="0" value={recruits[unit]} onChange={(event) => setRecruits({ ...recruits, [unit]: Math.max(0, Number(event.target.value)) })} /></label>)}
        </div>
        <div className="training-quote"><span>Estimated time<strong>{trainingDuration}s</strong></span><span>Cost<strong>{Object.entries(trainingCost).map(([resource, amount]) => `${resource} ${formatNumber(amount)}`).join(" · ") || "—"}</strong></span></div>
        {commands.find((command) => command.type === "TRAIN_UNITS") ? <CommandProgress command={commands.find((command) => command.type === "TRAIN_UNITS")!} label="Training troops" onComplete={() => { load(); loadArmy(); }} /> : <button onClick={train} disabled={recruits.infantry + recruits.cavalry + recruits.siege <= 0 || recruits.infantry + recruits.cavalry + recruits.siege > (trainingInfo?.perOrderLimit ?? 0)}>Queue training</button>}
      </section>
      {message && <p className="panel-note">{message}</p>}
    </section>
  );
}
