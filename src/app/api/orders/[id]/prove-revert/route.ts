import { NextResponse } from "next/server";
import { proveEscalationRevertLive } from "@/orders/lifecycle";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const receipt = await proveEscalationRevertLive(id);
    return NextResponse.json({ ok: true, ...receipt });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
