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
