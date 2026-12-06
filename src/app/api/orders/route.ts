import { NextResponse } from "next/server";
import { getServerEnv } from "@/config/env";
import { getSignerAddresses } from "@/ens/client";
import { readAllLiveBoundOrdersFromEns } from "@/ens/loader";
import { fetchRecentHcsMessages, getHcsTopicId } from "@/venues/hedera/hcs";
import { fetchPendingBoundOrderSchedules } from "@/venues/hedera/saucerswap";
import {
  fetchHederaAccountSummary,
  fetchHederaCryptoAllowance,
  fetchHederaTokenBalance,
  getHederaAgentConfig,
  getHederaOwnerConfig,
} from "@/venues/hedera/client";
import { getUniswapAllowanceStatus } from "@/venues/uniswap/trade";
import type { Address } from "viem";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  try {
    const env = getServerEnv();
    const { owner: evmOwner, agent: evmAgent } = getSignerAddresses();
    const hederaOwner = getHederaOwnerConfig();
    const hederaAgent = getHederaAgentConfig();

    const [
      orders,
      hcsMessages,
      pendingSchedules,
      hederaAllowance,
      agentHedera,
      agentSauce,
    ] = await Promise.all([
      readAllLiveBoundOrdersFromEns(),
      fetchRecentHcsMessages(12).catch(() => []),
      fetchPendingBoundOrderSchedules().catch(() => []),
      fetchHederaCryptoAllowance(
        hederaOwner.accountIdStr,
        hederaAgent.accountIdStr
      ).catch(() => ({ amountTinybars: 0n, amountHbar: 0 })),
      fetchHederaAccountSummary(hederaAgent.accountIdStr).catch(() => null),
      fetchHederaTokenBalance(hederaAgent.accountIdStr, "0.0.1183558").catch(
        () => null
      ),
    ]);

    const uniOrder = orders.find((o) => o.mandate.venue === "uniswap_sepolia");
    const uniswapAllowance = uniOrder
      ? await getUniswapAllowanceStatus(
          uniOrder.mandate.tokenIn as Address
        ).catch(() => null)
      : null;

    return NextResponse.json({
      ok: true,
      parentName: env.ENS_PARENT_NAME,
      hcsTopicId: getHcsTopicId(),
      hashscanTopicUrl: `https://hashscan.io/testnet/topic/${getHcsTopicId()}`,
      signers: {
        evmOwner,
        evmAgent,
        hederaOwner: hederaOwner.accountIdStr,
        hederaAgent: hederaAgent.accountIdStr,
      },
      balances: {
        hederaAgentHbar: agentHedera?.hbarBalance ?? null,
        hederaAgentSauce: agentSauce?.formatted ?? null,
        hederaOwnerToAgentAllowanceHbar: hederaAllowance.amountHbar,
        uniswapAllowance,
      },
      orders,
      hcsMessages,
      pendingSchedules,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
