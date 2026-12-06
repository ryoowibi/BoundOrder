import type {
  AIDecision,
  BoundOrder,
  DecisionAction,
  EnforcementCheck,
  EnforcementResult,
  ExecutionMode,
  SignalSnapshot,
} from "@/orders/schema";

const MAX_SIGNAL_AGE_MS = 120_000; // 2 minutes freshness window

export function enforceOrderDecision(
  order: BoundOrder,
  signals: SignalSnapshot,
  aiDecision: AIDecision
): EnforcementResult {
  const checks: EnforcementCheck[] = [];
  const violations: string[] = [];

  // 1. Live ENSv2 Role Check (cannot execute if owner revoked isolated resolver role)
  const hasEnsRole = Boolean(order.agentHasStatusRole && order.agentHasTxHashRole);
  checks.push({
    name: "ENSv2 Isolated Resolver Role",
    passed: hasEnsRole,
    detail: hasEnsRole
      ? `Agent holds status/txHash setter role on ${order.ensSubname}`
      : `REVOKED: Agent lacks setter role on ${order.ensSubname}`,
  });
  if (!hasEnsRole) {
    violations.push("ENSv2 agent role is revoked on this order's isolated resolver.");
  }

  // 2. Owner-locked maxAmount immutability check
  const maxAmountLocked = order.agentHasMaxAmountRole === false;
  checks.push({
    name: "ENSv2 Mandate Immutability",
    passed: maxAmountLocked,
    detail: maxAmountLocked
      ? "Agent does NOT have write role on maxAmount (EAC-locked to Owner)"
      : "Unexpected: Agent has write role on maxAmount",
  });
  if (!maxAmountLocked) {
    violations.push("Mandate key maxAmount is not locked against agent writes.");
  }

  // 3. Order Status Active Check
  const statusActive =
    order.status !== "cancelled" && order.status !== "filled";
  checks.push({
    name: "Order Lifecycle Active",
    passed: statusActive,
    detail: statusActive
      ? `Current ENSv2 status is "${order.status}"`
      : `Order is terminal ("${order.status}")`,
  });
  if (!statusActive) {
    violations.push(`Order status is terminal (${order.status}).`);
  }

  // 4. Signal Freshness Check
  const signalAgeMs = Date.now() - new Date(signals.capturedAtIso).getTime();
  const signalFresh = signalAgeMs >= -5_000 && signalAgeMs <= MAX_SIGNAL_AGE_MS;
  checks.push({
    name: "Signal Snapshot Freshness",
    passed: signalFresh,
    detail: `Captured ${Math.max(0, Math.round(signalAgeMs / 1000))}s ago (limit ${MAX_SIGNAL_AGE_MS / 1000}s)`,
  });
  if (!signalFresh) {
    violations.push("Market signal snapshot is stale.");
  }

  // 5. Slippage / Price Impact Bound
  const slippageOk =
    signals.estimatedPriceImpactBps <= order.mandate.maxSlippageBps;
  checks.push({
    name: "Slippage / Price Impact Bound",
    passed: slippageOk,
    detail: `Impact ${signals.estimatedPriceImpactBps} bps <= maxSlippageBps ${order.mandate.maxSlippageBps} bps`,
  });
  if (!slippageOk) {
    violations.push(
      `Estimated price impact (${signals.estimatedPriceImpactBps} bps) exceeds ENSv2 maxSlippageBps (${order.mandate.maxSlippageBps} bps).`
    );
  }

  // 6. Recommended Amount <= ENSv2 maxAmount
  const maxAmountNum = Number.parseFloat(order.mandate.maxAmount);
  const recAmountNum = Number.parseFloat(aiDecision.recommendedAmount);
  const isExecuteIntent =
    aiDecision.action === "EXECUTE_FULL" ||
    aiDecision.action === "EXECUTE_PARTIAL";

  const amountValid = isExecuteIntent
    ? Number.isFinite(recAmountNum) && recAmountNum > 0 && recAmountNum <= maxAmountNum
    : true;

  checks.push({
    name: "Amount Within ENSv2 maxAmount",
    passed: amountValid,
    detail: isExecuteIntent
      ? `Recommended ${aiDecision.recommendedAmount} <= ENSv2 cap ${order.mandate.maxAmount}`
      : `Non-execution action (${aiDecision.action}); cap ${order.mandate.maxAmount}`,
  });
  if (!amountValid) {
    violations.push(
      `AI recommendedAmount (${aiDecision.recommendedAmount}) violates ENSv2 maxAmount (${order.mandate.maxAmount}).`
    );
  }

  // Determine fail-closed final action & execution mode
  let finalAction: DecisionAction = aiDecision.action;
  let overriddenFromAi = false;

  if (!hasEnsRole || !maxAmountLocked || !statusActive || !amountValid) {
    finalAction = "REJECT";
    overriddenFromAi = aiDecision.action !== "REJECT";
  } else if (!signalFresh || !slippageOk) {
    if (isExecuteIntent) {
      finalAction = "WAIT_DEFER";
      overriddenFromAi = true;
    }
  }

  const thresholdNum = Number.parseFloat(order.mandate.humanApprovalThreshold);
  let executionMode: ExecutionMode = "NO_EXECUTION";
  let approvedAmount = "0";

  if (finalAction === "EXECUTE_FULL" || finalAction === "EXECUTE_PARTIAL") {
    approvedAmount = recAmountNum.toString();
    if (
      order.mandate.venue === "hedera_saucerswap" &&
      Number.isFinite(thresholdNum) &&
      recAmountNum > thresholdNum
    ) {
      executionMode = "SCHEDULED_APPROVAL";
    } else {
      executionMode = "AUTONOMOUS_SWAP";
    }
  }

  checks.push({
    name: "Human Approval Threshold",
    passed: true,
    detail:
      executionMode === "SCHEDULED_APPROVAL"
        ? `Amount ${approvedAmount} > threshold ${order.mandate.humanApprovalThreshold} → requires Hedera Scheduled Transaction owner signature`
        : executionMode === "AUTONOMOUS_SWAP"
          ? `Amount ${approvedAmount} eligible for direct bounded execution`
          : "No swap scheduled",
  });

  return {
    passed: violations.length === 0,
    finalAction,
    approvedAmount,
    executionMode,
    overriddenFromAi,
    violations,
    checks,
  };
}
