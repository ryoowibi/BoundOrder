import { NextResponse } from "next/server";
import { z } from "zod";
import { readLiveBoundOrderFromEns } from "@/ens/loader";
import {
  createScheduledApprovalOrder,
  executeSaucerSwapExactHbarForTokens,
} from "@/venues/hedera/saucerswap";
import { executeUniswapSepoliaSwap } from "@/venues/uniswap/trade";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ExecuteRequestSchema = z.object({
  amount: z.coerce.number().positive(),
  forceSchedule: z.boolean().optional(),
  useOwnerApprovedAllowance: z.boolean().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = ExecuteRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid amount" },
        { status: 400 }
      );
    }

    const order = await readLiveBoundOrderFromEns(id);
    const { amount, forceSchedule, useOwnerApprovedAllowance } = parsed.data;
    const threshold = Number.parseFloat(order.mandate.humanApprovalThreshold);

    if (order.mandate.venue === "hedera_saucerswap") {
      if (forceSchedule || (Number.isFinite(threshold) && amount > threshold)) {
        const scheduled = await createScheduledApprovalOrder({
          orderId: id,
          amountHbar: amount,
        });
        return NextResponse.json({
          ok: true,
          mode: "SCHEDULED_APPROVAL",
          scheduled,
        });
      }

      const swap = await executeSaucerSwapExactHbarForTokens({
        orderId: id,
        amountHbar: amount,
        useOwnerApprovedAllowance: useOwnerApprovedAllowance ?? true,
      });
      return NextResponse.json({
        ok: true,
        mode: "AUTONOMOUS_SWAP",
        swap,
      });
    }

    const swap = await executeUniswapSepoliaSwap({
      orderId: id,
      amountEth: amount,
    });
    return NextResponse.json({
      ok: true,
      mode: "AUTONOMOUS_SWAP",
      swap,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
