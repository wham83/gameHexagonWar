import "./lib/env.js";
import cors from "cors";
import express from "express";
import { buildingRouter } from "./routes/building.routes.js";
import { commandRouter } from "./routes/command.routes.js";
import { mineRouter } from "./routes/mine.routes.js";
import { reportRouter } from "./routes/report.routes.js";
import { resourceRouter } from "./routes/resource.routes.js";
import { worldRouter } from "./routes/world.routes.js";
import { errorHandler } from "./lib/http.js";
import { processDueCommands } from "./services/command.service.js";

const app = express();
const port = Number(process.env.API_PORT ?? 4000);

app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => res.json({ ok: true }));
app.use("/api/resources", resourceRouter);
app.use("/api/mine", mineRouter);
app.use("/api/buildings", buildingRouter);
app.use("/api/world", worldRouter);
app.use("/api/commands", commandRouter);
app.use("/api/reports", reportRouter);
app.use(errorHandler);

setInterval(() => {
  processDueCommands().catch((err) => console.error("command worker tick failed", err));
}, 10_000).unref();

app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
