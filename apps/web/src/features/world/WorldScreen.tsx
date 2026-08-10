import { useEffect, useMemo, useState } from "react";
import { PhaserGame } from "../../game/PhaserGame";
import { onGameEvent } from "../../game/events";
import { apiGet, apiPost } from "../../lib/apiClient";
import { notifyGame } from "../../lib/gameFeedback";
import { CommandProgress, type GameCommand } from "../commands/CommandProgress";
import { WorldScene } from "./WorldScene";
import type { Region } from "./types";

const resourceTypes = ["gold", "iron", "stone", "food", "crystal"];
const terrainTypes = ["plain", "ridge", "forest", "cavern", "ruins"];
const tradeResources = ["gold", "iron", "stone", "food", "crystal"] as const;
const unitTypes = ["infantry", "cavalry", "siege"] as const;
const specializationOptions = [
  { type: "extractor", label: "Extractor", description: "+50% native production / level", baseCost: { stone: 120, iron: 80, food: 60 }, durationSec: 60 },
  { type: "foundry", label: "Foundry", description: "-10% troop training time / level", baseCost: { iron: 150, stone: 100, food: 80 }, durationSec: 75 },
  { type: "tradeHub", label: "Trade hub", description: "+10% caravan return / level", baseCost: { gold: 100, stone: 90, food: 70 }, durationSec: 70 },
  { type: "fortress", label: "Fortress", description: "+30 sector defense / level", baseCost: { stone: 180, iron: 120, food: 90 }, durationSec: 90 },
] as const;

type Army = Record<(typeof unitTypes)[number], number> & { morale?: number; upkeepPerHour?: { food: number; gold: number } };
type Cargo = Record<(typeof tradeResources)[number], number> & { regionId: string; capacity: number; used: number };
type TradeContract = { id: string; title: string; description: string; offeredResource: (typeof tradeResources)[number]; rewardResource: (typeof tradeResources)[number]; minAmount: number; returnRate: number };
type Scenario = { regionId: string; title: string; owner: string; objective: string; reward: string; contracts: TradeContract[] };
type ScoutReport = { defensePower: number; garrisonPower: number; terrain: string; expiresAt: string };

function specializationQuote(option: typeof specializationOptions[number], nextLevel: number) {
  const multiplier = Math.pow(1.65, Math.max(0, nextLevel - 1));
  return {
    cost: Object.fromEntries(Object.entries(option.baseCost).map(([resource, amount]) => [resource, Math.ceil(amount * multiplier)])),
    durationSec: Math.ceil(option.durationSec * Math.pow(1.25, Math.max(0, nextLevel - 1))),
  };
}

function specializationEffect(type: string, level: number) {
  if (type === "extractor") return `+${level * 50}% native production`;
  if (type === "foundry") return `-${level * 10}% troop training time`;
  if (type === "tradeHub") return `+${level * 10}% caravan return`;
  if (type === "fortress") return `+${level * 30} sector defense`;
  return "No active effect";
}

function hexDistance(from: Pick<Region, "x" | "y">, to: Pick<Region, "x" | "y">) {
  const fromQ = from.x - (from.y - (from.y & 1)) / 2;
  const toQ = to.x - (to.y - (to.y & 1)) / 2;
  const fromS = -fromQ - from.y;
  const toS = -toQ - to.y;
  return (Math.abs(fromQ - toQ) + Math.abs(from.y - to.y) + Math.abs(fromS - toS)) / 2;
}

