import { useEffect, useState } from "react";
import { apiGet } from "../../lib/apiClient";

type BattleReport = {
  id: string;
  regionId: string;
  result: string;
  payloadJson: Record<string, unknown>;
  createdAt: string;
};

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
              <strong>{report.result}</strong>
              <span>Region {report.regionId}</span>
            </div>
            <time>{new Date(report.createdAt).toLocaleString()}</time>
          </article>
        ))}
      </div>
    </section>
  );
}
