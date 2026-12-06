import {
  AccountAllowanceApproveTransaction,
  ContractExecuteTransaction,
  ContractId,
  Hbar,
  ScheduleId,
  ScheduleSignTransaction,
  TokenAssociateTransaction,
  TokenId,
  TransferTransaction,
} from "@hashgraph/sdk";
import {
  createPublicClient,
  encodeFunctionData,
  formatUnits,
  http,
  parseAbi,
  type Address,
} from "viem";
import { getServerEnv } from "@/config/env";
import { getOrderSlotById, readLiveBoundOrderFromEns } from "@/ens/loader";
import { agentSetOrderText, hasAgentTextRole } from "@/ens/orders";
import { getSignerAddresses } from "@/ens/client";
import {
  HEDERA_HASHIO_RPC,
  HEDERA_MIRROR_BASE,
  accountIdToEvmAddress,
  createHederaAgentClient,
  createHederaOwnerClient,
  fetchHederaTokenBalance,
  getHederaAgentConfig,
  getHederaOwnerConfig,
} from "@/venues/hedera/client";
import { submitHcsAuditLog } from "@/venues/hedera/hcs";
import type { BoundOrder, HcsReceipt } from "@/orders/schema";

const saucerswapV1Abi = parseAbi([
  "function getAmountsOut(uint256 amountIn, address[] calldata path) view returns (uint256[] memory amounts)",
  "function swapExactETHForTokens(uint256 amountOutMin, address[] calldata path, address to, uint256 deadline) payable returns (uint256[] memory amounts)",
]);

export interface HederaAllowanceReceipt {
  ownerAccountId: string;
  spenderAccountId: string;
  amountHbar: number;
  transactionId: string;
  hashscanUrl: string;
}

export interface SaucerSwapReceipt {
  orderId: string;
  ensSubname: string;
  amountInHbar: number;
  expectedOutFormatted: string;
  amountOutMinRaw: string;
  routerId: string;
  tokenInId: string;
  tokenOutId: string;
  hederaTxId: string;
  hashscanTxUrl: string;
  ensStatusTxHash: string;
  ensTxHashRecordTxHash: string;
  hcs: HcsReceipt;
}

export interface ScheduledOrderReceipt {
  orderId: string;
  ensSubname: string;
  amountHbar: number;
  scheduleId: string;
  createTxId: string;
  hashscanScheduleUrl: string;
  ensStatusTxHash: string;
  hcs: HcsReceipt;
}

export interface ApprovedScheduleReceipt {
  scheduleId: string;
  signTxId: string;
  hashscanScheduleUrl: string;
  hcsApproved: HcsReceipt;
  swap: SaucerSwapReceipt;
}

function hashscanTxUrl(txId: string): string {
  // HashScan accepts accountId-seconds-nanos format or raw txId
  const normalized = txId.replace("@", "-").replace(/\.(\d+)$/, "-$1");
  return `https://hashscan.io/testnet/transaction/${normalized}`;
}

export async function grantHederaOrderAllowance(
  amountHbar: number
): Promise<HederaAllowanceReceipt> {
  const ownerCfg = getHederaOwnerConfig();
  const agentCfg = getHederaAgentConfig();
  const client = createHederaOwnerClient();

  try {
    const tinybars = Math.round(amountHbar * 1e8);
    const tx = await new AccountAllowanceApproveTransaction()
      .approveHbarAllowance(
        ownerCfg.accountId,
        agentCfg.accountId,
        Hbar.fromTinybars(tinybars)
      )
      .execute(client);
    await tx.getReceipt(client);
    const transactionId = tx.transactionId.toString();
    return {
      ownerAccountId: ownerCfg.accountIdStr,
      spenderAccountId: agentCfg.accountIdStr,
      amountHbar,
      transactionId,
      hashscanUrl: hashscanTxUrl(transactionId),
    };
  } finally {
    client.close();
  }
}

export async function revokeHederaOrderAllowance(): Promise<HederaAllowanceReceipt> {
  return grantHederaOrderAllowance(0);
}

