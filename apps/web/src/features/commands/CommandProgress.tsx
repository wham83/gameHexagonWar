import { useEffect, useRef, useState } from "react";
import { formatCountdown } from "../../lib/format";

export type GameCommand = {
  id: string;
  type: string;
  status: string;
  startedAt: string;
  finishesAt: string;
  payloadJson: Record<string, unknown>;
  error?: string | null;
};

export function CommandProgress({ command, label = "Upgrade in progress", onComplete }: { command: GameCommand; label?: string; onComplete?: () => void }) {
  const [now, setNow] = useState(Date.now());
  const completedCommand = useRef<string | null>(null);
  const startedAt = new Date(command.startedAt).getTime();
  const finishesAt = new Date(command.finishesAt).getTime();
  const duration = Math.max(1, finishesAt - startedAt);
  const percent = Math.min(100, Math.max(0, ((now - startedAt) / duration) * 100));

  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, [command.id]);

  useEffect(() => {
    if (now >= finishesAt && completedCommand.current !== command.id) {
      completedCommand.current = command.id;
      onComplete?.();
    }
  }, [command.id, finishesAt, now, onComplete]);

  return <div className="command-progress" aria-label={`${label}: ${Math.round(percent)}%`}>
    <div><span>{label}</span><strong>{command.status === "RUNNING" ? formatCountdown(command.finishesAt) : "Complete"}</strong></div>
    <i><b style={{ width: `${percent}%` }} /></i>
  </div>;
}
