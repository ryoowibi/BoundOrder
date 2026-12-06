import { readLiveBoundOrderFromEns } from "@/ens/loader";
import { collectLiveSignals } from "@/engine/signals";
import { generateAiDecision } from "@/engine/decide";
import { enforceOrderDecision } from "@/engine/enforce";
import { submitHcsAuditLog } from "@/venues/hedera/hcs";
import type {
  AIDecision,
  BoundOrder,
  EnforcementResult,
  HcsReceipt,
  SignalSnapshot,
} from "@/orders/schema";

export interface OrderEvaluationOutput {
  order: BoundOrder;
  signals: SignalSnapshot;
  aiDecision: AIDecision;
  enforcement: EnforcementResult;
  hcs: HcsReceipt;
}

export async function evaluateOrderLive(
  orderId: string
): Promise<OrderEvaluationOutput> {
  const order = await readLiveBoundOrderFromEns(orderId);
  const signals = await collectLiveSignals(order);
  const aiDecision = await generateAiDecision(order, signals);
  const enforcement = enforceOrderDecision(order, signals, aiDecision);

  const hcs = await submitHcsAuditLog(
    {
      type: "AI_DECISION",
      orderId: order.id,
      ensSubname: order.ensSubname,
      venue: order.mandate.venue,
      summary: `${enforcement.finalAction} (${enforcement.approvedAmount}) — ${aiDecision.reason.slice(0, 160)}`,
      data: {
        aiAction: aiDecision.action,
        finalAction: enforcement.finalAction,
        executionMode: enforcement.executionMode,
        approvedAmount: enforcement.approvedAmount,
        overridden: enforcement.overriddenFromAi,
        dexPrice: signals.dexQuotePrice,
        impactBps: signals.estimatedPriceImpactBps,
        refPrice: signals.referencePrice,
        devBps: signals.priceDeviationBps,
        model: aiDecision.model,
      },
    },
    "agent"
  );

  return {
    order: {
      ...order,
      lastSignals: signals,
      lastDecision: aiDecision,
      lastEnforcement: enforcement,
      lastHcsSequence: hcs.sequenceNumber,
    },
    signals,
    aiDecision,
    enforcement,
    hcs,
  };
}
