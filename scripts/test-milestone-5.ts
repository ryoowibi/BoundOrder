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
  executeUniswapSepoliaSwap,
  getUniswapAllowanceStatus,
} from "../src/venues/uniswap/trade";
import { agentSetOrderText } from "../src/ens/orders";
import { getOrderSlotById, readLiveBoundOrderFromEns } from "../src/ens/loader";
import type { Address } from "viem";

async function main() {
  console.log("=== Milestone 5 Live Verification: Uniswap Trading API + Capped Permit2 (Sepolia) ===");

  const order02 = await readLiveBoundOrderFromEns("order-02");
  const tokenIn = order02.mandate.tokenIn as Address;

  const beforeStatus = await getUniswapAllowanceStatus(tokenIn);
  console.log("\n[Before Swap] Sepolia WETH & Permit2 state:", beforeStatus);

  // Execute partial bounded swap (0.0005 WETH <= 0.002 WETH maxAmount) via Uniswap Trading API
  console.log("\n[Executing] 0.0005 WETH -> USDC via Uniswap Trading API + Capped Permit2 (0.002 WETH cap)...");
  const swap = await executeUniswapSepoliaSwap({
    orderId: "order-02",
    amountEth: 0.0005,
  });

  console.log("\n[Uniswap Sepolia Swap Receipt]:", {
    routing: swap.routing,
    amountInEth: swap.amountInEth,
    expectedOutUsdc: swap.expectedOutUsdc,
    cappedAllowanceEth: swap.cappedAllowanceEth,
    wrapTxHash: swap.wrapTxHash,
    cappedApproveTxHash: swap.cappedApproveTxHash,
    permit2CapTxHash: swap.permit2CapTxHash,
    swapTxHash: swap.swapTxHash,
    etherscanSwapUrl: swap.etherscanSwapUrl,
    ensStatusTxHash: swap.ensStatusTxHash,
    ensTxHashRecordTxHash: swap.ensTxHashRecordTxHash,
    hcsSeq: swap.hcs.sequenceNumber,
  });

  const afterStatus = await getUniswapAllowanceStatus(tokenIn);
  console.log("\n[After Swap] Sepolia WETH & Permit2 state:", afterStatus);

  // Reset status back to "pending" so the live demo starts ready to evaluate/execute
  const slot02 = getOrderSlotById("order-02");
  await agentSetOrderText(slot02.resolverAddress, slot02.ensSubname, "status", "pending");

  const evidence = {
    timestamp: new Date().toISOString(),
    ensSubname: order02.ensSubname,
    beforeStatus,
    swap,
    afterStatus,
  };

  fs.mkdirSync(path.resolve(process.cwd(), "docs"), { recursive: true });
  fs.writeFileSync(
    path.resolve(process.cwd(), "docs/milestone-5-evidence.json"),
    JSON.stringify(evidence, null, 2) + "\n",
    "utf8"
  );
  console.log("\nSaved docs/milestone-5-evidence.json");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