export async function ensureHederaTokenAssociated(
  role: "agent" | "owner",
  tokenIdStr: string
): Promise<{ alreadyAssociated: boolean; transactionId?: string }> {
  const cfg = role === "owner" ? getHederaOwnerConfig() : getHederaAgentConfig();
  const status = await fetchHederaTokenBalance(cfg.accountIdStr, tokenIdStr);
  if (status.associated) {
    return { alreadyAssociated: true };
  }

  const client =
    role === "owner" ? createHederaOwnerClient() : createHederaAgentClient();
  try {
    const tx = await new TokenAssociateTransaction()
      .setAccountId(cfg.accountId)
      .setTokenIds([TokenId.fromString(tokenIdStr)])
      .execute(client);
    await tx.getReceipt(client);
    return {
      alreadyAssociated: false,
      transactionId: tx.transactionId.toString(),
    };
  } finally {
    client.close();
  }
}

async function assertHederaOrderExecutable(
  order: BoundOrder,
  amountHbar: number
): Promise<void> {
  if (order.mandate.venue !== "hedera_saucerswap") {
    throw new Error(`Order ${order.id} venue is ${order.mandate.venue}, not hedera_saucerswap`);
  }
  if (order.status === "cancelled") {
    throw new Error(`Fail-closed: order ${order.ensSubname} is cancelled on ENSv2`);
  }
  const slot = getOrderSlotById(order.id);
  const { agent } = getSignerAddresses();
  const [hasStatus, hasTxHash] = await Promise.all([
    hasAgentTextRole(slot.resolverAddress, "status", agent),
    hasAgentTextRole(slot.resolverAddress, "txHash", agent),
  ]);
  if (!hasStatus || !hasTxHash) {
    throw new Error(
      `Fail-closed: agent ENSv2 role is revoked on ${order.ensSubname} isolated resolver`
    );
  }
  const maxAmt = Number.parseFloat(order.mandate.maxAmount);
  if (!Number.isFinite(amountHbar) || amountHbar <= 0 || amountHbar > maxAmt) {
    throw new Error(
      `Fail-closed: requested ${amountHbar} HBAR exceeds ENSv2 maxAmount (${order.mandate.maxAmount})`
    );
  }
}

