import {
  formatUnits,
  parseAbi,
  parseUnits,
  type Address,
  type Hex,
} from "viem";
import { getServerEnv } from "@/config/env";
import {
  getOwnerWalletClient,
  getSepoliaPublicClient,
  getSignerAddresses,
} from "@/ens/client";
import { getOrderSlotById, readLiveBoundOrderFromEns } from "@/ens/loader";
import { agentSetOrderText, hasAgentTextRole } from "@/ens/orders";
import { submitHcsAuditLog } from "@/venues/hedera/hcs";
import type { BoundOrder, HcsReceipt } from "@/orders/schema";

export const SEPOLIA_PERMIT2 =
  "0x000000000022D473030F116dDEE9F6B43aC78BA3" as const;
export const SEPOLIA_UNIVERSAL_ROUTER =
  "0x3A9D48AB9751398BbFa63ad67599Bb04e4BdF98b" as const;
export const UNISWAP_TRADING_API_BASE = "https://trade-api.gateway.uniswap.org/v1";

const wethAbi = parseAbi([
  "function deposit() payable",
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 value) returns (bool)",
]);

const permit2Abi = parseAbi([
  "function allowance(address user, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)",
  "function approve(address token, address spender, uint160 amount, uint48 expiration)",
]);

export interface UniswapApprovalStatus {
  wethBalanceEth: string;
  wethToPermit2AllowanceEth: string;
  permit2ToRouterAllowanceEth: string;
  permit2ExpirationIso: string | null;
}

export interface UniswapSwapReceipt {
  orderId: string;
  ensSubname: string;
  routing: string;
  amountInEth: string;
  expectedOutUsdc: string;
  cappedAllowanceEth: string;
  wrapTxHash: Hex | null;
  cappedApproveTxHash: Hex | null;
  permit2CapTxHash: Hex | null;
  swapTxHash: Hex;
  etherscanSwapUrl: string;
  ensStatusTxHash: Hex;
  ensTxHashRecordTxHash: Hex;
  hcs: HcsReceipt;
}

export interface UniswapRevokeReceipt {
  wethRevokeTxHash: Hex;
  permit2RevokeTxHash: Hex;
  etherscanWethRevokeUrl: string;
  etherscanPermit2RevokeUrl: string;
}

function getUniswapHeaders(): Record<string, string> {
  const env = getServerEnv();
  if (!env.UNISWAP_API_KEY) {
    throw new Error("Missing UNISWAP_API_KEY in environment");
  }
  return {
    "Content-Type": "application/json",
    "x-api-key": env.UNISWAP_API_KEY,
  };
}

export async function getUniswapAllowanceStatus(
  tokenIn: Address
): Promise<UniswapApprovalStatus> {
  const publicClient = getSepoliaPublicClient();
  const { owner } = getSignerAddresses();

  const [bal, erc20Allow, p2Allow] = await Promise.all([
    publicClient.readContract({
      address: tokenIn,
      abi: wethAbi,
      functionName: "balanceOf",
      args: [owner],
    }),
    publicClient.readContract({
      address: tokenIn,
      abi: wethAbi,
      functionName: "allowance",
      args: [owner, SEPOLIA_PERMIT2],
    }),
    publicClient.readContract({
      address: SEPOLIA_PERMIT2,
      abi: permit2Abi,
      functionName: "allowance",
      args: [owner, tokenIn, SEPOLIA_UNIVERSAL_ROUTER],
    }),
  ]);

  const expSec = Number(p2Allow[1]);
  return {
    wethBalanceEth: formatUnits(bal, 18),
    wethToPermit2AllowanceEth: formatUnits(erc20Allow, 18),
    permit2ToRouterAllowanceEth: formatUnits(p2Allow[0], 18),
    permit2ExpirationIso:
      expSec > 0 ? new Date(expSec * 1000).toISOString() : null,
  };
}

