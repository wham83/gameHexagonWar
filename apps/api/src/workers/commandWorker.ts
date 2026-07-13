import "../lib/env.js";
import { processDueCommands } from "../services/command.service.js";

async function tick() {
  const processed = await processDueCommands();
  if (processed > 0) console.log(`processed ${processed} command(s)`);
}

console.log("Command worker running. Poll interval: 10s");
await tick();
setInterval(() => {
  tick().catch((err) => console.error("worker tick failed", err));
}, 10_000);
