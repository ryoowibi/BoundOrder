import { parseAbi, type Address, type Hex } from "viem";
import { getServerEnv } from "@/config/env";
import {
  getOwnerWalletClient,
  getSepoliaPublicClient,
  getSignerAddresses,
} from "@/ens/client";
import { encodeSetTextCalldata } from "@/ens/encoding";
import {
  hasAgentTextRole,
  readOrderTextRecord,
  resolveOrderViaUniversalResolver,
} from "@/ens/orders";
import {
  OrderStatusSchema,
  OrderVenueSchema,
  type BoundOrder,
  type OrderMandate,
  type OrderStatus,
  type OrderVenue,
} from "@/orders/schema";

const multicallAbi = parseAbi([
  "function multicall(bytes[] calls) external returns (bytes[] results)",
]);

export interface OrderSlotConfig {
  id: "order-01" | "order-02";
  ensSubname: string;
  resolverAddress: Address;
}

export function getConfiguredOrderSlots(): OrderSlotConfig[] {
  const env = getServerEnv();
  const slots: OrderSlotConfig[] = [];

  if (env.ENS_ORDER_01_SUBNAME && env.ENS_ORDER_01_RESOLVER) {
    slots.push({
      id: "order-01",
      ensSubname: env.ENS_ORDER_01_SUBNAME,
      resolverAddress: env.ENS_ORDER_01_RESOLVER as Address,
    });
  }
  if (env.ENS_ORDER_02_SUBNAME && env.ENS_ORDER_02_RESOLVER) {
    slots.push({
      id: "order-02",
      ensSubname: env.ENS_ORDER_02_SUBNAME,
      resolverAddress: env.ENS_ORDER_02_RESOLVER as Address,
    });
  }
  return slots;
}

export function getOrderSlotById(orderId: string): OrderSlotConfig {
  const slot = getConfiguredOrderSlots().find((s) => s.id === orderId);
  if (!slot) {
    throw new Error(`Unknown or unconfigured order slot: ${orderId}`);
  }
  return slot;
}

export async function readLiveBoundOrderFromEns(
  orderId: string
): Promise<BoundOrder> {
  const slot = getOrderSlotById(orderId);
  const { agent } = getSignerAddresses();

  const [
    ur,
    pair,
    tokenIn,
    tokenOut,
    maxAmount,
    maxSlippageBpsRaw,
    humanApprovalThreshold,
    venueRaw,
    strategyIntent,
    statusRaw,
    txHash,
    agentHasStatusRole,
    agentHasTxHashRole,
    agentHasMaxAmountRole,
  ] = await Promise.all([
    resolveOrderViaUniversalResolver(slot.ensSubname),
    readOrderTextRecord(slot.resolverAddress, slot.ensSubname, "pair"),
    readOrderTextRecord(slot.resolverAddress, slot.ensSubname, "tokenIn"),
    readOrderTextRecord(slot.resolverAddress, slot.ensSubname, "tokenOut"),
    readOrderTextRecord(slot.resolverAddress, slot.ensSubname, "maxAmount"),
    readOrderTextRecord(slot.resolverAddress, slot.ensSubname, "maxSlippageBps"),
    readOrderTextRecord(
      slot.resolverAddress,
      slot.ensSubname,
      "humanApprovalThreshold"
    ),
    readOrderTextRecord(slot.resolverAddress, slot.ensSubname, "venue"),
    readOrderTextRecord(slot.resolverAddress, slot.ensSubname, "strategyIntent"),
    readOrderTextRecord(slot.resolverAddress, slot.ensSubname, "status"),
    readOrderTextRecord(slot.resolverAddress, slot.ensSubname, "txHash"),
    hasAgentTextRole(slot.resolverAddress, "status", agent),
    hasAgentTextRole(slot.resolverAddress, "txHash", agent),
    hasAgentTextRole(slot.resolverAddress, "maxAmount", agent),
  ]);

  const parsedVenue = OrderVenueSchema.safeParse(venueRaw);
  const venue: OrderVenue = parsedVenue.success
    ? parsedVenue.data
    : slot.id === "order-01"
      ? "hedera_saucerswap"
      : "uniswap_sepolia";

  const parsedStatus = OrderStatusSchema.safeParse(statusRaw);
  const status: OrderStatus = parsedStatus.success ? parsedStatus.data : "pending";

  const maxSlippageBps = Number.parseInt(maxSlippageBpsRaw || "150", 10);

  const mandate: OrderMandate = {
    pair: pair || (slot.id === "order-01" ? "WHBAR/SAUCE" : "WETH/USDC"),
    tokenIn:
      tokenIn ||
      (slot.id === "order-01"
        ? "0.0.15058"
        : "0xfff9976782d46cc05630d1f6ebab18b2324d6b14"),
    tokenOut:
      tokenOut ||
      (slot.id === "order-01"
        ? "0.0.1183558"
        : "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238"),
    maxAmount: maxAmount || (slot.id === "order-01" ? "10" : "0.002"),
    maxSlippageBps: Number.isFinite(maxSlippageBps) && maxSlippageBps > 0 ? maxSlippageBps : 150,
    humanApprovalThreshold:
      humanApprovalThreshold || (slot.id === "order-01" ? "5" : "0.001"),
    venue,
    strategyIntent:
      strategyIntent ||
      "Execute bounded swap only within live slippage and oracle tolerance.",
  };

  return {
    id: slot.id,
    ensSubname: slot.ensSubname,
    resolverAddress: slot.resolverAddress,
    universalResolverMatch:
      ur.resolver.toLowerCase() === slot.resolverAddress.toLowerCase(),
    agentHasStatusRole,
    agentHasTxHashRole,
    agentHasMaxAmountRole,
    mandate,
    status,
    lastTxHash: txHash || undefined,
    updatedAtIso: new Date().toISOString(),
  };
}

export async function readAllLiveBoundOrdersFromEns(): Promise<BoundOrder[]> {
  const slots = getConfiguredOrderSlots();
  return Promise.all(slots.map((s) => readLiveBoundOrderFromEns(s.id)));
}

export async function ownerUpdateOrderMandateOnEns(
  orderId: string,
  updates: Partial<{
    maxAmount: string;
    maxSlippageBps: number;
    humanApprovalThreshold: string;
    strategyIntent: string;
    status: OrderStatus;
  }>
): Promise<Hex> {
  const slot = getOrderSlotById(orderId);
  const publicClient = getSepoliaPublicClient();
  const ownerWallet = getOwnerWalletClient();

  const entries: Array<[string, string]> = [];
  if (updates.maxAmount !== undefined) entries.push(["maxAmount", updates.maxAmount]);
  if (updates.maxSlippageBps !== undefined) {
    entries.push(["maxSlippageBps", String(updates.maxSlippageBps)]);
  }
  if (updates.humanApprovalThreshold !== undefined) {
    entries.push(["humanApprovalThreshold", updates.humanApprovalThreshold]);
  }
  if (updates.strategyIntent !== undefined) {
    entries.push(["strategyIntent", updates.strategyIntent]);
  }
  if (updates.status !== undefined) entries.push(["status", updates.status]);

  if (entries.length === 0) {
    throw new Error("No mandate fields provided to update");
  }

  const calls = entries.map(([key, value]) =>
    encodeSetTextCalldata(slot.ensSubname, key, value)
  );

  const hash = await ownerWallet.writeContract({
    address: slot.resolverAddress,
    abi: multicallAbi,
    functionName: "multicall",
    args: [calls],
  });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}
