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

import {
  approveAndExecuteScheduledOrder,
  createScheduledApprovalOrder,
  executeSaucerSwapExactHbarForTokens,
  grantHederaOrderAllowance,
} from "../src/venues/hedera/saucerswap";
import {
  fetchHederaCryptoAllowance,
  fetchHederaTokenBalance,
  getHederaAgentConfig,
  getHederaOwnerConfig,
} from "../src/venues/hedera/client";
import { agentSetOrderText } from "../src/ens/orders";
import { getOrderSlotById } from "../src/ens/loader";

async function main() {
  console.log("=== Milestone 4 Live Verification: Hedera Allowance + SaucerSwap + Scheduled Tx ===");

  const ownerCfg = getHederaOwnerConfig();
  const agentCfg = getHederaAgentConfig();

  // 1. Grant Hedera Native HBAR Allowance (capped to order-01 maxAmount = 10 HBAR)
  console.log("\n[1/4] Granting Hedera Native HBAR Allowance (10 HBAR cap)...");
  const allowanceReceipt = await grantHederaOrderAllowance(10);
  console.log("  Allowance granted:", allowanceReceipt);

  // 2. Execute small autonomous SaucerSwap swap pulling 1 HBAR from Owner via Native Allowance
  console.log("\n[2/4] Executing autonomous 1 HBAR -> SAUCE swap via SaucerSwap V1 + Native Allowance pull...");
  const autonomousSwap = await executeSaucerSwapExactHbarForTokens({
    orderId: "order-01",
    amountHbar: 1,
    useOwnerApprovedAllowance: true,
  });
  console.log("  Autonomous SaucerSwap Receipt:", {
    hederaTxId: autonomousSwap.hederaTxId,
    expectedOut: autonomousSwap.expectedOutFormatted,
    hashscanTxUrl: autonomousSwap.hashscanTxUrl,
    ensStatusTxHash: autonomousSwap.ensStatusTxHash,
    ensTxHashRecordTxHash: autonomousSwap.ensTxHashRecordTxHash,
    hcsSeq: autonomousSwap.hcs.sequenceNumber,
  });

  // 3. Reset status back to pending temporarily and prove Hedera Scheduled Transaction flow (>5 HBAR threshold -> 6 HBAR)
  const slot01 = getOrderSlotById("order-01");
  await agentSetOrderText(slot01.resolverAddress, slot01.ensSubname, "status", "pending");

  console.log("\n[3/4] Creating Hedera Scheduled Transaction (6 HBAR > 5 HBAR humanApprovalThreshold)...");
  const scheduled = await createScheduledApprovalOrder({
    orderId: "order-01",
    amountHbar: 6,
  });
  console.log("  Scheduled Tx created:", {
    scheduleId: scheduled.scheduleId,
    hashscanScheduleUrl: scheduled.hashscanScheduleUrl,
    ensStatusTxHash: scheduled.ensStatusTxHash,
    hcsSeq: scheduled.hcs.sequenceNumber,
  });

  // 4. Owner counter-signs Scheduled Tx -> executes funding + SaucerSwap swap!
  console.log("\n[4/4] Owner counter-signing Scheduled Tx and executing bounded SaucerSwap swap...");
  const approved = await approveAndExecuteScheduledOrder({
    orderId: "order-01",
    scheduleId: scheduled.scheduleId,
    amountHbar: 6,
  });
  console.log("  Scheduled Tx Approved & Swapped:", {
    scheduleId: approved.scheduleId,
    signTxId: approved.signTxId,
    swapTxId: approved.swap.hederaTxId,
    swapHashScan: approved.swap.hashscanTxUrl,
    hcsApprovedSeq: approved.hcsApproved.sequenceNumber,
    hcsExecutedSeq: approved.swap.hcs.sequenceNumber,
  });

  // Wait 3.5s for Mirror Node to reflect SAUCE balance + remaining allowance
  await new Promise((r) => setTimeout(r, 3500));
  const [sauceBal, remainingAllow] = await Promise.all([
    fetchHederaTokenBalance(agentCfg.accountIdStr, "0.0.1183558"),
    fetchHederaCryptoAllowance(ownerCfg.accountIdStr, agentCfg.accountIdStr),
  ]);
  console.log("\n[Post-Swap Verification]:", {
    agentSauceBalance: sauceBal.formatted,
    remainingOwnerToAgentAllowanceHbar: remainingAllow.amountHbar,
  });

  // Leave order-01 status as "pending" so the UI demo starts ready to evaluate/execute
  await agentSetOrderText(slot01.resolverAddress, slot01.ensSubname, "status", "pending");

  const evidence = {
    timestamp: new Date().toISOString(),
    ownerAccountId: ownerCfg.accountIdStr,
    agentAccountId: agentCfg.accountIdStr,
    nativeAllowanceGrant: allowanceReceipt,
    autonomousAllowanceSwap: autonomousSwap,
    scheduledApprovalCreated: scheduled,
    scheduledApprovalExecuted: approved,
    postSwapState: {
      agentSauceBalance: sauceBal.formatted,
      remainingOwnerToAgentAllowanceHbar: remainingAllow.amountHbar,
    },
  };

  fs.mkdirSync(path.resolve(process.cwd(), "docs"), { recursive: true });
  fs.writeFileSync(
    path.resolve(process.cwd(), "docs/milestone-4-evidence.json"),
    JSON.stringify(evidence, null, 2) + "\n",
    "utf8"
  );
  console.log("\nSaved docs/milestone-4-evidence.json");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
