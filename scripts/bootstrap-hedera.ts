import fs from "node:fs";
import path from "node:path";
import {
  AccountCreateTransaction,
  Client,
  Hbar,
  PrivateKey,
  TopicCreateTransaction,
  TopicMessageSubmitTransaction,
} from "@hashgraph/sdk";

const envPath = path.resolve(process.cwd(), ".env.local");

function loadEnvLocal() {
  if (!fs.existsSync(envPath)) throw new Error(".env.local not found");
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i === -1) continue;
    const k = t.slice(0, i).trim();
    const v = t.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    if (!(k in process.env)) process.env[k] = v;
  }
}

function upsertEnvValue(key: string, value: string) {
  let content = fs.readFileSync(envPath, "utf8");
  const regex = new RegExp(`^${key}=.*$`, "m");
  if (regex.test(content)) {
    content = content.replace(regex, `${key}=${value}`);
  } else {
    content = content.trimEnd() + `\n${key}=${value}\n`;
  }
  fs.writeFileSync(envPath, content, "utf8");
}

const isPlaceholder = (v?: string) =>
  !v || v.trim().length === 0 || v.includes("xxxx") || v.includes("yyyy");

async function main() {
  loadEnvLocal();
  const ownerId = process.env.HEDERA_OWNER_ACCOUNT_ID;
  const ownerKeyRaw = process.env.HEDERA_OWNER_PRIVATE_KEY;
  if (isPlaceholder(ownerId) || isPlaceholder(ownerKeyRaw)) {
    throw new Error("HEDERA_OWNER_ACCOUNT_ID / HEDERA_OWNER_PRIVATE_KEY missing");
  }

  const ownerKey = PrivateKey.fromStringECDSA(ownerKeyRaw!.replace(/^0x/, ""));
  const client = Client.forTestnet();
  client.setOperator(ownerId!, ownerKey);

  const evidence: Record<string, unknown> = {
    network: "testnet",
    ownerAccountId: ownerId,
    timestamp: new Date().toISOString(),
  };

  // 1. Create Hedera Agent ECDSA account if missing
  if (
    isPlaceholder(process.env.HEDERA_AGENT_ACCOUNT_ID) ||
    isPlaceholder(process.env.HEDERA_AGENT_PRIVATE_KEY)
  ) {
    const agentKey = PrivateKey.generateECDSA();
    const tx = await new AccountCreateTransaction()
      .setKeyWithoutAlias(agentKey.publicKey)
      .setInitialBalance(new Hbar(50))
      .setAccountMemo("BoundOrder Agent Executor")
      .execute(client);
    const receipt = await tx.getReceipt(client);
    const agentAccountId = receipt.accountId?.toString();
    if (!agentAccountId) throw new Error("Failed to create Hedera agent account");

    // Persist private key ONLY to .env.local (never logged to stdout)
    upsertEnvValue("HEDERA_AGENT_ACCOUNT_ID", agentAccountId);
    upsertEnvValue("HEDERA_AGENT_PRIVATE_KEY", `0x${agentKey.toStringRaw()}`);
    evidence.agentAccountId = agentAccountId;
    evidence.agentCreateTxId = tx.transactionId.toString();
    evidence.agentInitialHbar = 50;
  } else {
    evidence.agentAccountId = process.env.HEDERA_AGENT_ACCOUNT_ID;
    evidence.agentReused = true;
  }

  // 2. Create HCS Audit Topic if missing
  let topicId = process.env.HEDERA_HCS_TOPIC_ID;
  if (isPlaceholder(topicId)) {
    const topicTx = await new TopicCreateTransaction()
      .setTopicMemo("BoundOrder AI Decision & Execution Audit Log")
      .execute(client);
    const topicReceipt = await topicTx.getReceipt(client);
    topicId = topicReceipt.topicId?.toString();
    if (!topicId) throw new Error("Failed to create HCS topic");

    upsertEnvValue("HEDERA_HCS_TOPIC_ID", topicId);
    evidence.hcsTopicId = topicId;
    evidence.hcsTopicCreateTxId = topicTx.transactionId.toString();
  } else {
    evidence.hcsTopicId = topicId;
    evidence.hcsTopicReused = true;
  }

  // 3. Submit 1 verifiable bootstrap audit event to HCS
  const msgPayload = JSON.stringify({
    protocol: "BoundOrder",
    event: "BOOTSTRAP_VERIFIED",
    ownerAccountId: ownerId,
    agentAccountId: evidence.agentAccountId,
    timestamp: new Date().toISOString(),
  });
  const submitTx = await new TopicMessageSubmitTransaction()
    .setTopicId(topicId!)
    .setMessage(msgPayload)
    .execute(client);
  const submitReceipt = await submitTx.getReceipt(client);

  evidence.hcsBootstrapSequence = submitReceipt.topicSequenceNumber?.toString();
  evidence.hcsBootstrapTxId = submitTx.transactionId.toString();
  evidence.hashscanTopicUrl = `https://hashscan.io/testnet/topic/${topicId}`;
  evidence.hashscanAgentUrl = `https://hashscan.io/testnet/account/${evidence.agentAccountId}`;

  fs.mkdirSync(path.resolve(process.cwd(), "docs"), { recursive: true });
  fs.writeFileSync(
    path.resolve(process.cwd(), "docs/hedera-bootstrap-evidence.json"),
    JSON.stringify(evidence, null, 2) + "\n",
    "utf8"
  );

  client.close();
  console.log("Hedera bootstrap completed (no secrets printed):");
  console.log(JSON.stringify(evidence, null, 2));
}

main().catch((err) => {
  console.error("Hedera bootstrap error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