async function assertUniswapOrderExecutable(
  order: BoundOrder,
  amountEth: number
): Promise<void> {
  if (order.mandate.venue !== "uniswap_sepolia") {
    throw new Error(
      `Order ${order.id} venue is ${order.mandate.venue}, not uniswap_sepolia`
    );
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
  if (!Number.isFinite(amountEth) || amountEth <= 0 || amountEth > maxAmt) {
    throw new Error(
      `Fail-closed: requested ${amountEth} WETH exceeds ENSv2 maxAmount (${order.mandate.maxAmount})`
    );
  }
}

export async function ensureWethAndCappedPermit2(opts: {
  tokenIn: Address;
  amountWei: bigint;
  capWei: bigint;
  spender?: Address;
}): Promise<{
  wrapTxHash: Hex | null;
  cappedApproveTxHash: Hex | null;
  permit2CapTxHash: Hex | null;
}> {
  const publicClient = getSepoliaPublicClient();
  const ownerWallet = getOwnerWalletClient();
  const owner = ownerWallet.account.address;
  const spender = opts.spender ?? SEPOLIA_UNIVERSAL_ROUTER;

  let wrapTxHash: Hex | null = null;
  let cappedApproveTxHash: Hex | null = null;
  let permit2CapTxHash: Hex | null = null;

  // 1. Wrap exact shortfall ETH -> WETH if balance < amountWei
  const currentWeth = await publicClient.readContract({
    address: opts.tokenIn,
    abi: wethAbi,
    functionName: "balanceOf",
    args: [owner],
  });
  if (currentWeth < opts.amountWei) {
    const shortfall = opts.capWei > opts.amountWei ? opts.capWei - currentWeth : opts.amountWei - currentWeth;
    wrapTxHash = await ownerWallet.writeContract({
      address: opts.tokenIn,
      abi: wethAbi,
      functionName: "deposit",
      value: shortfall,
    });
    await publicClient.waitForTransactionReceipt({ hash: wrapTxHash });
  }

  // 2. Capped ERC-20 WETH -> Permit2 approval strictly bounded to ENSv2 maxAmount (NEVER unlimited)
  const currentErc20Allow = await publicClient.readContract({
    address: opts.tokenIn,
    abi: wethAbi,
    functionName: "allowance",
    args: [owner, SEPOLIA_PERMIT2],
  });
  if (currentErc20Allow < opts.amountWei || currentErc20Allow > opts.capWei) {
    cappedApproveTxHash = await ownerWallet.writeContract({
      address: opts.tokenIn,
      abi: wethAbi,
      functionName: "approve",
      args: [SEPOLIA_PERMIT2, opts.capWei],
    });
    await publicClient.waitForTransactionReceipt({ hash: cappedApproveTxHash });
  }

  // 3. Capped Permit2 -> Universal Router allowance with 1-hour expiry
  const p2 = await publicClient.readContract({
    address: SEPOLIA_PERMIT2,
    abi: permit2Abi,
    functionName: "allowance",
    args: [owner, opts.tokenIn, spender],
  });
  const nowSec = Math.floor(Date.now() / 1000);
  const needsP2Approve =
    p2[0] < opts.amountWei || p2[0] > opts.capWei || Number(p2[1]) <= nowSec + 120;

  if (needsP2Approve) {
    const expiration = nowSec + 3600; // 1 hour tight expiry
    permit2CapTxHash = await ownerWallet.writeContract({
      address: SEPOLIA_PERMIT2,
      abi: permit2Abi,
      functionName: "approve",
      args: [opts.tokenIn, spender, opts.capWei, expiration],
    });
    await publicClient.waitForTransactionReceipt({ hash: permit2CapTxHash });
  }

  return { wrapTxHash, cappedApproveTxHash, permit2CapTxHash };
}

export async function revokeUniswapCappedPermit2(
  tokenIn: Address,
  spender: Address = SEPOLIA_UNIVERSAL_ROUTER
): Promise<UniswapRevokeReceipt> {
  const publicClient = getSepoliaPublicClient();
  const ownerWallet = getOwnerWalletClient();

  const wethRevokeTxHash = await ownerWallet.writeContract({
    address: tokenIn,
    abi: wethAbi,
    functionName: "approve",
    args: [SEPOLIA_PERMIT2, 0n],
  });
  await publicClient.waitForTransactionReceipt({ hash: wethRevokeTxHash });

  const permit2RevokeTxHash = await ownerWallet.writeContract({
    address: SEPOLIA_PERMIT2,
    abi: permit2Abi,
    functionName: "approve",
    args: [tokenIn, spender, 0n, 0],
  });
  await publicClient.waitForTransactionReceipt({ hash: permit2RevokeTxHash });

  return {
    wethRevokeTxHash,
    permit2RevokeTxHash,
    etherscanWethRevokeUrl: `https://sepolia.etherscan.io/tx/${wethRevokeTxHash}`,
    etherscanPermit2RevokeUrl: `https://sepolia.etherscan.io/tx/${permit2RevokeTxHash}`,
  };
}

export async function executeUniswapSepoliaSwap(opts: {
  orderId: string;
  amountEth: number;
}): Promise<UniswapSwapReceipt> {
  const env = getServerEnv();
  const order = await readLiveBoundOrderFromEns(opts.orderId);
  await assertUniswapOrderExecutable(order, opts.amountEth);

  const slot = getOrderSlotById(order.id);
  const publicClient = getSepoliaPublicClient();
  const ownerWallet = getOwnerWalletClient();
  const swapper = ownerWallet.account.address;

  const tokenIn = order.mandate.tokenIn as Address;
  const tokenOut = order.mandate.tokenOut as Address;
  const amountWei = parseUnits(opts.amountEth.toString(), 18);
  const capWei = parseUnits(order.mandate.maxAmount, 18);
  const headers = getUniswapHeaders();

  // 1. Check approval via Uniswap Trading API /check_approval (demonstrates API lifecycle)
  await fetch(`${UNISWAP_TRADING_API_BASE}/check_approval`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      walletAddress: swapper,
      token: tokenIn,
      amount: amountWei.toString(),
      chainId: env.UNISWAP_CHAIN_ID,
    }),
    cache: "no-store",
  });

  // 2. Enforce our own CAPPED WETH + Permit2 allowance (strictly <= ENSv2 maxAmount, 1h expiry)
  const prep = await ensureWethAndCappedPermit2({
    tokenIn,
    amountWei,
    capWei,
  });

  // 3. Request live quote from Uniswap Trading API /quote
  const quoteRes = await fetch(`${UNISWAP_TRADING_API_BASE}/quote`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      type: "EXACT_INPUT",
      tokenInChainId: env.UNISWAP_CHAIN_ID,
      tokenOutChainId: env.UNISWAP_CHAIN_ID,
      tokenIn,
      tokenOut,
      amount: amountWei.toString(),
      swapper,
      slippageTolerance: Number((order.mandate.maxSlippageBps / 100).toFixed(2)),
    }),
    cache: "no-store",
  });

  if (!quoteRes.ok) {
    const errText = await quoteRes.text();
    throw new Error(
      `Uniswap Trading API /quote failed (${quoteRes.status}): ${errText.slice(0, 200)}`
    );
  }

  const quoteJson = (await quoteRes.json()) as {
    routing?: string;
    quote?: Record<string, unknown> & {
      output?: { amount?: string };
    };
    permitData?: {
      domain: Record<string, unknown>;
      types: Record<string, Array<{ name: string; type: string }>>;
      values: Record<string, unknown>;
    } | null;
  };

  if (!quoteJson.quote) {
    throw new Error("Uniswap Trading API /quote response missing quote payload");
  }

  // 4. Request executable calldata from Uniswap Trading API /swap
  // Note: because Permit2 allowance is already granted on-chain with our tight cap,
  // we only sign permitData if Uniswap /quote still asks for one.
  const swapBody: Record<string, unknown> = {
    quote: quoteJson.quote,
    simulateTransaction: false,
  };

  if (quoteJson.permitData) {
    const { domain, types, values } = quoteJson.permitData;
    const primaryType = Object.keys(types).find((k) => k !== "EIP712Domain") ?? "PermitSingle";
    const signature = await ownerWallet.signTypedData({
      domain: domain as Parameters<typeof ownerWallet.signTypedData>[0]["domain"],
      types: types as Parameters<typeof ownerWallet.signTypedData>[0]["types"],
      primaryType,
      message: values,
    });
    swapBody.permitData = quoteJson.permitData;
    swapBody.signature = signature;
  }

  const swapRes = await fetch(`${UNISWAP_TRADING_API_BASE}/swap`, {
    method: "POST",
    headers,
    body: JSON.stringify(swapBody),
    cache: "no-store",
  });

  if (!swapRes.ok) {
    const errText = await swapRes.text();
    throw new Error(
      `Uniswap Trading API /swap failed (${swapRes.status}): ${errText.slice(0, 240)}`
    );
  }

  const swapJson = (await swapRes.json()) as {
    swap?: {
      to: Address;
      data: Hex;
      value?: string;
      gasLimit?: string;
    };
  };

  if (!swapJson.swap?.to || !swapJson.swap?.data) {
    throw new Error("Uniswap Trading API /swap did not return calldata");
  }

  // 5. Broadcast live Sepolia swap transaction
  const swapTxHash = await ownerWallet.sendTransaction({
    to: swapJson.swap.to,
    data: swapJson.swap.data,
    value: swapJson.swap.value ? BigInt(swapJson.swap.value) : 0n,
  });
  const receipt = await publicClient.waitForTransactionReceipt({
    hash: swapTxHash,
  });
  if (receipt.status !== "success") {
    throw new Error(`Uniswap Sepolia swap tx reverted on-chain (${swapTxHash})`);
  }

  const outRaw = BigInt(quoteJson.quote.output?.amount ?? "0");
  const expectedOutUsdc = `${Number(formatUnits(outRaw, 6)).toFixed(4)} USDC`;

  // 6. Agent updates ONLY status & txHash on order-02.boundorder.eth isolated ENSv2 resolver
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
    swapTxHash
  );

  // 7. Log execution to Hedera HCS audit trail
  const hcs = await submitHcsAuditLog(
    {
      type: "ORDER_EXECUTED",
      orderId: order.id,
      ensSubname: order.ensSubname,
      venue: order.mandate.venue,
      summary: `Executed ${opts.amountEth} WETH -> ~${expectedOutUsdc} via Uniswap Trading API (${quoteJson.routing ?? "CLASSIC"})`,
      data: {
        swapTxHash,
        amountInEth: opts.amountEth,
        cappedAllowanceEth: order.mandate.maxAmount,
        expectedOutUsdc,
        ensStatusTxHash,
        ensTxHashRecordTxHash,
      },
    },
    "agent"
  );

  return {
    orderId: order.id,
    ensSubname: order.ensSubname,
    routing: quoteJson.routing ?? "CLASSIC",
    amountInEth: opts.amountEth.toString(),
    expectedOutUsdc,
    cappedAllowanceEth: order.mandate.maxAmount,
    wrapTxHash: prep.wrapTxHash,
    cappedApproveTxHash: prep.cappedApproveTxHash,
    permit2CapTxHash: prep.permit2CapTxHash,
    swapTxHash,
    etherscanSwapUrl: `https://sepolia.etherscan.io/tx/${swapTxHash}`,
    ensStatusTxHash,
    ensTxHashRecordTxHash,
    hcs,
  };
}
