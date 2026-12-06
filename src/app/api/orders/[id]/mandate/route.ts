import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ownerUpdateOrderMandateOnEns,
  readLiveBoundOrderFromEns,
} from "@/ens/loader";
import { grantHederaOrderAllowance } from "@/venues/hedera/saucerswap";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UpdateMandateSchema = z.object({
  maxAmount: z.string().min(1).optional(),
  maxSlippageBps: z.coerce.number().int().min(1).max(2000).optional(),
  humanApprovalThreshold: z.string().min(1).optional(),
  strategyIntent: z.string().min(5).max(280).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = UpdateMandateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid payload" },
        { status: 400 }
      );
    }

    const txHash = await ownerUpdateOrderMandateOnEns(id, parsed.data);
    const updatedOrder = await readLiveBoundOrderFromEns(id);

    // Sync Hedera native cap if maxAmount changed on order-01
    let hederaAllowanceTxId: string | undefined;
    if (
      updatedOrder.mandate.venue === "hedera_saucerswap" &&
      parsed.data.maxAmount !== undefined
    ) {
      const cap = Number.parseFloat(parsed.data.maxAmount);
      if (Number.isFinite(cap) && cap > 0) {
        const allow = await grantHederaOrderAllowance(cap);
        hederaAllowanceTxId = allow.transactionId;
      }
    }

    return NextResponse.json({
      ok: true,
      txHash,
      etherscanUrl: `https://sepolia.etherscan.io/tx/${txHash}`,
      hederaAllowanceTxId,
      order: updatedOrder,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
