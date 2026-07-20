import { useEffect, useState } from "react";
import { apiGet, apiPost } from "../../lib/apiClient";
import { formatNumber } from "../../lib/format";
import { notifyGame } from "../../lib/gameFeedback";
import { CommandProgress, type GameCommand } from "../commands/CommandProgress";

type Research = { type: string; label: string; description: string; level: number; nextCost: Record<string, number>; durationSec: number };

export function ResearchPanel() {
  const [research, setResearch] = useState<Research[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [commands, setCommands] = useState<GameCommand[]>([]);
  const load = () => Promise.all([apiGet<Research[]>("/api/research"), apiGet<GameCommand[]>("/api/commands")])
    .then(([nextResearch, nextCommands]) => { setResearch(nextResearch); setCommands(nextCommands.filter((command) => command.status === "RUNNING")); })
    .catch(() => { setResearch([]); setCommands([]); });

  useEffect(() => { load(); }, []);

  async function start(type: string) {
    setBusy(true);
    setMessage("");
    try {
      const command = await apiPost<GameCommand>(`/api/research/${type}/start`);
      setCommands((current) => [...current.filter((item) => item.type !== "RESEARCH"), command]);
      window.dispatchEvent(new Event("game:resources-changed"));
      setMessage("Research project queued. Only one project can run at a time.");
      notifyGame("Research project queued. Only one project can run at a time.", "success");
    } catch (err) {
      const failure = err instanceof Error ? err.message : "Research could not be started";
      setMessage(failure);
      notifyGame(failure, "error");
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel-screen">
    <div className="section-title"><h1>Research</h1><p>Research creates durable economic, cargo, and combat advantages.</p></div>
    <div className="card-grid">
      {research.map((item) => <article className="game-card" key={item.type}>{(() => {
        const activeResearch = commands.find((command) => command.type === "RESEARCH" && command.payloadJson.researchType === item.type);
        return <>
        <div><h2>{item.label}</h2><p>Level {item.level}</p><small>{item.description}</small></div>
        <div className="cost-line">{Object.entries(item.nextCost).map(([resource, amount]) => <span key={resource}>{resource} {formatNumber(amount)}</span>)}</div>
        {activeResearch ? <CommandProgress command={activeResearch} label={`Researching level ${activeResearch.payloadJson.nextLevel ?? item.level + 1}`} onComplete={load} /> : <button disabled={busy || commands.some((command) => command.type === "RESEARCH")} onClick={() => start(item.type)}>Research · {item.durationSec}s</button>}
        </>;
      })()}</article>)}
    </div>
    {message && <p className={message.includes("could not") ? "form-error" : "panel-note"}>{message}</p>}
  </section>;
}
