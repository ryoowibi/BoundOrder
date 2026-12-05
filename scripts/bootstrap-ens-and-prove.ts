import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  bytesToHex,
  encodeFunctionData,
  keccak256,
  parseAbi,
  stringToBytes,
  type Address,
  type Hex,
} from "viem";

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

loadEnvLocal();

import {
  ENSV2_SEPOLIA,
  ROLE_SET_TEXT,
  ethRegistrarAbi,
  permissionedResolverAbi,
} from "../src/ens/contracts";
import {
  dnsEncodeName,
  encodeSetTextCalldata,
  textKeyResource,
} from "../src/ens/encoding";
import {
  getOwnerWalletClient,
  getSepoliaPublicClient,
  getSignerAddresses,
} from "../src/ens/client";
import {
  agentSetOrderText,
  deployIsolatedOrderResolver,
  deployParentSubregistry,
  ensureMockUsdcBalance,
  grantAgentMutableKeys,
  hasAgentTextRole,
  proveAgentUnauthorizedRevertOnChain,
  readOrderTextRecord,
  registerParentEthName,
  resolveOrderViaUniversalResolver,
  revokeAgentMutableKeys,
  spawnOrderSubname,
} from "../src/ens/orders";

const multicallAbi = parseAbi([
  "function multicall(bytes[] calls) external returns (bytes[] results)",
]);

function saltFromTag(tag: string): bigint {
  return BigInt(keccak256(stringToBytes(tag)));
}

