import {
  createPublicClient,
  formatUnits,
  http,
  parseAbi,
  parseUnits,
  type Address,
} from "viem";
import { getServerEnv } from "@/config/env";
import { getSepoliaPublicClient, getSignerAddresses } from "@/ens/client";
import {
  HEDERA_HASHIO_RPC,
  accountIdToEvmAddress,
  fetchHederaAccountSummary,
  fetchHederaCryptoAllowance,
  getHederaAgentConfig,
  getHederaOwnerConfig,
} from "@/venues/hedera/client";
import type { BoundOrder, SignalSnapshot } from "@/orders/schema";

const CHAINLINK_SEPOLIA_ETH_USD =
  "0x694AA1769357215DE4FAC081bf1f309aDC325306" as const;
const SEPOLIA_PERMIT2 =
  "0x000000000022D473030F116dDEE9F6B43aC78BA3" as const;
const SEPOLIA_UNIVERSAL_ROUTER =
  "0x3A9D48AB9751398BbFa63ad67599Bb04e4BdF98b" as const;

const chainlinkAbi = parseAbi([
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
]);

const erc20Abi = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
]);

const permit2Abi = parseAbi([
  "function allowance(address user, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)",
]);

const saucerswapRouterAbi = parseAbi([
  "function getAmountsOut(uint amountIn, address[] calldata path) view returns (uint[] memory amounts)",
]);

async function fetchCoinGeckoPrices(): Promise<{
  ethUsd?: number;
  hbarUsd?: number;
  sauceUsd?: number;
  updatedAtIso: string;
}> {
  try {
    const res = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=ethereum,hedera-hashgraph,saucerswap&vs_currencies=usd&include_last_updated_at=true",
      { cache: "no-store" }
    );
    if (!res.ok) {
      return { updatedAtIso: new Date().toISOString() };
    }
    const data = (await res.json()) as Record<
      string,
      { usd?: number; last_updated_at?: number }
    >;
    const ts =
      data["hedera-hashgraph"]?.last_updated_at ??
      data["ethereum"]?.last_updated_at ??
      Math.floor(Date.now() / 1000);
    return {
      ethUsd: data["ethereum"]?.usd,
      hbarUsd: data["hedera-hashgraph"]?.usd,
      sauceUsd: data["saucerswap"]?.usd,
      updatedAtIso: new Date(ts * 1000).toISOString(),
    };
  } catch {
    return { updatedAtIso: new Date().toISOString() };
  }
}

async function fetchChainlinkSepoliaEthUsd(): Promise<{
  price: number;
  updatedAtIso: string;
}> {
  const client = getSepoliaPublicClient();
  const [, answer, , updatedAt] = await client.readContract({
    address: CHAINLINK_SEPOLIA_ETH_USD,
    abi: chainlinkAbi,
    functionName: "latestRoundData",
  });
  return {
    price: Number(answer) / 1e8,
    updatedAtIso: new Date(Number(updatedAt) * 1000).toISOString(),
  };
}

