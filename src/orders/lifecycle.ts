import type { Address, Hex } from "viem";
import { getSignerAddresses } from "@/ens/client";
import {
  getOrderSlotById,
  ownerUpdateOrderMandateOnEns,
  readLiveBoundOrderFromEns,
} from "@/ens/loader";
import {
  grantAgentMutableKeys,
  proveAgentUnauthorizedRevertOnChain,
  revokeAgentMutableKeys,
} from "@/ens/orders";
import { submitHcsAuditLog } from "@/venues/hedera/hcs";
import {
  grantHederaOrderAllowance,
  revokeHederaOrderAllowance,
  type HederaAllowanceReceipt,
} from "@/venues/hedera/saucerswap";
import {
  revokeUniswapCappedPermit2,
  type UniswapRevokeReceipt,
} from "@/venues/uniswap/trade";
import type { HcsReceipt } from "@/orders/schema";

export interface IsolatedCancelReceipt {
  orderId: string;
  ensSubname: string;
  resolverAddress: Address;
  ensStatusCancelledTxHash: Hex;
  ensRevokeRoleTxHashes: Record<string, Hex>;
  hederaAllowanceRevoke?: HederaAllowanceReceipt;
  uniswapAllowanceRevoke?: UniswapRevokeReceipt;
  hcs: HcsReceipt;
}

export interface IsolatedReactivateReceipt {
  orderId: string;
  ensSubname: string;
  resolverAddress: Address;
  ensStatusPendingTxHash: Hex;
  ensGrantRoleTxHashes: Record<string, Hex>;
  hederaAllowanceGrant?: HederaAllowanceReceipt;
  hcs: HcsReceipt;
}

export async function cancelOrderIsolated(
  orderId: string
): Promise<IsolatedCancelReceipt> {
  const order = await readLiveBoundOrderFromEns(orderId);
  const slot = getOrderSlotById(order.id);
  const { agent } = getSignerAddresses();

  // 1. Mark ENSv2 status="cancelled" as Owner
  const ensStatusCancelledTxHash = await ownerUpdateOrderMandateOnEns(order.id, {
    status: "cancelled",
  });

  // 2. Revoke agent mutable setter roles ONLY on this order's isolated PermissionedResolver
  const ensRevokeRoleTxHashes = await revokeAgentMutableKeys(
    slot.resolverAddress,
    agent
  );

  // 3. Venue-level spend cap revocation
  let hederaAllowanceRevoke: HederaAllowanceReceipt | undefined;
  let uniswapAllowanceRevoke: UniswapRevokeReceipt | undefined;

  if (order.mandate.venue === "hedera_saucerswap") {
    hederaAllowanceRevoke = await revokeHederaOrderAllowance();
  } else {
    uniswapAllowanceRevoke = await revokeUniswapCappedPermit2(
      order.mandate.tokenIn as Address
    );
  }

  // 4. Immutable HCS audit log
  const hcs = await submitHcsAuditLog(
    {
      type: "ORDER_CANCELLED",
      orderId: order.id,
      ensSubname: order.ensSubname,
      venue: order.mandate.venue,
      summary: `Owner cancelled ${order.ensSubname}: isolated ENSv2 roles & venue allowance revoked`,
      data: {
        ensStatusCancelledTxHash,
        ensRevokeRoleTxHashes,
        hederaRevokeTxId: hederaAllowanceRevoke?.transactionId,
        uniswapWethRevokeTx: uniswapAllowanceRevoke?.wethRevokeTxHash,
        uniswapPermit2RevokeTx: uniswapAllowanceRevoke?.permit2RevokeTxHash,
      },
    },
    "owner"
  );

  return {
    orderId: order.id,
    ensSubname: order.ensSubname,
    resolverAddress: slot.resolverAddress,
    ensStatusCancelledTxHash,
    ensRevokeRoleTxHashes,
    hederaAllowanceRevoke,
    uniswapAllowanceRevoke,
    hcs,
  };
}

export async function reactivateOrderIsolated(
  orderId: string
): Promise<IsolatedReactivateReceipt> {
  const order = await readLiveBoundOrderFromEns(orderId);
  const slot = getOrderSlotById(order.id);
  const { agent } = getSignerAddresses();

  const ensGrantRoleTxHashes = await grantAgentMutableKeys(
    slot.resolverAddress,
    order.ensSubname,
    agent
  );

  const ensStatusPendingTxHash = await ownerUpdateOrderMandateOnEns(order.id, {
    status: "pending",
  });

  let hederaAllowanceGrant: HederaAllowanceReceipt | undefined;
  if (order.mandate.venue === "hedera_saucerswap") {
    const capHbar = Number.parseFloat(order.mandate.maxAmount) || 10;
    hederaAllowanceGrant = await grantHederaOrderAllowance(capHbar);
  }

  const hcs = await submitHcsAuditLog(
    {
      type: "ORDER_REACTIVATED",
      orderId: order.id,
      ensSubname: order.ensSubname,
      venue: order.mandate.venue,
      summary: `Owner reactivated ${order.ensSubname} with isolated ENSv2 status/txHash roles`,
      data: {
        ensGrantRoleTxHashes,
        ensStatusPendingTxHash,
        hederaGrantTxId: hederaAllowanceGrant?.transactionId,
      },
    },
    "owner"
  );

  return {
    orderId: order.id,
    ensSubname: order.ensSubname,
    resolverAddress: slot.resolverAddress,
    ensStatusPendingTxHash,
    ensGrantRoleTxHashes,
    hederaAllowanceGrant,
    hcs,
  };
}

export async function proveEscalationRevertLive(orderId: string) {
  const order = await readLiveBoundOrderFromEns(orderId);
  const slot = getOrderSlotById(order.id);
  const proof = await proveAgentUnauthorizedRevertOnChain(
    slot.resolverAddress,
    order.ensSubname,
    "maxAmount",
    "999999"
  );

  const reverted = proof.receiptStatus === "reverted";

  const hcs = await submitHcsAuditLog(
    {
      type: "EAC_REVERT_PROVED",
      orderId: order.id,
      ensSubname: order.ensSubname,
      venue: order.mandate.venue,
      summary: `Agent attempted maxAmount=999999 on ${order.ensSubname} -> REVERTED on-chain (EACUnauthorizedAccountRoles)`,
      data: {
        revertedTxHash: proof.revertedTxHash,
        reverted,
        reason: proof.simulationError,
      },
    },
    "agent"
  );

  return {
    orderId: order.id,
    ensSubname: order.ensSubname,
    resolverAddress: slot.resolverAddress,
    attemptedKey: "maxAmount",
    attemptedValue: "999999",
    reverted,
    txHash: proof.revertedTxHash,
    etherscanUrl: `https://sepolia.etherscan.io/tx/${proof.revertedTxHash}`,
    reason: proof.simulationError,
    hcs,
  };
}
