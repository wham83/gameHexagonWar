import { useEffect, useState } from "react";
import { apiGet } from "../lib/apiClient";
import { formatNumber } from "../lib/format";

type ResourceState = {
  gold: number;
  iron: number;
  stone: number;
  food: number;
  crystal: number;
  productionPerHour: Record<string, number>;
};

const resourceLabels = ["gold", "iron", "stone", "food", "crystal"] as const;
const resourceSymbols: Record<(typeof resourceLabels)[number], string> = {
  gold: "G",
  iron: "I",
  stone: "S",
  food: "F",
  crystal: "C",
};

export function ResourceBar() {
  const [resources, setResources] = useState<ResourceState | null>(null);

  useEffect(() => {
    const load = () => apiGet<ResourceState>("/api/resources").then(setResources).catch(() => undefined);
    load();
    const id = window.setInterval(load, 15_000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <header className="resource-bar">
      <div className="brand">
        <span className="brand-mark">H</span>
        <div>
          <strong>Hexagon War</strong>
          <small>Resource Command</small>
        </div>
      </div>
      <div className="commander-card">
        <span className="crest">CL</span>
        <div>
          <strong>Command Lord</strong>
          <small>Level 24</small>
          <i><b style={{ width: "62%" }} /></i>
        </div>
      </div>
      <div className="resource-list">
        {resourceLabels.map((resource) => (
          <div className="resource-pill" key={resource}>
            <span><i>{resourceSymbols[resource]}</i>{resource}</span>
            <strong>{formatNumber(resources?.[resource] ?? 0)}</strong>
            <small>+{formatNumber(resources?.productionPerHour?.[resource] ?? 0)}/h</small>
          </div>
        ))}
      </div>
      <div className="top-actions">
        <button aria-label="Notifications">3</button>
        <button aria-label="Settings">S</button>
      </div>
    </header>
  );
}