async function collectHederaSaucerSwapSignals(
  order: BoundOrder
): Promise<SignalSnapshot> {
  const env = getServerEnv();
  const routerEvm = accountIdToEvmAddress(env.SAUCERSWAP_ROUTER_ID);
  const whbarEvm = accountIdToEvmAddress(order.mandate.tokenIn);
  const tokenOutEvm = accountIdToEvmAddress(order.mandate.tokenOut);

  const hederaClient = createPublicClient({
    transport: http(HEDERA_HASHIO_RPC),
  });

  const orderAmtHbar = Math.max(Number.parseFloat(order.mandate.maxAmount) || 1, 0.1);
  const orderAmtTinybars = BigInt(Math.round(orderAmtHbar * 1e8));
  const spotAmtTinybars = 10_000_000n; // 0.1 HBAR marginal probe

  const ownerCfg = getHederaOwnerConfig();
  const agentCfg = getHederaAgentConfig();

  const [spotAmounts, orderAmounts, cg, cryptoAllowance, agentSummary] =
    await Promise.all([
      hederaClient.readContract({
        address: routerEvm,
        abi: saucerswapRouterAbi,
        functionName: "getAmountsOut",
        args: [spotAmtTinybars, [whbarEvm, tokenOutEvm]],
      }),
      hederaClient.readContract({
        address: routerEvm,
        abi: saucerswapRouterAbi,
        functionName: "getAmountsOut",
        args: [orderAmtTinybars, [whbarEvm, tokenOutEvm]],
      }),
      fetchCoinGeckoPrices(),
      fetchHederaCryptoAllowance(ownerCfg.accountIdStr, agentCfg.accountIdStr),
      fetchHederaAccountSummary(agentCfg.accountIdStr),
    ]);

  // SAUCE and USDC on Hedera Testnet both have 6 decimals
  const outDecimals = 6;
  const spotOut = Number(formatUnits(spotAmounts[1], outDecimals));
  const orderOut = Number(formatUnits(orderAmounts[1], outDecimals));
  const spotRate = spotOut / 0.1; // tokenOut per 1 HBAR
  const execRate = orderOut / orderAmtHbar;

  const estimatedPriceImpactBps =
    spotRate > 0 && execRate < spotRate
      ? Math.round(((spotRate - execRate) / spotRate) * 10_000)
      : 0;

  let referencePrice = spotRate;
  let oracleSource = "SaucerSwap V1 On-Chain Marginal Spot";
  let referencePublishedAtIso = new Date().toISOString();

  if (
    order.mandate.pair.toUpperCase().includes("SAUCE") &&
    cg.hbarUsd &&
    cg.sauceUsd &&
    cg.sauceUsd > 0
  ) {
    referencePrice = Number((cg.hbarUsd / cg.sauceUsd).toFixed(6));
    oracleSource = "CoinGecko Live (HBAR/USD ÷ SAUCE/USD)";
    referencePublishedAtIso = cg.updatedAtIso;
  } else if (order.mandate.pair.toUpperCase().includes("USDC") && cg.hbarUsd) {
    referencePrice = cg.hbarUsd;
    oracleSource = "CoinGecko Live (HBAR/USD)";
    referencePublishedAtIso = cg.updatedAtIso;
  }

  const priceDeviationBps =
    referencePrice > 0
      ? Math.round((Math.abs(execRate - referencePrice) / referencePrice) * 10_000)
      : 0;

  // Remaining allowance is Hedera Native Crypto Allowance if granted, else Agent HBAR balance
  const effectiveAllowanceHbar =
    cryptoAllowance.amountHbar > 0
      ? cryptoAllowance.amountHbar
      : agentSummary.hbarBalance;
  const allowanceSource =
    cryptoAllowance.amountHbar > 0
      ? `Hedera Native HBAR Allowance (${ownerCfg.accountIdStr} → ${agentCfg.accountIdStr})`
      : `Hedera Agent HBAR Balance (${agentCfg.accountIdStr}; native allowance not yet granted)`;

  const orderToAllowanceRatio =
    effectiveAllowanceHbar > 0
      ? Number((orderAmtHbar / effectiveAllowanceHbar).toFixed(4))
      : 999;

  return {
    capturedAtIso: new Date().toISOString(),
    dexSource: `SaucerSwap V1 Router (${env.SAUCERSWAP_ROUTER_ID})`,
    dexQuotePrice: Number(execRate.toFixed(6)),
    dexExpectedOut: `${orderOut.toFixed(4)} ${order.mandate.pair.split("/")[1] ?? "OUT"}`,
    estimatedPriceImpactBps,
    oracleSource,
    referencePrice,
    referencePublishedAtIso,
    priceDeviationBps,
    allowanceSource,
    remainingAllowance: `${effectiveAllowanceHbar.toFixed(4)} HBAR`,
    orderToAllowanceRatio,
  };
}