function createFallbackRegions(): Region[] {
  return Array.from({ length: 100 }, (_, index) => {
    const x = index % 10;
    const y = Math.floor(index / 10);
    const isCommandMine = x === 4 && y === 4;
    const mainResource = isCommandMine ? "iron" : resourceTypes[(x * 2 + y * 3) % resourceTypes.length];
    const owned = (x === 4 && y === 4) || (x === 5 && y === 4) || (x === 4 && y === 5);
    return {
      id: `demo-${x}-${y}`,
      name: isCommandMine ? "Iron Mine" : `${mainResource[0].toUpperCase()}${mainResource.slice(1)} Sector ${x}-${y}`,
      x,
      y,
      terrain: terrainTypes[(x + y) % terrainTypes.length],
      mainResource,
      baseProductionModifier: Math.abs(x - 4.5) + Math.abs(y - 4.5) < 3 ? 1.25 : 1.1,
      defensePower: 8 + ((x + y) % 6) * 5,
      tradeModifier: 1 + ((x * y) % 4) * 0.05,
      ownership: owned ? { userId: "demo-user", defenseLevel: 2, user: { nickname: "Commander" } } : null,
      isMine: owned,
      isSupplied: owned,
    };
  });
}

function normalizeRegions(regions: Region[]) {
  return regions.map((region) =>
    region.x === 4 && region.y === 4
      ? { ...region, name: "Iron Mine", mainResource: "iron", terrain: "mine" }
      : region,
  );
}