export async function executeSaucerSwapExactHbarForTokens(opts: {
  orderId: string;
  amountHbar: number;
  useOwnerApprovedAllowance?: boolean;
}): Promise<SaucerSwapReceipt> {
  const env = getServerEnv();
  const order = await readLiveBoundOrderFromEns(opts.orderId);
  await assertHederaOrderExecutable(order, opts.amountHbar);

  const slot = getOrderSlotById(order.id);
  const ownerCfg = getHederaOwnerConfig();
  const agentCfg = getHederaAgentConfig();

  // 1. Ensure Agent account is associated with destination HTS token (e.g. SAUCE 0.0.1183558)
  await ensureHederaTokenAssociated("agent", order.mandate.tokenOut);

  // 2. If requested, pull bounded HBAR from Owner using Hedera Native Allowance first
  const amountInTinybars = BigInt(Math.round(opts.amountHbar * 1e8));
  if (opts.useOwnerApprovedAllowance) {
    const agentClientForPull = createHederaAgentClient();
    try {
      const pullTx = await new TransferTransaction()
        .addApprovedHbarTransfer(
          ownerCfg.accountId,
          Hbar.fromTinybars(-Number(amountInTinybars))
        )
        .addHbarTransfer(
          agentCfg.accountId,
          Hbar.fromTinybars(Number(amountInTinybars))
        )
        .setTransactionMemo(`BoundOrder:${order.id}:allowance-pull`)
        .execute(agentClientForPull);
      await pullTx.getReceipt(agentClientForPull);
    } finally {
      agentClientForPull.close();
    }
  }

  // 3. Query live on-chain SaucerSwap V1 quote & enforce ENSv2 maxSlippageBps
  const routerEvm = accountIdToEvmAddress(env.SAUCERSWAP_ROUTER_ID);
  const whbarEvm = accountIdToEvmAddress(order.mandate.tokenIn);
  const tokenOutEvm = accountIdToEvmAddress(order.mandate.tokenOut);
  const recipientEvm = accountIdToEvmAddress(agentCfg.accountIdStr);

  const hederaRpc = createPublicClient({
    transport: http(HEDERA_HASHIO_RPC),
  });
  const amountsOut = await hederaRpc.readContract({
    address: routerEvm,
    abi: saucerswapV1Abi,
    functionName: "getAmountsOut",
    args: [amountInTinybars, [whbarEvm, tokenOutEvm]],
  });

  const expectedOutRaw = amountsOut[1];
  const slippageFactor = BigInt(10_000 - order.mandate.maxSlippageBps);
  const amountOutMin = (expectedOutRaw * slippageFactor) / 10_000n;
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 300);

  const calldataHex = encodeFunctionData({
    abi: saucerswapV1Abi,
    functionName: "swapExactETHForTokens",
    args: [
      amountOutMin,
      [whbarEvm as Address, tokenOutEvm as Address],
      recipientEvm as Address,
      deadline,
    ],
  });
  const calldataBytes = Uint8Array.from(
    Buffer.from(calldataHex.slice(2), "hex")
  );

  // 4. Execute live swap on SaucerSwap V1 Router via Hedera Agent client
  const agentClient = createHederaAgentClient();
  let hederaTxId: string;
  try {
    const swapTx = await new ContractExecuteTransaction()
      .setContractId(ContractId.fromString(env.SAUCERSWAP_ROUTER_ID))
      .setGas(800_000)
      .setPayableAmount(Hbar.fromTinybars(Number(amountInTinybars)))
      .setFunctionParameters(calldataBytes)
      .execute(agentClient);
    await swapTx.getReceipt(agentClient);
    hederaTxId = swapTx.transactionId.toString();
  } finally {
    agentClient.close();
  }

  const outSymbol = order.mandate.pair.split("/")[1] ?? "TOKEN";
  const expectedOutFormatted = `${Number(formatUnits(expectedOutRaw, 6)).toFixed(4)} ${outSymbol}`;

  // 5. Agent updates ONLY status & txHash on the order's isolated ENSv2 resolver
  const ensStatusTxHash = await agentSetOrderText(
    slot.resolverAddress,
    order.ensSubname,
    "status",
    "filled"
  );
  const ensTxHashRecordTxHash = await agentSetOrderText(
    slot.resolverAddress,
    order.ensSubname,
    "txHash",
    hederaTxId
  );

  // 6. Log immutable execution record to HCS
  const hcs = await submitHcsAuditLog(
    {
      type: "ORDER_EXECUTED",
      orderId: order.id,
      ensSubname: order.ensSubname,
      venue: order.mandate.venue,
      summary: `Executed ${opts.amountHbar} HBAR -> ~${expectedOutFormatted} on SaucerSwap V1 (${env.SAUCERSWAP_ROUTER_ID})`,
      data: {
        hederaTxId,
        amountInHbar: opts.amountHbar,
        expectedOut: expectedOutFormatted,
        ensStatusTxHash,
        ensTxHashRecordTxHash,
      },
    },
    "agent"
  );

  return {
    orderId: order.id,
    ensSubname: order.ensSubname,
    amountInHbar: opts.amountHbar,
    expectedOutFormatted,
    amountOutMinRaw: amountOutMin.toString(),
    routerId: env.SAUCERSWAP_ROUTER_ID,
    tokenInId: order.mandate.tokenIn,
    tokenOutId: order.mandate.tokenOut,
    hederaTxId,
    hashscanTxUrl: hashscanTxUrl(hederaTxId),
    ensStatusTxHash,
    ensTxHashRecordTxHash,
    hcs,
  };
}

