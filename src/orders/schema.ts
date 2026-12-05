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
  dexQuotePrice: z.number().positive(),
  estimatedPriceImpactBps: z.number().nonnegative(),
  pythReferencePrice: z.number().positive(),
  pythPublishedAtIso: z.string().datetime(),
  priceDeviationBps: z.number().nonnegative(),
  remainingAllowance: z.string().min(1),
  orderToAllowanceRatio: z.number().min(0),
});
export type SignalSnapshot = z.infer<typeof SignalSnapshotSchema>;

export const AIDecisionSchema = z.object({
  action: DecisionActionSchema,
  recommendedAmount: z.string().min(1),
  reason: z.string().min(5).max(320),
  model: z.string().min(1),
  schemaVersion: z.literal("1.0"),
});
export type AIDecision = z.infer<typeof AIDecisionSchema>;

export const BoundOrderSchema = z.object({
  id: z.string().min(1),
  ensSubname: z.string().min(3),
  resolverAddress: z.string().optional(),
  mandate: OrderMandateSchema,
  status: OrderStatusSchema,
  lastTxHash: z.string().optional(),
  lastHcsSequence: z.string().optional(),
  lastDecision: AIDecisionSchema.optional(),
  lastSignals: SignalSnapshotSchema.optional(),
  updatedAtIso: z.string().datetime(),
});
export type BoundOrder = z.infer<typeof BoundOrderSchema>;
