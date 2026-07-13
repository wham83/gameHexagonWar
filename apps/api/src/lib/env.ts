import { existsSync } from "node:fs";
import { resolve } from "node:path";
import dotenv from "dotenv";

const candidatePaths = [
  resolve(process.cwd(), ".env"),
  resolve(process.cwd(), "../../.env"),
  resolve(process.cwd(), "../.env"),
];

for (const path of candidatePaths) {
  if (existsSync(path)) {
    dotenv.config({ path });
    break;
  }
}
