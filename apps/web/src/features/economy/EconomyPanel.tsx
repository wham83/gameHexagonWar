import { useEffect, useMemo, useState } from "react";
import { apiGet, apiPost } from "../../lib/apiClient";
import { formatNumber } from "../../lib/format";
import { notifyGame } from "../../lib/gameFeedback";

type SectorCargo = {
  regionId: string;
  regionName: string;
  mainResource: string;
  defenseLevel: number;
  specialization?: string | null;
  specializationLevel?: number;
  autoHaulEnabled: boolean;
  isSupplied: boolean;
  productionPerHour: number;
  capacity: number;
  used: number;
};

type Resources = { stored: Record<string, number>; productionPerHour: Record<string, number> };

export function EconomyPanel() {
  const [sectors, setSectors] = useState<SectorCargo[]>([]);
  const [resources, setResources] = useState<Resources | null>(null);
  const [busyRegionId, setBusyRegionId] = useState<string | null>(null);

  const load = () => Promise.all([apiGet<SectorCargo[]>("/api/world/cargo"), apiGet<Resources>("/api/resources")])
    .then(([nextSectors, nextResources]) => { setSectors(nextSectors); setResources(nextResources); })
    .catch(() => { setSectors([]); setResources(null); });

  useEffect(() => { load(); }, []);

  const totals = useMemo(() => ({
    capacity: sectors.reduce((sum, sector) => sum + sector.capacity, 0),
    used: sectors.reduce((sum, sector) => sum + sector.used, 0),
    autoHaul: sectors.filter((sector) => sector.autoHaulEnabled).length,
  }), [sectors]);

  async function toggleAutoHaul(sector: SectorCargo) {
    setBusyRegionId(sector.regionId);
    try {
      await apiPost(`/api/world/regions/${sector.regionId}/auto-haul`, { enabled: !sector.autoHaulEnabled });
      await load();
      window.dispatchEvent(new Event("game:resources-changed"));
      notifyGame(!sector.autoHaulEnabled ? "Auto-haul enabled." : "Auto-haul paused.", "success");
    } catch (err) {
      notifyGame(err instanceof Error ? err.message : "Auto-haul could not be updated", "error");
    } finally {
      setBusyRegionId(null);
    }
  }

  return <section className="panel-screen economy-screen">
    <div className="section-title"><h1>Economy command</h1><p>Monitor sector storage, supply routes, and production pressure before a stockpile blocks growth.</p></div>
    <div className="economy-summary">
      <article><span>Owned sectors</span><strong>{sectors.length}</strong><small>{totals.autoHaul} auto-haul routes active</small></article>
      <article><span>Storage load</span><strong>{formatNumber(totals.used)} / {formatNumber(totals.capacity)}</strong><small>{totals.capacity ? `${Math.round((totals.used / totals.capacity) * 100)}% utilized` : "—"}</small></article>
      <article><span>Stored cargo</span><strong>{formatNumber(Object.values(resources?.stored ?? {}).reduce((sum, value) => sum + value, 0))}</strong><small>Across all owned sectors</small></article>
    </div>
    <section className="resource-doctrine">
      <div><strong>Food</strong><small>Army and garrison rations</small></div>
      <div><strong>Gold</strong><small>Wages, market fees, and contracts</small></div>
      <div><strong>Iron</strong><small>Troop training and expansion claims</small></div>
      <div><strong>Stone</strong><small>Defenses, storage, and fortifications</small></div>
      <div><strong>Crystal</strong><small>Research and Quartermaster contracts</small></div>
    </section>
    <div className="sector-economy-list">
      {sectors.map((sector) => {
        const fill = sector.capacity ? Math.min(100, (sector.used / sector.capacity) * 100) : 0;
        return <article className={`sector-economy-card ${fill >= 80 ? "near-full" : ""}`} key={sector.regionId}>
          <div className="sector-economy-heading"><div><span className={`resource-gem ${sector.mainResource}`} /><div><strong>{sector.regionName}</strong><small>{sector.mainResource} · +{formatNumber(sector.productionPerHour)}/h · defense {sector.defenseLevel} · {sector.isSupplied ? "supplied" : "supply cut"}</small></div></div><em>{sector.specialization ? `${sector.specialization} Lv.${sector.specializationLevel}` : "General"}</em></div>
          <div className="storage-meter"><div><span>Storage load</span><strong>{formatNumber(sector.used)} / {formatNumber(sector.capacity)}</strong></div><i><b style={{ width: `${fill}%` }} /></i></div>
          <div className="sector-economy-footer"><small>{fill >= 80 ? "Near capacity: enable a supply route or move cargo." : `${Math.round(100 - fill)}% free storage remains.`}</small><button className={sector.autoHaulEnabled ? "secondary" : ""} disabled={busyRegionId === sector.regionId} onClick={() => toggleAutoHaul(sector)}>{sector.autoHaulEnabled ? "Pause auto-haul" : "Enable auto-haul"}</button></div>
        </article>;
      })}
      {sectors.length === 0 && <p className="panel-note">Claim a sector to begin a local economy.</p>}
    </div>
  </section>;
}
