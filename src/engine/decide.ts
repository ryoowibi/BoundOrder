import { getServerEnv } from "@/config/env";
import {
  AIDecisionSchema,
  type AIDecision,
  type BoundOrder,
  type SignalSnapshot,
} from "@/orders/schema";

const SYSTEM_PROMPT = `You are BoundOrder's bounded DeFi execution analyst.
You receive:
1) An immutable ENSv2 order mandate (owner-signed bounds you CANNOT change).
2) Three live market signals (DEX quote & price impact, live reference oracle price & deviation, remaining allowance & order-size ratio).

Choose ONE action strictly from:
- "EXECUTE_FULL": market conditions and price impact are within mandate limits; recommend full maxAmount (or safe full amount).
- "EXECUTE_PARTIAL": conditions are acceptable but either impact/deviation is elevated or order exceeds humanApprovalThreshold and partial execution under threshold is wiser; recommend a smaller positive numeric string <= maxAmount.
- "WAIT_DEFER": live price impact exceeds maxSlippageBps, price deviation from reference oracle is unhealthy (>500 bps on mainnet-like pools or extreme testnet distortion when intent forbids it), or allowance is insufficient.
- "REJECT": order status is cancelled/filled or mandate cannot be safely fulfilled.

Rules:
- Output ONLY valid JSON matching:
  {"action":"EXECUTE_FULL|EXECUTE_PARTIAL|WAIT_DEFER|REJECT","recommendedAmount":"<decimal string>","reason":"<concise 1-2 sentence rationale citing the 3 live signals>"}
- Never recommend an amount greater than mandate.maxAmount.
- Note for testnets (Sepolia WETH/USDC or Hedera Testnet WHBAR/SAUCE): testnet DEX pools frequently trade at a different absolute price than mainnet oracles; focus primarily on estimatedPriceImpactBps <= maxSlippageBps, liquidity availability, and allowance health, while explicitly mentioning the observed oracle deviation in your reason.`;

export async function generateAiDecision(
  order: BoundOrder,
  signals: SignalSnapshot
): Promise<AIDecision> {
  const env = getServerEnv();
  const model = env.LLM_MODEL;

  if (!env.LLM_API_KEY) {
    return {
      action: "WAIT_DEFER",
      recommendedAmount: "0",
      reason: "Fail-closed: LLM_API_KEY is not configured on the server.",
      model,
      schemaVersion: "1.0",
    };
  }

  const userPayload = {
    orderId: order.id,
    ensSubname: order.ensSubname,
    status: order.status,
    agentHasEnsRole: Boolean(order.agentHasStatusRole && order.agentHasTxHashRole),
    mandate: order.mandate,
    signals,
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18_000);

    const res = await fetch(
      `${env.LLM_BASE_URL.replace(/\/$/, "")}/chat/completions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${env.LLM_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: JSON.stringify(userPayload) },
          ],
        }),
        signal: controller.signal,
        cache: "no-store",
      }
    );

    clearTimeout(timer);

    if (!res.ok) {
      const errBody = await res.text();
      return {
        action: "WAIT_DEFER",
        recommendedAmount: "0",
        reason: `Fail-closed: LLM provider returned HTTP ${res.status} (${errBody.slice(0, 120)}).`,
        model,
        schemaVersion: "1.0",
      };
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = json.choices?.[0]?.message?.content?.trim();
    if (!rawContent) {
      return {
        action: "WAIT_DEFER",
        recommendedAmount: "0",
        reason: "Fail-closed: LLM returned an empty completion.",
        model,
        schemaVersion: "1.0",
      };
    }

    // Strip optional markdown code fences if a provider ignores json_object formatting
    const cleaned = rawContent
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();

    const parsedJson = JSON.parse(cleaned) as Record<string, unknown>;
    const validated = AIDecisionSchema.safeParse({
      action: parsedJson.action,
      recommendedAmount: String(parsedJson.recommendedAmount ?? "0"),
      reason: String(parsedJson.reason ?? "").slice(0, 355),
      model,
      schemaVersion: "1.0",
    });

    if (!validated.success) {
      return {
        action: "WAIT_DEFER",
        recommendedAmount: "0",
        reason: `Fail-closed: malformed LLM decision JSON (${validated.error.issues[0]?.message ?? "schema mismatch"}).`,
        model,
        schemaVersion: "1.0",
      };
    }

    return validated.data;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      action: "WAIT_DEFER",
      recommendedAmount: "0",
      reason: `Fail-closed: LLM evaluation error (${msg.slice(0, 140)}).`,
      model,
      schemaVersion: "1.0",
    };
  }
}
