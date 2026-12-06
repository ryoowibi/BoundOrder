import { z } from "zod";

export const OrderVenueSchema = z.enum([
  "hedera_saucerswap",
  "uniswap_sepolia",
]);
export type OrderVenue = z.infer<typeof OrderVenueSchema>;

export const OrderStatusSchema = z.enum([
  "pending",
  "wait_defer",
  "awaiting_human_approval",
  "filled",
  "cancelled",
  "rejected",
]);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const DecisionActionSchema = z.enum([
  "EXECUTE_FULL",
  "EXECUTE_PARTIAL",
  "WAIT_DEFER",
  "REJECT",
]);
export type DecisionAction = z.infer<typeof DecisionActionSchema>;

export const OrderMandateSchema = z.object({
  pair: z.string().min(3),
  tokenIn: z.string().min(1),
  tokenOut: z.string().min(1),
  maxAmount: z.string().min(1),
  maxSlippageBps: z.number().int().min(1).max(2000),
  humanApprovalThreshold: z.string().min(1),
  venue: OrderVenueSchema,
  strategyIntent: z.string().min(5).max(280),
});
export type OrderMandate = z.infer<typeof OrderMandateSchema>;

export const SignalSnapshotSchema = z.object({
  capturedAtIso: z.string().datetime(),
  dexSource: z.string().min(1),
  dexQuotePrice: z.number().positive(),
  dexExpectedOut: z.string().min(1),
  estimatedPriceImpactBps: z.number().nonnegative(),
  oracleSource: z.string().min(1),
  referencePrice: z.number().positive(),
  referencePublishedAtIso: z.string().datetime(),
  priceDeviationBps: z.number().nonnegative(),
  allowanceSource: z.string().min(1),
  remainingAllowance: z.string().min(1),
  orderToAllowanceRatio: z.number().min(0),
});
export type SignalSnapshot = z.infer<typeof SignalSnapshotSchema>;

export const AIDecisionSchema = z.object({
  action: DecisionActionSchema,
  recommendedAmount: z.string().min(1),
  reason: z.string().min(5).max(360),
  model: z.string().min(1),
  schemaVersion: z.literal("1.0"),
});
export type AIDecision = z.infer<typeof AIDecisionSchema>;

export const EnforcementCheckSchema = z.object({
  name: z.string(),
  passed: z.boolean(),
  detail: z.string(),
});
export type EnforcementCheck = z.infer<typeof EnforcementCheckSchema>;

export const ExecutionModeSchema = z.enum([
  "AUTONOMOUS_SWAP",
  "SCHEDULED_APPROVAL",
  "NO_EXECUTION",
]);
export type ExecutionMode = z.infer<typeof ExecutionModeSchema>;

export const EnforcementResultSchema = z.object({
  passed: z.boolean(),
  finalAction: DecisionActionSchema,
  approvedAmount: z.string(),
  executionMode: ExecutionModeSchema,
  overriddenFromAi: z.boolean(),
  violations: z.array(z.string()),
  checks: z.array(EnforcementCheckSchema),
});
export type EnforcementResult = z.infer<typeof EnforcementResultSchema>;

export const HcsReceiptSchema = z.object({
  topicId: z.string(),
  sequenceNumber: z.string(),
  transactionId: z.string(),
  hashscanUrl: z.string().url(),
});
export type HcsReceipt = z.infer<typeof HcsReceiptSchema>;

export const BoundOrderSchema = z.object({
  id: z.string().min(1),
  ensSubname: z.string().min(3),
  resolverAddress: z.string().optional(),
  universalResolverMatch: z.boolean().optional(),
  agentHasStatusRole: z.boolean().optional(),
  agentHasTxHashRole: z.boolean().optional(),
  agentHasMaxAmountRole: z.boolean().optional(),
  mandate: OrderMandateSchema,
  status: OrderStatusSchema,
  lastTxHash: z.string().optional(),
  lastHcsSequence: z.string().optional(),
  lastDecision: AIDecisionSchema.optional(),
  lastEnforcement: EnforcementResultSchema.optional(),
  lastSignals: SignalSnapshotSchema.optional(),
  updatedAtIso: z.string().datetime(),
});
export type BoundOrder = z.infer<typeof BoundOrderSchema>;
