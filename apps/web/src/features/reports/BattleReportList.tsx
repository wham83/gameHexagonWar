import { useEffect, useState } from "react";
import { apiGet } from "../../lib/apiClient";

type BattleReport = {
  id: string;
  regionId: string;
  result: string;
  payloadJson: Record<string, unknown>;
  createdAt: string;
};

function formatArmy(value: unknown) {
  if (!value || typeof value !== "object") return "—";
  const army = value as Record<string, unknown>;
  return `${army.infantry ?? 0} infantry · ${army.cavalry ?? 0} cavalry · ${army.siege ?? 0} siege`;
}

function formatLoot(value: unknown) {
  if (!value || typeof value !== "object") return "";
  const loot = value as Record<string, unknown>;
  const items = ["gold", "iron", "stone", "food", "crystal"].filter((resource) => Number(loot[resource] ?? 0) > 0).map((resource) => `${loot[resource]} ${resource}`);
  return items.length ? items.join(" · ") : "No cargo recovered";
}

function formatCounterEffects(value: unknown) {
  if (!value || typeof value !== "object") return "No counter bonus";
  const effects = value as { attacker?: Record<string, unknown>; defender?: Record<string, unknown> };
  const formatSide = (side?: Record<string, unknown>) => ["infantry", "cavalry", "siege"].map((unit) => `${unit[0].toUpperCase()} +${side?.[unit] ?? 0}%`).join(" · ");
  return `Counters — attacker ${formatSide(effects.attacker)} / defender ${formatSide(effects.defender)}`;
}

function formatMorale(value: unknown) {
  if (!value || typeof value !== "object") return "Morale data unavailable";
  const morale = value as Record<string, unknown>;
  return `Morale — attacker ${morale.attacker ?? "—"}% / defender ${morale.defender ?? "—"}%`;
}

export function BattleReportList() {
  const [reports, setReports] = useState<BattleReport[]>([]);

  useEffect(() => {
    apiGet<BattleReport[]>("/api/reports/battles").then(setReports).catch(() => setReports([]));
  }, []);

  return (
    <section className="panel-screen">
      <div className="section-title">
        <h1>Battle Reports</h1>
        <p>Resolved attacks produce a durable combat report.</p>
      </div>
      <div className="command-list">
        {reports.map((report) => (
          <article className="command-row" key={report.id}>
            <div>
              <strong>{report.result === "ATTACKER_WIN" ? "Victory" : "Defeat"}</strong>
              <span>Attack {String(report.payloadJson.attackPower ?? "—")} vs defense {String(report.payloadJson.defensePower ?? "—")}</span>
              <small>Deployed: {formatArmy(report.payloadJson.deployed)} · Losses: {formatArmy(report.payloadJson.casualties)}</small>
              <small>Defender losses: {formatArmy(report.payloadJson.defenderCasualties)} · Loot: {formatLoot(report.payloadJson.loot)}</small>
              <small>{formatCounterEffects(report.payloadJson.counterEffects)}</small>
              <small>{formatMorale(report.payloadJson.morale)}</small>
              <small>{String(report.payloadJson.terrain ?? "unknown")} terrain · {String(report.payloadJson.distance ?? "—")} hexes travelled · enemy garrison {String(report.payloadJson.garrisonPower ?? 0)}</small>
            </div>
            <em className={report.result === "ATTACKER_WIN" ? "completed" : "failed"}>{report.result === "ATTACKER_WIN" ? "CAPTURED" : "HELD"}</em>
            <time>{new Date(report.createdAt).toLocaleString()}</time>
          </article>
        ))}
      </div>
    </section>
  );
}