export function WorldScreen() {
  const initialRegions = useMemo(() => normalizeRegions(createFallbackRegions()), []);
  const [regions, setRegions] = useState<Region[]>(initialRegions);
  const [selected, setSelected] = useState<Region | null>(() => initialRegions.find((region) => region.x === 4 && region.y === 4) ?? initialRegions[0]);
  const [message, setMessage] = useState("");
  const [commandMode, setCommandMode] = useState<"combat" | "trade">("combat");
  const [army, setArmy] = useState({ infantry: 12, cavalry: 2, siege: 0 });
  const [availableArmy, setAvailableArmy] = useState<Army | null>(null);
  const [cargo, setCargo] = useState<Cargo[]>([]);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [cargoTransfer, setCargoTransfer] = useState({ resource: "iron" as (typeof tradeResources)[number], amount: 50 });
  const [trade, setTrade] = useState({ fromRegionId: "", resource: "iron", amount: 100 });
  const [submitting, setSubmitting] = useState(false);
  const [commands, setCommands] = useState<GameCommand[]>([]);
  const [garrisonMode, setGarrisonMode] = useState<"station" | "recall">("station");
  const [garrisonUnits, setGarrisonUnits] = useState<Army>({ infantry: 0, cavalry: 0, siege: 0 });
  const [scoutReport, setScoutReport] = useState<ScoutReport | null>(null);

  const refresh = () =>
    apiGet<Region[]>("/api/world/regions")
      .then((nextRegions) => {
        const normalizedRegions = normalizeRegions(nextRegions);
        setRegions(normalizedRegions);
        setSelected((current) => {
          if (current) {
            const same = normalizedRegions.find((region) => region.id === current.id);
            if (same) return same;
          }
          return normalizedRegions.find((region) => region.x === 4 && region.y === 4) ?? normalizedRegions[0] ?? null;
        });
      })
      .catch(() => {
        const fallback = normalizeRegions(createFallbackRegions());
        setRegions(fallback);
        setSelected(fallback.find((region) => region.x === 4 && region.y === 4) ?? fallback[0]);
      });

  const refreshArmy = () => apiGet<Army>("/api/commands/army").then(setAvailableArmy).catch(() => setAvailableArmy(null));
  const refreshCargo = () => apiGet<Cargo[]>("/api/world/cargo").then(setCargo).catch(() => setCargo([]));
  const refreshScenarios = () => apiGet<Scenario[]>("/api/world/scenarios").then(setScenarios).catch(() => setScenarios([]));
  const refreshCommands = () => apiGet<GameCommand[]>("/api/commands").then((nextCommands) => setCommands(nextCommands.filter((command) => command.status === "RUNNING"))).catch(() => setCommands([]));

  useEffect(() => {
    refresh();
    refreshArmy();
    refreshCargo();
    refreshScenarios();
    refreshCommands();
    return onGameEvent<Region>("region:selected", setSelected);
  }, []);

  useEffect(() => {
    if (!selected || selected.isMine) { setScoutReport(null); return; }
    apiGet<ScoutReport | null>(`/api/world/regions/${selected.id}/scout`).then(setScoutReport).catch(() => setScoutReport(null));
  }, [selected?.id, selected?.isMine]);

  const scene = useMemo(() => new WorldScene(regions, selected?.id), [regions, selected?.id]);
  const ownedRegions = regions.filter((region) => region.isMine);
  const claimOrigin = selected ? ownedRegions.find((region) => region.isSupplied && hexDistance(region, selected) === 1) : undefined;
  const isFoundingSector = ownedRegions.length === 0;
  const attackPower = army.infantry * 10 + army.cavalry * 20 + army.siege * 50;
  const ownGarrisonPower = (selected?.ownership?.garrisonInfantry ?? 0) * 10 + (selected?.ownership?.garrisonCavalry ?? 0) * 20 + (selected?.ownership?.garrisonSiege ?? 0) * 50;
  const estimatedDefense = (selected?.defensePower ?? 0) + (selected?.ownership?.defenseLevel ?? 0) * 20 + (selected?.isMine ? ownGarrisonPower : scoutReport?.garrisonPower ?? 0);
  const selectedCargo = cargo.find((item) => item.regionId === selected?.id);
  const nextDefenseLevel = (selected?.ownership?.defenseLevel ?? 0) + 1;
  const defenseCost = { stone: 80 * nextDefenseLevel, iron: 50 * nextDefenseLevel };
  const selectedScenario = scenarios.find((scenario) => scenario.regionId === selected?.id);
  const selectedContract = selectedScenario?.contracts.find((contract) => contract.offeredResource === trade.resource);
  const quotedReturn = selectedContract ? Math.floor(trade.amount * selectedContract.returnRate) : 0;
  const specialization = selected?.ownership?.specialization ?? null;
  const specializationLevel = selected?.ownership?.specializationLevel ?? 0;
  const fortressBonus = specialization === "fortress" ? specializationLevel * 30 : 0;
  const activeDefense = commands.find((command) => command.type === "UPGRADE_DEFENSE" && command.payloadJson.regionId === selected?.id);
  const activeSpecialization = commands.find((command) => command.type === "DEVELOP_SPECIALIZATION" && command.payloadJson.regionId === selected?.id);
  const activeGarrison = commands.find((command) => command.type === "GARRISON_TROOPS" && command.payloadJson.regionId === selected?.id);
  const activeScout = commands.find((command) => command.type === "SCOUT_REGION" && command.payloadJson.regionId === selected?.id);
  const activeSpecializationOption = specializationOptions.find((option) => option.type === specialization);
  const activeSpecializationQuote = activeSpecializationOption ? specializationQuote(activeSpecializationOption, specializationLevel + 1) : null;

  useEffect(() => {
    if (!trade.fromRegionId && ownedRegions[0]) setTrade((current) => ({ ...current, fromRegionId: ownedRegions[0].id }));
  }, [regions, trade.fromRegionId]);

  useEffect(() => {
    if (!selectedScenario?.contracts.length) return;
    setTrade((current) => selectedScenario.contracts.some((contract) => contract.offeredResource === current.resource) ? current : { ...current, resource: selectedScenario.contracts[0].offeredResource });
  }, [selectedScenario?.regionId]);

  async function runCommand<T>(action: () => Promise<T>, success: string) {
    setSubmitting(true);
    setMessage("");
    try {
      const result = await action();
      setMessage(success);
      notifyGame(success, "success");
      return result;
    } catch (err) {
      const failure = err instanceof Error ? err.message : "Command failed";
      setMessage(failure);
      notifyGame(failure, "error");
      return undefined;
    } finally {
      setSubmitting(false);
    }
  }

  async function claim() {
    if (!selected) return;
    await runCommand(() => apiPost(`/api/world/regions/${selected.id}/claim`), "Claim command queued · ETA 30s");
  }

  async function attack() {
    if (!selected) return;
    await runCommand(async () => {
      const command = await apiPost<{ payloadJson: { travelSeconds?: number } }>("/api/commands/attack-region", { regionId: selected.id, ...army });
      await refreshArmy();
      return command;
    }, "Attack deployed · arrival time set by route distance");
  }

  async function sendTrade() {
    if (!selected) return;
    await runCommand(() => apiPost("/api/commands/trade-send", { ...trade, toRegionId: selected.id }), `Contract caravan dispatched · projected return ${quotedReturn} ${selectedContract?.rewardResource ?? "cargo"}`);
  }

  async function moveCargo(direction: "deposit" | "withdraw") {
    if (!selected) return;
    await runCommand(async () => {
      await apiPost(`/api/world/regions/${selected.id}/cargo`, { ...cargoTransfer, direction });
      await refreshCargo();
      window.dispatchEvent(new Event("game:resources-changed"));
    }, direction === "deposit" ? "Cargo transferred into sector storage." : "Cargo withdrawn to command reserves.");
  }

  async function upgradeDefense() {
    if (!selected) return;
    const command = await runCommand(async () => {
      const result = await apiPost<GameCommand>(`/api/world/regions/${selected.id}/defense/upgrade`);
      await refreshCargo();
      return result;
    }, "Defense upgrade queued. Sector cargo was committed to construction.");
    if (command) setCommands((current) => [...current.filter((item) => !(item.type === "UPGRADE_DEFENSE" && item.payloadJson.regionId === selected.id)), command]);
  }

  async function developSpecialization(type: typeof specializationOptions[number]["type"]) {
    if (!selected) return;
    const command = await runCommand(async () => {
      const result = await apiPost<GameCommand>(`/api/world/regions/${selected.id}/specialization`, { specialization: type });
      await refreshCargo();
      return result;
    }, `${specializationOptions.find((option) => option.type === type)?.label} development queued.`);
    if (command) setCommands((current) => [...current.filter((item) => !(item.type === "DEVELOP_SPECIALIZATION" && item.payloadJson.regionId === selected.id)), command]);
  }

  async function toggleAutoHaul(enabled: boolean) {
    if (!selected) return;
    await runCommand(async () => {
      await apiPost(`/api/world/regions/${selected.id}/auto-haul`, { enabled });
      await refresh();
      await refreshCargo();
      window.dispatchEvent(new Event("game:resources-changed"));
    }, enabled ? "Auto-haul activated. Surplus is recovered once sector storage reaches 80%." : "Auto-haul paused for this sector.");
  }

  async function scout() {
    if (!selected) return;
    const command = await runCommand(() => apiPost<GameCommand>(`/api/world/regions/${selected.id}/scout`), "Scouts dispatched · 5 gold committed.");
    if (command) setCommands((current) => [...current.filter((item) => !(item.type === "SCOUT_REGION" && item.payloadJson.regionId === selected.id)), command]);
  }

  async function manageGarrison() {
    if (!selected) return;
    const command = await runCommand(async () => {
      const result = await apiPost<GameCommand>(`/api/world/regions/${selected.id}/garrison`, { mode: garrisonMode, ...garrisonUnits });
      await refreshArmy();
      return result;
    }, garrisonMode === "station" ? "Garrison dispatched to the sector." : "Garrison recalled to the field army.");
    if (command) setCommands((current) => [...current.filter((item) => !(item.type === "GARRISON_TROOPS" && item.payloadJson.regionId === selected.id)), command]);
  }

  return (
    <div className="screen-grid">
      <section className="canvas-panel">
        <PhaserGame scene={scene} sceneKey={`world-${regions.length}-${selected?.id ?? "none"}`} />
      </section>
      <aside className="side-panel">
        <div className="detail-hero">
          <div className={`resource-gem ${selected?.mainResource ?? "crystal"}`} />
          <div>
            <h2>{selected?.name ?? "Iron Mine"}</h2>
            <p>{selected ? `Level ${selected.ownership ? selected.ownership.defenseLevel + 7 : 1} ${selected.terrain} sector` : "Select a region"}</p>
          </div>
        </div>
        {selected ? (
          <>
            <div className={`preview-frame world-preview ${selected.mainResource}`}>
              <div className="mine-complex">
                <i />
                <b />
                <em />
                <strong />
              </div>
              <span>{selected.mainResource} outpost</span>
            </div>
            {selectedScenario && <div className="scenario-card"><strong>{selectedScenario.title}</strong><span>{selectedScenario.owner}</span><p>{selectedScenario.objective}</p><small>{selectedScenario.reward}</small>{selectedScenario.contracts.map((contract) => <em key={contract.id}>{contract.title}: {contract.minAmount}+ {contract.offeredResource} → ×{contract.returnRate} {contract.rewardResource}</em>)}</div>}
            <h2>Sector data</h2>
            <div className="stat-list">
              <div className="stat-row"><span>Primary resource</span><strong>{selected.mainResource}</strong></div>
              <div className="stat-row"><span>Defense</span><strong>{selected.defensePower}{selected.ownership ? ` + ${selected.ownership.defenseLevel * 20 + fortressBonus}` : ""}</strong></div>
              <div className="stat-row"><span>Owner</span><strong>{selected.ownership?.user?.nickname ?? "Empty"}</strong></div>
              <div className="stat-row"><span>Production bonus</span><strong>+{Math.round((selected.baseProductionModifier - 1) * 100)}%</strong></div>
              <div className="stat-row"><span>Trade modifier</span><strong>×{selected.tradeModifier.toFixed(2)}</strong></div>
              {selected.isMine && <div className="stat-row"><span>Supply line</span><strong className={selected.isSupplied ? "supply-online" : "supply-offline"}>{selected.isSupplied ? "Connected" : "Disconnected"}</strong></div>}
            </div>
            {selected.isMine && <section className="command-console">
              <strong>Sector cargo</strong>
              <div className="trade-quote"><span>Storage used</span><strong>{selectedCargo ? `${selectedCargo.used} / ${selectedCargo.capacity}` : "loading…"}</strong><span>{cargoTransfer.resource} on hand</span><strong>{selectedCargo?.[cargoTransfer.resource] ?? 0}</strong></div>
              <div className="trade-grid"><label>Resource<select value={cargoTransfer.resource} onChange={(event) => setCargoTransfer({ ...cargoTransfer, resource: event.target.value as typeof cargoTransfer.resource })}>{tradeResources.map((resource) => <option key={resource}>{resource}</option>)}</select></label><label>Amount<input type="number" min="1" value={cargoTransfer.amount} onChange={(event) => setCargoTransfer({ ...cargoTransfer, amount: Math.max(1, Number(event.target.value)) })} /></label></div>
              <div className="action-row"><button disabled={submitting} onClick={() => moveCargo("deposit")}>Store cargo</button><button className="secondary" disabled={submitting || cargoTransfer.amount > (selectedCargo?.[cargoTransfer.resource] ?? 0)} onClick={() => moveCargo("withdraw")}>Withdraw</button></div>
              <label className="auto-haul-toggle"><input type="checkbox" checked={selected.ownership?.autoHaulEnabled ?? false} disabled={submitting} onChange={(event) => toggleAutoHaul(event.target.checked)} /><span><strong>Auto-haul surplus</strong><small>Requires Logistics I. At 80% storage, 25% capacity of native cargo returns to command reserves.</small></span></label>
              {activeDefense ? <CommandProgress command={activeDefense} label={`Reinforcing defense to level ${activeDefense.payloadJson.nextLevel ?? nextDefenseLevel}`} onComplete={() => { refresh(); refreshCargo(); refreshCommands(); }} /> : <button disabled={submitting || (selectedCargo?.stone ?? 0) < defenseCost.stone || (selectedCargo?.iron ?? 0) < defenseCost.iron} onClick={upgradeDefense}>Reinforce defense · {defenseCost.stone} stone / {defenseCost.iron} iron</button>}
            </section>}
            {selected.isMine && <section className="garrison-panel"><div><strong>Sector garrison</strong><small>{selected.ownership?.garrisonInfantry ?? 0} infantry · {selected.ownership?.garrisonCavalry ?? 0} cavalry · {selected.ownership?.garrisonSiege ?? 0} siege · +{ownGarrisonPower} defense</small></div>{activeGarrison ? <CommandProgress command={activeGarrison} label={`${activeGarrison.payloadJson.mode === "station" ? "Stationing" : "Recalling"} garrison`} onComplete={() => { refresh(); refreshArmy(); refreshCommands(); }} /> : <><div className="command-tabs"><button className={garrisonMode === "station" ? "active" : ""} onClick={() => setGarrisonMode("station")}>Station</button><button className={garrisonMode === "recall" ? "active" : ""} onClick={() => setGarrisonMode("recall")}>Recall</button></div><div className="unit-grid">{unitTypes.map((unit) => { const max = garrisonMode === "station" ? availableArmy?.[unit] ?? 0 : selected.ownership?.[`garrison${unit[0].toUpperCase()}${unit.slice(1)}` as "garrisonInfantry" | "garrisonCavalry" | "garrisonSiege"] ?? 0; return <label key={unit}>{unit}<small>{garrisonMode === "station" ? `field ${max}` : `stationed ${max}`}</small><input type="number" min="0" max={max} value={garrisonUnits[unit]} onChange={(event) => setGarrisonUnits({ ...garrisonUnits, [unit]: Math.min(max, Math.max(0, Number(event.target.value))) })} /></label>; })}</div><button disabled={submitting || garrisonUnits.infantry + garrisonUnits.cavalry + garrisonUnits.siege <= 0} onClick={manageGarrison}>{garrisonMode === "station" ? "Station troops · 20s" : "Recall troops · 12s"}</button></>}</section>}
            {selected.isMine && <section className="specialization-panel">
              <div><strong>Sector specialization</strong><small>One permanent development path per sector. Upgrade the chosen path to deepen its role.</small></div>
              {activeSpecialization ? <CommandProgress command={activeSpecialization} label={`Developing ${specializationOptions.find((option) => option.type === activeSpecialization.payloadJson.specialization)?.label ?? "specialization"} · level ${activeSpecialization.payloadJson.nextLevel ?? specializationLevel + 1}`} onComplete={() => { refresh(); refreshCargo(); refreshCommands(); }} /> : specialization ? <div className="specialization-current"><div><strong>{activeSpecializationOption?.label ?? specialization} · Lv. {specializationLevel}</strong><small>{specializationEffect(specialization, specializationLevel)} now · next: {Object.entries(activeSpecializationQuote?.cost ?? {}).map(([resource, amount]) => `${resource} ${amount}`).join(" · ")} · {activeSpecializationQuote?.durationSec}s</small></div><button disabled={submitting || Object.entries(activeSpecializationQuote?.cost ?? {}).some(([resource, amount]) => Number(selectedCargo?.[resource as (typeof tradeResources)[number]] ?? 0) < Number(amount))} onClick={() => developSpecialization(specialization as typeof specializationOptions[number]["type"])}>Upgrade specialization</button></div> : <div className="specialization-grid">{specializationOptions.map((option) => { const quote = specializationQuote(option, 1); const canAfford = Object.entries(quote.cost).every(([resource, amount]) => Number(selectedCargo?.[resource as (typeof tradeResources)[number]] ?? 0) >= Number(amount)); return <button key={option.type} disabled={submitting || !canAfford} onClick={() => developSpecialization(option.type)}><strong>{option.label}</strong><small>{option.description}</small><em>{Object.entries(quote.cost).map(([resource, amount]) => `${resource} ${amount}`).join(" · ")} · {quote.durationSec}s</em></button>; })}</div>}
            </section>}
            {!selected.ownership && <div className="action-row"><button disabled={submitting || (!isFoundingSector && !claimOrigin)} onClick={claim}>{isFoundingSector ? "Establish command sector" : "Claim sector · 20 G / 50 I / 35 F"}</button><button className="secondary" onClick={refresh}>Refresh</button>{!isFoundingSector && !claimOrigin && <small className="panel-note">Claims must border one of your supplied sectors.</small>}</div>}
            {selected.ownership && !selected.isMine && <section className="scout-panel">{activeScout ? <CommandProgress command={activeScout} label="Scouts surveying the sector" onComplete={() => { refreshCommands(); apiGet<ScoutReport | null>(`/api/world/regions/${selected.id}/scout`).then(setScoutReport).catch(() => setScoutReport(null)); }} /> : scoutReport ? <div><strong>Scout report</strong><small>Defense {scoutReport.defensePower} · garrison +{scoutReport.garrisonPower} · {scoutReport.terrain} terrain</small><em>Intel expires {new Date(scoutReport.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</em></div> : <div><strong>Unknown garrison</strong><small>Dispatch scouts for 5 gold to reveal stationed troops for one hour.</small><button disabled={submitting} onClick={scout}>Scout sector</button></div>}</section>}
            {selected.ownership && (
              <section className="command-console">
                <div className="command-tabs">
                  {!selected.isMine && <button className={commandMode === "combat" ? "active" : ""} onClick={() => setCommandMode("combat")}>Combat</button>}
                  <button className={commandMode === "trade" || selected.isMine ? "active" : ""} onClick={() => setCommandMode("trade")}>Trade</button>
                </div>
                {commandMode === "combat" && !selected.isMine ? (
                  <>
                    <div className="power-preview"><span>Attack power<strong>{attackPower}</strong></span><i>vs</i><span>Est. defense<strong>{estimatedDefense + fortressBonus}</strong></span></div>
                    <small className="panel-note">Morale {availableArmy?.morale ?? "—"}% · upkeep {availableArmy?.upkeepPerHour ? `${availableArmy.upkeepPerHour.food.toFixed(1)} food / ${availableArmy.upkeepPerHour.gold.toFixed(1)} gold per hour` : "—"}. Infantry counters cavalry, cavalry counters siege, and siege counters infantry.</small>
                    <div className="unit-grid">
                      {unitTypes.map((unit) => <label key={unit}>{unit} <small>available {availableArmy?.[unit] ?? "—"}</small><input type="number" min="0" max={availableArmy?.[unit]} value={army[unit]} onChange={(event) => setArmy({ ...army, [unit]: Math.min(availableArmy?.[unit] ?? 0, Math.max(0, Number(event.target.value))) })} /></label>)}
                    </div>
                    <button disabled={submitting || attackPower <= 0 || !availableArmy || unitTypes.some((unit) => army[unit] > availableArmy[unit])} onClick={attack}>Deploy forces</button>
                  </>
                ) : (
                  <>
                    <label>Departure<select value={trade.fromRegionId} onChange={(event) => setTrade({ ...trade, fromRegionId: event.target.value })}>{ownedRegions.map((region) => <option value={region.id} key={region.id}>{region.name}</option>)}</select></label>
                    <div className="trade-grid"><label>Resource<select value={trade.resource} onChange={(event) => setTrade({ ...trade, resource: event.target.value })}>{tradeResources.map((resource) => <option key={resource}>{resource}</option>)}</select></label><label>Amount<input type="number" min="1" value={trade.amount} onChange={(event) => setTrade({ ...trade, amount: Math.max(1, Number(event.target.value)) })} /></label></div>
                    {selectedContract ? <><div className="trade-quote"><span>{selectedContract.title}</span><strong>{selectedContract.minAmount}+ {selectedContract.offeredResource}</strong><span>Projected return</span><strong>{quotedReturn} {selectedContract.rewardResource}</strong></div><button disabled={submitting || !trade.fromRegionId || trade.amount < selectedContract.minAmount} onClick={sendTrade}>Fulfill contract</button></> : <small className="panel-note">This destination has no contract for {trade.resource}. Select a listed contract resource.</small>}
                  </>
                )}
              </section>
            )}
            {message && <p className="panel-note">{message}</p>}
          </>
        ) : (
          <>
            <div className="preview-frame world-preview">
              <div className="mine-complex">
                <i />
                <b />
                <em />
                <strong />
              </div>
              <span>ready</span>
            </div>
            <p className="panel-note">Click a hex tile to inspect its bonus and issue commands.</p>
          </>
        )}
      </aside>
    </div>
  );
}
