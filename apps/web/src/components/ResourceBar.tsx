import { useEffect, useState } from "react";
import { apiGet } from "../lib/apiClient";
import { formatNumber } from "../lib/format";

type ResourceState = {
  gold: number;
  iron: number;
  stone: number;
  food: number;
  crystal: number;
  reserves: Record<string, number>;
  stored: Record<string, number>;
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

function formatLiveResource(value: number) {
  if (!Number.isFinite(value)) return "0";
  return Math.abs(value % 1) < 0.01 ? formatNumber(value) : new Intl.NumberFormat("en", { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(value);
}

export function ResourceBar({ nickname, onLogout, onSecurity }: { nickname: string; onLogout: () => void; onSecurity: () => void }) {
  const [resources, setResources] = useState<ResourceState | null>(null);

  useEffect(() => {
    const load = () => apiGet<ResourceState>("/api/resources").then(setResources).catch(() => undefined);
    load();
    const id = window.setInterval(load, 15_000);
    window.addEventListener("game:resources-changed", load);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("game:resources-changed", load);
    };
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
          <strong>{nickname}</strong>
          <small>Active commander</small>
          <i><b style={{ width: "62%" }} /></i>
        </div>
      </div>
      <div className="resource-list">
        {resourceLabels.map((resource) => (
          <div className="resource-pill" key={resource}>
            <span><i>{resourceSymbols[resource]}</i>{resource}</span>
            <strong>{formatLiveResource(resources?.[resource] ?? 0)}</strong>
            <small>+{formatNumber(resources?.productionPerHour?.[resource] ?? 0)}/h · reserve {formatNumber(resources?.reserves?.[resource] ?? 0)}</small>
          </div>
        ))}
      </div>
      <div className="top-actions">
        <button aria-label="Account security" onClick={onSecurity}>⌁</button>
        <button aria-label="Log out" onClick={onLogout}>↪</button>
      </div>
    </header>
  );
}
