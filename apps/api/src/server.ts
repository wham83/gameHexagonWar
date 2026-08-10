import "./lib/env.js";
import cors from "cors";
import express from "express";
import { authRouter } from "./routes/auth.routes.js";
import { buildingRouter } from "./routes/building.routes.js";
import { commandRouter } from "./routes/command.routes.js";
import { mineRouter } from "./routes/mine.routes.js";
import { marketRouter } from "./routes/market.routes.js";
import { overviewRouter } from "./routes/overview.routes.js";
import { researchRouter } from "./routes/research.routes.js";
import { reportRouter } from "./routes/report.routes.js";
import { resourceRouter } from "./routes/resource.routes.js";
import { worldRouter } from "./routes/world.routes.js";
import { csrfProtection, errorHandler } from "./lib/http.js";
import { processDueCommands } from "./services/command.service.js";
import { settleActiveUsers } from "./services/production.service.js";

const app = express();
const port = Number(process.env.API_PORT ?? 4000);
const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:5173";
const allowedOrigins = process.env.NODE_ENV === "production"
  ? [webOrigin]
  : [...new Set([webOrigin, "http://localhost:5173", "http://127.0.0.1:5173"])];

if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: "64kb" }));
app.use(csrfProtection);

app.get("/health", (_req, res) => res.json({ ok: true }));
app.use("/api/auth", authRouter);
app.use("/api/resources", resourceRouter);
app.use("/api/mine", mineRouter);
app.use("/api/market", marketRouter);
app.use("/api/overview", overviewRouter);
app.use("/api/research", researchRouter);
app.use("/api/buildings", buildingRouter);
app.use("/api/world", worldRouter);
app.use("/api/commands", commandRouter);
app.use("/api/reports", reportRouter);
app.use(errorHandler);

setInterval(() => {
  processDueCommands().catch((err) => console.error("command worker tick failed", err));
}, 10_000).unref();

setInterval(() => {
  settleActiveUsers().catch((err) => console.error("resource settlement tick failed", err));
}, 5 * 60_000).unref();

app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