async function batchSetTexts(
  resolverAddress: Address,
  fullSubname: string,
  entries: Record<string, string>
): Promise<Hex> {
  const publicClient = getSepoliaPublicClient();
  const ownerWallet = getOwnerWalletClient();
  const calls = Object.entries(entries).map(([k, v]) =>
    encodeSetTextCalldata(fullSubname, k, v)
  );
  const hash = await ownerWallet.writeContract({
    address: resolverAddress,
    abi: multicallAbi,
    functionName: "multicall",
    args: [calls],
  });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

async function pickAvailableLabel(): Promise<string> {
  const publicClient = getSepoliaPublicClient();
  const candidates = [
    "boundorder",
    "boundorder-demo",
    `boundorder-${crypto.randomBytes(2).toString("hex")}`,
    `boundorder-${crypto.randomBytes(3).toString("hex")}`,
  ];
  for (const label of candidates) {
    const avail = await publicClient.readContract({
      address: ENSV2_SEPOLIA.registrar,
      abi: ethRegistrarAbi,
      functionName: "isAvailable",
      args: [label],
    });
    if (avail) return label;
  }
  throw new Error("Could not find available ENSv2 label");
}

async function main() {
  const { owner, agent } = getSignerAddresses();
  const runNonce = Date.now().toString();
  console.log("[1/8] Signers:", { owner, agent });

  // 1. Mint MockUSDC if needed
  const mintTxHash = await ensureMockUsdcBalance("100");
  console.log("[2/8] MockUSDC ready, mintTxHash:", mintTxHash ?? "already-funded");

  // 2. Pick available parent label & deploy subregistry + 3 isolated resolvers
  const parentLabel = await pickAvailableLabel();
  const parentName = `${parentLabel}.eth`;
  const order01Name = `order-01.${parentName}`;
  const order02Name = `order-02.${parentName}`;
  console.log("[3/8] Selected available ENSv2 parent:", parentName);

  const subregistry = await deployParentSubregistry(
    saltFromTag(`BoundOrder:subregistry:${parentName}:${runNonce}`)
  );
  const parentResolver = await deployIsolatedOrderResolver(
    saltFromTag(`BoundOrder:parentResolver:${parentName}:${runNonce}`)
  );
  const order01Resolver = await deployIsolatedOrderResolver(
    saltFromTag(`BoundOrder:order01Resolver:${order01Name}:${runNonce}`)
  );
  const order02Resolver = await deployIsolatedOrderResolver(
    saltFromTag(`BoundOrder:order02Resolver:${order02Name}:${runNonce}`)
  );
  console.log("[4/8] Deployed isolated proxies:", {
    subregistry: subregistry.subregistryAddress,
    parentResolver: parentResolver.resolverAddress,
    order01Resolver: order01Resolver.resolverAddress,
    order02Resolver: order02Resolver.resolverAddress,
  });

  // 3. Register parent .eth via commit-reveal (includes 68s wait)
  const secret = bytesToHex(crypto.randomBytes(32));
  console.log("[5/8] Registering parent .eth (commit + approve + 68s wait + reveal)...");
  const reg = await registerParentEthName({
    label: parentLabel,
    subregistry: subregistry.subregistryAddress,
    resolver: parentResolver.resolverAddress,
    secret,
  });
  console.log("[5/8] Parent registered! registerTxHash:", reg.registerTxHash);

  // 4. Spawn 2 subnames pointing to their own isolated PermissionedResolver proxies
  const spawn01Tx = await spawnOrderSubname({
    subregistry: subregistry.subregistryAddress,
    orderLabel: "order-01",
    isolatedResolver: order01Resolver.resolverAddress,
  });
  const spawn02Tx = await spawnOrderSubname({
    subregistry: subregistry.subregistryAddress,
    orderLabel: "order-02",
    isolatedResolver: order02Resolver.resolverAddress,
  });
  console.log("[6/8] Spawned 2 order subnames:", { spawn01Tx, spawn02Tx });

  // 5. Write owner-locked mandate keys + grant agent ONLY status & txHash on each resolver
  const mandate01Tx = await batchSetTexts(
    order01Resolver.resolverAddress,
    order01Name,
    {
      pair: "WHBAR/SAUCE",
      tokenIn: "0.0.15058",
      tokenOut: "0.0.1183558",
      maxAmount: "10",
      maxSlippageBps: "150",
      humanApprovalThreshold: "5",
      venue: "hedera_saucerswap",
      strategyIntent:
        "Swap WHBAR to SAUCE on SaucerSwap only when price impact <= 1.5% and reference price aligns.",
    }
  );
  const mandate02Tx = await batchSetTexts(
    order02Resolver.resolverAddress,
    order02Name,
    {
      pair: "WETH/USDC",
      tokenIn: "0xfff9976782d46cc05630d1f6ebab18b2324d6b14",
      tokenOut: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
      maxAmount: "0.002",
      maxSlippageBps: "150",
      humanApprovalThreshold: "0.001",
      venue: "uniswap_sepolia",
      strategyIntent:
        "Swap WETH to USDC on Uniswap Sepolia only when Chainlink deviation <= 1.5% and Permit2 cap holds.",
    }
  );

  const grant01Txs = await grantAgentMutableKeys(
    order01Resolver.resolverAddress,
    order01Name,
    agent
  );
  const grant02Txs = await grantAgentMutableKeys(
    order02Resolver.resolverAddress,
    order02Name,
    agent
  );
  console.log("[7/8] Owner mandates written & agent status/txHash roles granted.");

  // 6. Execute 3 on-chain proofs
  // Proof 1: Positive — Agent writes status="pending" & UniversalResolver resolves both subnames
  const agentWrite01Tx = await agentSetOrderText(
    order01Resolver.resolverAddress,
    order01Name,
    "status",
    "pending"
  );
  const agentWrite02Tx = await agentSetOrderText(
    order02Resolver.resolverAddress,
    order02Name,
    "status",
    "pending"
  );

  const [ur01, ur02] = await Promise.all([
    resolveOrderViaUniversalResolver(order01Name),
    resolveOrderViaUniversalResolver(order02Name),
  ]);
  const [read01Max, read01Status, read02Max, read02Status] = await Promise.all([
    readOrderTextRecord(order01Resolver.resolverAddress, order01Name, "maxAmount"),
    readOrderTextRecord(order01Resolver.resolverAddress, order01Name, "status"),
    readOrderTextRecord(order02Resolver.resolverAddress, order02Name, "maxAmount"),
    readOrderTextRecord(order02Resolver.resolverAddress, order02Name, "status"),
  ]);

  // Proof 2: Negative — Agent tries to escalate maxAmount on order-01 -> MUST REVERT on-chain
  const escalationProof = await proveAgentUnauthorizedRevertOnChain(
    order01Resolver.resolverAddress,
    order01Name,
    "maxAmount",
    "999999"
  );

  // Proof 3: Per-order Isolation Revoke — Revoke order-01 ONLY, verify order-01 reverts while order-02 succeeds
  const revoke01Txs = await revokeAgentMutableKeys(
    order01Resolver.resolverAddress,
    agent
  );
  const order01PostRevokeRevert = await proveAgentUnauthorizedRevertOnChain(
    order01Resolver.resolverAddress,
    order01Name,
    "status",
    "unauthorized_after_revoke"
  );
  const order02StillWorksTx = await agentSetOrderText(
    order02Resolver.resolverAddress,
    order02Name,
    "status",
    "pending_isolated_ok"
  );
  const [role01AfterRevoke, role02AfterRevoke] = await Promise.all([
    hasAgentTextRole(order01Resolver.resolverAddress, "status", agent),
    hasAgentTextRole(order02Resolver.resolverAddress, "status", agent),
  ]);

  // Re-grant order-01 & restore status="pending" so both orders are live for Milestones 3-6
  const regrant01Txs = await grantAgentMutableKeys(
    order01Resolver.resolverAddress,
    order01Name,
    agent
  );
  const restore02Tx = await agentSetOrderText(
    order02Resolver.resolverAddress,
    order02Name,
    "status",
    "pending"
  );

  // Update .env.local with deployed ENSv2 addresses
  upsertEnvValue("ENS_PARENT_NAME", parentName);
  upsertEnvValue("ENS_ORDER_01_SUBNAME", order01Name);
  upsertEnvValue("ENS_ORDER_01_RESOLVER", order01Resolver.resolverAddress);
  upsertEnvValue("ENS_ORDER_02_SUBNAME", order02Name);
  upsertEnvValue("ENS_ORDER_02_RESOLVER", order02Resolver.resolverAddress);
  upsertEnvValue("ENS_SUBREGISTRY", subregistry.subregistryAddress);

  const evidence = {
    network: "sepolia",
    timestamp: new Date().toISOString(),
    ownerAddress: owner,
    agentAddress: agent,
    parentName,
    subregistryAddress: subregistry.subregistryAddress,
    parentResolverAddress: parentResolver.resolverAddress,
    orders: {
      order01: {
        subname: order01Name,
        resolverAddress: order01Resolver.resolverAddress,
        universalResolverMatch:
          ur01.resolver.toLowerCase() ===
          order01Resolver.resolverAddress.toLowerCase(),
        resolvedMaxAmount: read01Max,
        resolvedStatus: read01Status,
        spawnTx: spawn01Tx,
        mandateTx: mandate01Tx,
        grantTxs: grant01Txs,
      },
      order02: {
        subname: order02Name,
        resolverAddress: order02Resolver.resolverAddress,
        universalResolverMatch:
          ur02.resolver.toLowerCase() ===
          order02Resolver.resolverAddress.toLowerCase(),
        resolvedMaxAmount: read02Max,
        resolvedStatus: read02Status,
        spawnTx: spawn02Tx,
        mandateTx: mandate02Tx,
        grantTxs: grant02Txs,
      },
    },
    registration: {
      mintMockUsdcTx: mintTxHash,
      commitTx: reg.commitTxHash,
      approveTx: reg.approveTxHash,
      registerTx: reg.registerTxHash,
    },
    proofs: {
      positiveAgentWrite01Tx: agentWrite01Tx,
      positiveAgentWrite02Tx: agentWrite02Tx,
      selfEscalationMaxAmountRevert: escalationProof,
      isolatedRevoke01Txs: revoke01Txs,
      postRevokeOrder01Revert: order01PostRevokeRevert,
      postRevokeOrder02StillSucceededTx: order02StillWorksTx,
      hasStatusRoleAfterRevoke: {
        order01: role01AfterRevoke,
        order02: role02AfterRevoke,
      },
      regrant01ForDemoTxs: regrant01Txs,
      restore02PendingTx: restore02Tx,
    },
  };

  fs.mkdirSync(path.resolve(process.cwd(), "docs"), { recursive: true });
  fs.writeFileSync(
    path.resolve(process.cwd(), "docs/ens-milestone-2-evidence.json"),
    JSON.stringify(evidence, null, 2) + "\n",
    "utf8"
  );

  console.log("[8/8] ALL 3 ENSv2 ON-CHAIN PROOFS COMPLETED!");
  console.log(JSON.stringify(evidence, null, 2));
}

main().catch((err) => {
  console.error("ENSv2 bootstrap error:", err);
  process.exit(1);
});
