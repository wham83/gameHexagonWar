import { useEffect, useState } from "react";
import { apiGet, apiPost } from "../../lib/apiClient";
import { formatCountdown } from "../../lib/format";

type Command = {
  id: string;
  type: string;
  status: string;
  finishesAt: string;
  payloadJson: Record<string, unknown>;
};

export function CommandPanel() {
  const [commands, setCommands] = useState<Command[]>([]);

  const load = () => apiGet<Command[]>("/api/commands").then(setCommands).catch(() => setCommands([]));

  useEffect(() => {
    load();
    const id = window.setInterval(load, 3000);
    return () => window.clearInterval(id);
  }, []);

  async function processDue() {
    await apiPost("/api/commands/process-due");
    await load();
  }

  return (
    <section className="panel-screen">
      <div className="section-title">
        <h1>Commands</h1>
        <button onClick={processDue}>Process Due</button>
      </div>
      <div className="command-list">
        {commands.map((command) => (
          <article className="command-row" key={command.id}>
            <div>
              <strong>{command.type}</strong>
              <span>{JSON.stringify(command.payloadJson)}</span>
            </div>
            <em className={command.status.toLowerCase()}>{command.status}</em>
            <time>{command.status === "RUNNING" ? formatCountdown(command.finishesAt) : "done"}</time>
          </article>
        ))}
      </div>
    </section>
  );
}
