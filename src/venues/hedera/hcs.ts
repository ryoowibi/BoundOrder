import { TopicId, TopicMessageSubmitTransaction } from "@hashgraph/sdk";
import { getServerEnv } from "@/config/env";
import {
  HEDERA_MIRROR_BASE,
  createHederaAgentClient,
  createHederaOwnerClient,
} from "@/venues/hedera/client";
import type { HcsReceipt } from "@/orders/schema";

export type HcsAuditEventType =
  | "AI_DECISION"
  | "ORDER_EXECUTED"
  | "ORDER_SCHEDULED"
  | "ORDER_APPROVED"
  | "ORDER_CANCELLED"
  | "ORDER_REACTIVATED"
  | "EAC_REVERT_PROVED";

export interface HcsAuditPayload {
  type: HcsAuditEventType;
  orderId: string;
  ensSubname: string;
  venue: string;
  summary: string;
  data?: Record<string, unknown>;
  timestamp?: string;
}

export interface DecodedHcsMessage {
  sequenceNumber: number;
  consensusTimestamp: string;
  rawText: string;
  parsed: Record<string, unknown> | null;
  hashscanUrl: string;
}

export function getHcsTopicId(): string {
  const env = getServerEnv();
  if (!env.HEDERA_HCS_TOPIC_ID) {
    throw new Error("Missing HEDERA_HCS_TOPIC_ID in environment");
  }
  return env.HEDERA_HCS_TOPIC_ID;
}

export async function submitHcsAuditLog(
  payload: HcsAuditPayload,
  signer: "agent" | "owner" = "agent"
): Promise<HcsReceipt> {
  const topicIdStr = getHcsTopicId();
  const client =
    signer === "owner" ? createHederaOwnerClient() : createHederaAgentClient();

  try {
    const body = JSON.stringify({
      ...payload,
      timestamp: payload.timestamp ?? new Date().toISOString(),
    });
    // Hedera HCS message size limit is 1024 bytes per chunk; keep single-chunk concise JSON
    const message = body.length > 980 ? body.slice(0, 977) + "..." : body;

    const tx = await new TopicMessageSubmitTransaction()
      .setTopicId(TopicId.fromString(topicIdStr))
      .setMessage(message)
      .execute(client);

    const receipt = await tx.getReceipt(client);
    const sequenceNumber = receipt.topicSequenceNumber?.toString() ?? "0";
    const transactionId = tx.transactionId.toString();

    return {
      topicId: topicIdStr,
      sequenceNumber,
      transactionId,
      hashscanUrl: `https://hashscan.io/testnet/topic/${topicIdStr}`,
    };
  } finally {
    client.close();
  }
}

export async function fetchRecentHcsMessages(
  limit = 15
): Promise<DecodedHcsMessage[]> {
  const topicIdStr = getHcsTopicId();
  const res = await fetch(
    `${HEDERA_MIRROR_BASE}/topics/${topicIdStr}/messages?limit=${limit}&order=desc`,
    { cache: "no-store" }
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch HCS messages (${res.status})`);
  }
  const json = (await res.json()) as {
    messages?: Array<{
      sequence_number: number;
      consensus_timestamp: string;
      message: string;
    }>;
  };
  const rows = json.messages ?? [];
  return rows.map((row) => {
    const rawText = Buffer.from(row.message, "base64").toString("utf8");
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
    return {
      sequenceNumber: row.sequence_number,
      consensusTimestamp: row.consensus_timestamp,
      rawText,
      parsed,
      hashscanUrl: `https://hashscan.io/testnet/topic/${topicIdStr}`,
    };
  });
}
