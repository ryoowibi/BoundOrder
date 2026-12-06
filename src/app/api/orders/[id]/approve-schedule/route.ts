import { NextResponse } from "next/server";
import { z } from "zod";
import { approveAndExecuteScheduledOrder } from "@/venues/hedera/saucerswap";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ApproveScheduleSchema = z.object({
  scheduleId: z.string().min(5),
  amountHbar: z.coerce.number().positive(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = ApproveScheduleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid payload" },
        { status: 400 }
      );
    }

    const receipt = await approveAndExecuteScheduledOrder({
      orderId: id,
      scheduleId: parsed.data.scheduleId,
      amountHbar: parsed.data.amountHbar,
    });

    return NextResponse.json({ ok: true, ...receipt });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