export async function createScheduledApprovalOrder(opts: {
  orderId: string;
  amountHbar: number;
}): Promise<ScheduledOrderReceipt> {
  const order = await readLiveBoundOrderFromEns(opts.orderId);
  await assertHederaOrderExecutable(order, opts.amountHbar);

  const slot = getOrderSlotById(order.id);
  const ownerCfg = getHederaOwnerConfig();
  const agentCfg = getHederaAgentConfig();
  const agentClient = createHederaAgentClient();

  const amountTinybars = Math.round(opts.amountHbar * 1e8);
  let scheduleId: string;
  let createTxId: string;

  try {
    // Agent schedules an Owner -> Agent HBAR funding transfer; waits for Owner signature!
    const innerTransfer = new TransferTransaction()
      .addHbarTransfer(ownerCfg.accountId, Hbar.fromTinybars(-amountTinybars))
      .addHbarTransfer(agentCfg.accountId, Hbar.fromTinybars(amountTinybars));

    const schedTx = await innerTransfer
      .schedule()
      .setScheduleMemo(
        `BoundOrder:${order.id}:${opts.amountHbar}HBAR:${Date.now()}`
      )
      .setPayerAccountId(agentCfg.accountId)
      .execute(agentClient);

    const receipt = await schedTx.getReceipt(agentClient);
    if (!receipt.scheduleId) {
      throw new Error("Hedera did not return a scheduleId");
    }
    scheduleId = receipt.scheduleId.toString();
    createTxId = schedTx.transactionId.toString();
  } finally {
    agentClient.close();
  }

  const ensStatusTxHash = await agentSetOrderText(
    slot.resolverAddress,
    order.ensSubname,
    "status",
    "awaiting_human_approval"
  );

  const hcs = await submitHcsAuditLog(
    {
      type: "ORDER_SCHEDULED",
      orderId: order.id,
      ensSubname: order.ensSubname,
      venue: order.mandate.venue,
      summary: `Amount ${opts.amountHbar} HBAR > threshold ${order.mandate.humanApprovalThreshold} HBAR; created Scheduled Tx ${scheduleId}`,
      data: {
        scheduleId,
        createTxId,
        amountHbar: opts.amountHbar,
        ensStatusTxHash,
      },
    },
    "agent"
  );

  return {
    orderId: order.id,
    ensSubname: order.ensSubname,
    amountHbar: opts.amountHbar,
    scheduleId,
    createTxId,
    hashscanScheduleUrl: `https://hashscan.io/testnet/schedule/${scheduleId}`,
    ensStatusTxHash,
    hcs,
  };
}

export async function approveAndExecuteScheduledOrder(opts: {
  orderId: string;
  scheduleId: string;
  amountHbar: number;
}): Promise<ApprovedScheduleReceipt> {
  const order = await readLiveBoundOrderFromEns(opts.orderId);
  await assertHederaOrderExecutable(order, opts.amountHbar);

  const ownerClient = createHederaOwnerClient();
  let signTxId: string;
  try {
    const signTx = await new ScheduleSignTransaction()
      .setScheduleId(ScheduleId.fromString(opts.scheduleId))
      .execute(ownerClient);
    await signTx.getReceipt(ownerClient);
    signTxId = signTx.transactionId.toString();
  } finally {
    ownerClient.close();
  }

  const hcsApproved = await submitHcsAuditLog(
    {
      type: "ORDER_APPROVED",
      orderId: order.id,
      ensSubname: order.ensSubname,
      venue: order.mandate.venue,
      summary: `Owner counter-signed Scheduled Tx ${opts.scheduleId} (${opts.amountHbar} HBAR)`,
      data: {
        scheduleId: opts.scheduleId,
        signTxId,
        amountHbar: opts.amountHbar,
      },
    },
    "owner"
  );

  // Scheduled transfer has already funded the Agent account; execute swap directly
  const swap = await executeSaucerSwapExactHbarForTokens({
    orderId: opts.orderId,
    amountHbar: opts.amountHbar,
    useOwnerApprovedAllowance: false,
  });

  return {
    scheduleId: opts.scheduleId,
    signTxId,
    hashscanScheduleUrl: `https://hashscan.io/testnet/schedule/${opts.scheduleId}`,
    hcsApproved,
    swap,
  };
}

export async function fetchPendingBoundOrderSchedules(): Promise<
  Array<{
    scheduleId: string;
    memo: string;
    executed: boolean;
    deleted: boolean;
    hashscanUrl: string;
  }>
> {
  const agentCfg = getHederaAgentConfig();
  const res = await fetch(
    `${HEDERA_MIRROR_BASE}/schedules?account.id=${agentCfg.accountIdStr}&limit=10&order=desc`,
    { cache: "no-store" }
  );
  if (!res.ok) return [];
  const data = (await res.json()) as {
    schedules?: Array<{
      schedule_id: string;
      memo?: string;
      executed_timestamp?: string | null;
      deleted?: boolean;
    }>;
  };
  return (data.schedules ?? [])
    .filter((s) => (s.memo ?? "").startsWith("BoundOrder:"))
    .map((s) => ({
      scheduleId: s.schedule_id,
      memo: s.memo ?? "",
      executed: Boolean(s.executed_timestamp),
      deleted: Boolean(s.deleted),
      hashscanUrl: `https://hashscan.io/testnet/schedule/${s.schedule_id}`,
    }));
}