async function collectUniswapSepoliaSignals(
  order: BoundOrder
): Promise<SignalSnapshot> {
  const env = getServerEnv();
  if (!env.UNISWAP_API_KEY) {
    throw new Error("Missing UNISWAP_API_KEY");
  }

  const { owner, agent } = getSignerAddresses();
  const publicClient = getSepoliaPublicClient();
  const tokenIn = order.mandate.tokenIn as Address;
  const tokenOut = order.mandate.tokenOut as Address;
  const orderAmtEth = Math.max(Number.parseFloat(order.mandate.maxAmount) || 0.001, 0.0001);
  const amountWei = parseUnits(orderAmtEth.toString(), 18);

  const [quoteRes, chainlink, cg, ownerWethBal, agentWethBal, permit2State, wethToPermit2] =
    await Promise.all([
      fetch("https://trade-api.gateway.uniswap.org/v1/quote", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": env.UNISWAP_API_KEY,
        },
        body: JSON.stringify({
          type: "EXACT_INPUT",
          tokenInChainId: env.UNISWAP_CHAIN_ID,
          tokenOutChainId: env.UNISWAP_CHAIN_ID,
          tokenIn,
          tokenOut,
          amount: amountWei.toString(),
          swapper: owner,
          slippageTolerance: Number((order.mandate.maxSlippageBps / 100).toFixed(2)),
        }),
        cache: "no-store",
      }),
      fetchChainlinkSepoliaEthUsd(),
      fetchCoinGeckoPrices(),
      publicClient.readContract({
        address: tokenIn,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [owner],
      }),
      publicClient.readContract({
        address: tokenIn,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [agent],
      }),
      publicClient.readContract({
        address: SEPOLIA_PERMIT2,
        abi: permit2Abi,
        functionName: "allowance",
        args: [owner, tokenIn, SEPOLIA_UNIVERSAL_ROUTER],
      }),
      publicClient.readContract({
        address: tokenIn,
        abi: erc20Abi,
        functionName: "allowance",
        args: [owner, SEPOLIA_PERMIT2],
      }),
    ]);

  if (!quoteRes.ok) {
    const errText = await quoteRes.text();
    throw new Error(`Uniswap Trading API /quote failed (${quoteRes.status}): ${errText.slice(0, 180)}`);
  }

  const quoteJson = (await quoteRes.json()) as {
    routing?: string;
    quote?: {
      output?: { amount?: string };
      priceImpact?: number;
    };
  };

  const outRaw = BigInt(quoteJson.quote?.output?.amount ?? "0");
  if (outRaw <= 0n) {
    throw new Error("Uniswap Trading API returned zero output amount");
  }

  const outUsdc = Number(formatUnits(outRaw, 6));
  const dexQuotePrice = Number((outUsdc / orderAmtEth).toFixed(2));
  const rawImpactPct = Math.abs(Number(quoteJson.quote?.priceImpact ?? 0));
  const estimatedPriceImpactBps = Math.round(rawImpactPct * 100);

  // Use Chainlink Sepolia ETH/USD as primary on-chain oracle; include CoinGecko context
  const referencePrice = Number(chainlink.price.toFixed(2));
  const oracleSource = cg.ethUsd
    ? `Chainlink Sepolia ETH/USD ($${referencePrice}) · CoinGecko ($${cg.ethUsd.toFixed(2)})`
    : `Chainlink Sepolia ETH/USD (${CHAINLINK_SEPOLIA_ETH_USD.slice(0, 10)}...)`;

  const priceDeviationBps =
    referencePrice > 0
      ? Math.round((Math.abs(dexQuotePrice - referencePrice) / referencePrice) * 10_000)
      : 0;

  const permit2Amt = permit2State[0];
  const permit2Exp = Number(permit2State[1]);
  const nowSec = Math.floor(Date.now() / 1000);
  const activePermit2 = permit2Exp > nowSec ? permit2Amt : 0n;
  const effectiveCapWei =
    activePermit2 > 0n
      ? activePermit2 < wethToPermit2
        ? activePermit2
        : wethToPermit2
      : wethToPermit2 > 0n
        ? wethToPermit2
        : ownerWethBal + agentWethBal;

  const effectiveCapEth = Number(formatUnits(effectiveCapWei, 18));
  const allowanceSource =
    activePermit2 > 0n
      ? `Sepolia Permit2 Capped Allowance (${SEPOLIA_PERMIT2.slice(0, 10)}...)`
      : wethToPermit2 > 0n
        ? `Sepolia WETH→Permit2 Allowance (Permit2 spender cap ready on swap)`
        : `Sepolia WETH Balance (Owner ${Number(formatUnits(ownerWethBal, 18)).toFixed(4)} + Agent ${Number(formatUnits(agentWethBal, 18)).toFixed(4)} WETH)`;

  const orderToAllowanceRatio =
    effectiveCapEth > 0
      ? Number((orderAmtEth / effectiveCapEth).toFixed(4))
      : 999;

  return {
    capturedAtIso: new Date().toISOString(),
    dexSource: `Uniswap Trading API (${quoteJson.routing ?? "CLASSIC"}, chain ${env.UNISWAP_CHAIN_ID})`,
    dexQuotePrice,
    dexExpectedOut: `${outUsdc.toFixed(4)} USDC`,
    estimatedPriceImpactBps,
    oracleSource,
    referencePrice,
    referencePublishedAtIso: chainlink.updatedAtIso,
    priceDeviationBps,
    allowanceSource,
    remainingAllowance: `${effectiveCapEth.toFixed(6)} WETH`,
    orderToAllowanceRatio,
  };
}

export async function collectLiveSignals(
  order: BoundOrder
): Promise<SignalSnapshot> {
  if (order.mandate.venue === "hedera_saucerswap") {
    return collectHederaSaucerSwapSignals(order);
  }
  return collectUniswapSepoliaSignals(order);
}
