import { NextResponse } from "next/server";
import { getIntegrationReadiness } from "@/config/env";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const readiness = getIntegrationReadiness();
    return NextResponse.json({
      service: "BoundOrder",
      milestone: "6-production-ready",
      timestamp: new Date().toISOString(),
      readiness,
    });
  } catch (error) {
    return NextResponse.json(
      {
        service: "BoundOrder",
        error: error instanceof Error ? error.message : "Unknown config error",
      },
      { status: 500 }
    );
  }
}
