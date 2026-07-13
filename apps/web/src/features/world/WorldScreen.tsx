import { useEffect, useMemo, useState } from "react";
import { PhaserGame } from "../../game/PhaserGame";
import { onGameEvent } from "../../game/events";
import { apiGet, apiPost } from "../../lib/apiClient";
import { WorldScene } from "./WorldScene";
import type { Region } from "./types";

const resourceTypes = ["gold", "iron", "stone", "food", "crystal"];
const terrainTypes = ["plain", "ridge", "forest", "cavern", "ruins"];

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

  useEffect(() => {
    refresh();
    return onGameEvent<Region>("region:selected", setSelected);
  }, []);

  const scene = useMemo(() => new WorldScene(regions, selected?.id), [regions, selected?.id]);

  async function claim() {
    if (!selected) return;
    await apiPost(`/api/world/regions/${selected.id}/claim`);
    setMessage("Claim command queued.");
  }

  async function attack() {
    if (!selected) return;
    await apiPost("/api/commands/attack-region", { regionId: selected.id, infantry: 12, cavalry: 2, siege: 0 });
    setMessage("Attack command queued.");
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
            <div className="health-line">
              <span>Health</span>
              <i><b style={{ width: selected.ownership ? "100%" : "58%" }} /></i>
              <strong>{selected.ownership ? "900 / 900" : "410 / 700"}</strong>
            </div>
            <h2>Production</h2>
            <div className="stat-list">
              <div className="stat-row"><span>{selected.mainResource}</span><strong>+{selected.defensePower * 7}/h</strong></div>
              <div className="stat-row"><span>Storage</span><strong>{selected.defensePower * 80} / 10,000</strong></div>
              <div className="stat-row"><span>Workers</span><strong>{selected.ownership ? "21 / 25" : "0 / 12"}</strong></div>
              <div className="stat-row"><span>Owner</span><strong>{selected.ownership?.user?.nickname ?? "Empty"}</strong></div>
              <div className="stat-row"><span>Production</span><strong>+{Math.round((selected.baseProductionModifier - 1) * 100)}%</strong></div>
            </div>
            <div className="upgrade-box">
              <strong>Upgrades</strong>
              <span>Next: Level {(selected.ownership?.defenseLevel ?? 1) + 8}</span>
              <small>Increases {selected.mainResource} production</small>
              <div><em>01:35:00</em><b>4.5K</b></div>
            </div>
            <div className="action-row">
              {!selected.ownership ? <button onClick={claim}>Claim</button> : <button onClick={attack}>Attack</button>}
              <button className="secondary" onClick={refresh}>Refresh</button>
            </div>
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
