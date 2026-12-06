import fs from "node:fs";
import path from "node:path";

const envPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i === -1) continue;
    const k = t.slice(0, i).trim();
    const v = t.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    if (!(k in process.env)) process.env[k] = v;
  }
}

import { evaluateOrderLive } from "../src/engine/evaluate";
import { enforceOrderDecision } from "../src/engine/enforce";
import { fetchRecentHcsMessages } from "../src/venues/hedera/hcs";

async function main() {
  console.log("=== Milestone 3 Live Verification: 3-Signal AI + Fail-Closed + HCS ===");

  const eval01 = await evaluateOrderLive("order-01");
  console.log("\n[order-01] SaucerSwap Hedera:");
  console.log("  Signals:", eval01.signals);
  console.log("  AI Decision:", eval01.aiDecision);
  console.log("  Enforcement:", {
    passed: eval01.enforcement.passed,
    finalAction: eval01.enforcement.finalAction,
    approvedAmount: eval01.enforcement.approvedAmount,
    executionMode: eval01.enforcement.executionMode,
    overriddenFromAi: eval01.enforcement.overriddenFromAi,
  });
  console.log("  HCS Receipt:", eval01.hcs);

  const eval02 = await evaluateOrderLive("order-02");
  console.log("\n[order-02] Uniswap Sepolia:");
  console.log("  Signals:", eval02.signals);
  console.log("  AI Decision:", eval02.aiDecision);
  console.log("  Enforcement:", {
    passed: eval02.enforcement.passed,
    finalAction: eval02.enforcement.finalAction,
    approvedAmount: eval02.enforcement.approvedAmount,
    executionMode: eval02.enforcement.executionMode,
    overriddenFromAi: eval02.enforcement.overriddenFromAi,
  });
  console.log("  HCS Receipt:", eval02.hcs);

  // Deterministic Fail-Closed Proof: simulate hallucinated LLM recommending 999999 > maxAmount
  const hallucinatedOverride = enforceOrderDecision(
    eval01.order,
    eval01.signals,
    {
      action: "EXECUTE_FULL",
      recommendedAmount: "999999",
      reason: "Simulated rogue LLM trying to exceed maxAmount.",
      model: "adversarial-test",
      schemaVersion: "1.0",
    }
  );
  console.log("\n[Fail-Closed Test] Rogue LLM 999999 override ->", {
    passed: hallucinatedOverride.passed,
    finalAction: hallucinatedOverride.finalAction,
    overriddenFromAi: hallucinatedOverride.overriddenFromAi,
    violations: hallucinatedOverride.violations,
  });
  if (hallucinatedOverride.finalAction !== "REJECT") {
    throw new Error("Fail-closed enforcer failed to REJECT rogue amount!");
  }

  // Wait 3s for Mirror Node indexing then read recent HCS messages
  await new Promise((r) => setTimeout(r, 3500));
  const recentHcs = await fetchRecentHcsMessages(5);
  console.log("\n[Mirror Node HCS Messages Count]:", recentHcs.length);

  const evidence = {
    timestamp: new Date().toISOString(),
    order01: {
      ensSubname: eval01.order.ensSubname,
      signals: eval01.signals,
      aiDecision: eval01.aiDecision,
      enforcement: {
        passed: eval01.enforcement.passed,
        finalAction: eval01.enforcement.finalAction,
        approvedAmount: eval01.enforcement.approvedAmount,
        executionMode: eval01.enforcement.executionMode,
        overriddenFromAi: eval01.enforcement.overriddenFromAi,
      },
      hcs: eval01.hcs,
    },
    order02: {
      ensSubname: eval02.order.ensSubname,
      signals: eval02.signals,
      aiDecision: eval02.aiDecision,
      enforcement: {
        passed: eval02.enforcement.passed,
        finalAction: eval02.enforcement.finalAction,
        approvedAmount: eval02.enforcement.approvedAmount,
        executionMode: eval02.enforcement.executionMode,
        overriddenFromAi: eval02.enforcement.overriddenFromAi,
      },
      hcs: eval02.hcs,
    },
    failClosedOverrideProof: {
      simulatedRecommendedAmount: "999999",
      finalAction: hallucinatedOverride.finalAction,
      overriddenFromAi: hallucinatedOverride.overriddenFromAi,
      violations: hallucinatedOverride.violations,
    },
    mirrorNodeRecentHcsCount: recentHcs.length,
  };

  fs.mkdirSync(path.resolve(process.cwd(), "docs"), { recursive: true });
  fs.writeFileSync(
    path.resolve(process.cwd(), "docs/milestone-3-evidence.json"),
    JSON.stringify(evidence, null, 2) + "\n",
    "utf8"
  );
  console.log("\nSaved docs/milestone-3-evidence.json");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
