import fs from "node:fs";
import path from "node:path";

// Lightweight .env.local loader without extra dependency
const envPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1).trim();
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

import { getIntegrationReadiness } from "../src/config/env";

const readiness = getIntegrationReadiness();
console.log("BoundOrder Environment Readiness (no secrets printed):");
console.log(JSON.stringify(readiness, null, 2));
if (!readiness.allReady) {
  console.log("\nStatus: INCOMPLETE — fill missing values in .env.local.");
  process.exitCode = 1;
} else {
  console.log("\nStatus: ALL CORE ENV CONFIGURED — ready for Milestone 2 smoke tests.");
}
