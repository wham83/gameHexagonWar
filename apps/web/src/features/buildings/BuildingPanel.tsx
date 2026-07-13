import { useEffect, useState } from "react";
import { apiGet, apiPost } from "../../lib/apiClient";
import { formatNumber } from "../../lib/format";

type Building = {
  id: string;
  type: string;
  label: string;
  level: number;
  nextCost: Record<string, number>;
  durationSec: number;
};

export function BuildingPanel() {
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [message, setMessage] = useState("");

  const load = () => apiGet<Building[]>("/api/buildings").then(setBuildings).catch(() => setBuildings([]));

  useEffect(() => {
    load();
  }, []);

  async function upgrade(type: string) {
    await apiPost(`/api/buildings/${type}/upgrade`);
    setMessage(`${type} upgrade queued.`);
    await load();
  }

  return (
    <section className="panel-screen">
      <div className="section-title">
        <h1>Buildings</h1>
        <p>Upgrade infrastructure to raise production and unlock future systems.</p>
      </div>
      <div className="card-grid">
        {buildings.map((building) => (
          <article className="game-card" key={building.id}>
            <div>
              <h2>{building.label}</h2>
              <p>Level {building.level}</p>
            </div>
            <div className="cost-line">
              {Object.entries(building.nextCost).map(([resource, amount]) => (
                <span key={resource}>{resource} {formatNumber(amount)}</span>
              ))}
            </div>
            <button onClick={() => upgrade(building.type)}>Upgrade {building.durationSec}s</button>
          </article>
        ))}
      </div>
      {message && <p className="panel-note">{message}</p>}
    </section>
  );
}
