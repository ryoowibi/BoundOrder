import {
  decodeAbiParameters,
  encodeFunctionData,
  parseUnits,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
} from "viem";
import {
  EAC_ALL_ROLES,
  ENSV2_SEPOLIA,
  ROLE_SET_TEXT,
  V2_DEFAULT_OWNER_ROLE_BITMAP,
  ethRegistrarAbi,
  mockUsdcAbi,
  permissionedResolverAbi,
  universalResolverAbi,
  userRegistryAbi,
  verifiableFactoryAbi,
} from "./contracts";
import {
  dnsEncodeName,
  encodeSetTextCalldata,
  encodeTextLookupCalldata,
  textKeyResource,
} from "./encoding";
import {
  getAgentWalletClient,
  getOwnerWalletClient,
  getSepoliaPublicClient,
} from "./client";

export const AGENT_MUTABLE_KEYS = ["status", "txHash"] as const;
export const OWNER_IMMUTABLE_MANDATE_KEYS = [
  "pair",
  "tokenIn",
  "tokenOut",
  "maxAmount",
  "maxSlippageBps",
  "humanApprovalThreshold",
  "venue",
  "strategyIntent",
] as const;

export async function ensureMockUsdcBalance(minUsdc = "100"): Promise<Hex | null> {
  const publicClient = getSepoliaPublicClient();
  const ownerWallet = getOwnerWalletClient();
  const target = parseUnits(minUsdc, 6);

  const current = await publicClient.readContract({
    address: ENSV2_SEPOLIA.paymentToken,
    abi: mockUsdcAbi,
    functionName: "balanceOf",
    args: [ownerWallet.account.address],
  });

  if (current >= target) return null;

  const hash = await ownerWallet.writeContract({
    address: ENSV2_SEPOLIA.paymentToken,
    abi: mockUsdcAbi,
    functionName: "mint",
    args: [ownerWallet.account.address, parseUnits("1000", 6)],
  });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

export async function deployVerifiableProxy(
  implementation: Address,
  salt: bigint,
  initializeData: Hex
): Promise<{ address: Address; txHash: Hex }> {
  const publicClient = getSepoliaPublicClient();
  const ownerWallet = getOwnerWalletClient();

  const { result: predictedAddress, request } =
    await publicClient.simulateContract({
      account: ownerWallet.account,
      address: ENSV2_SEPOLIA.resolverFactory,
      abi: verifiableFactoryAbi,
      functionName: "deployProxy",
      args: [implementation, salt, initializeData],
    });

  const txHash = await ownerWallet.writeContract(request);
  await publicClient.waitForTransactionReceipt({ hash: txHash });
  return { address: predictedAddress as Address, txHash };
}

export async function deployIsolatedOrderResolver(salt: bigint): Promise<{
  resolverAddress: Address;
  txHash: Hex;
}> {
  const ownerWallet = getOwnerWalletClient();
  const initData = encodeFunctionData({
    abi: permissionedResolverAbi,
    functionName: "initialize",
    args: [[{ account: ownerWallet.account.address, roleBitmap: EAC_ALL_ROLES }], []],
  });
  const { address, txHash } = await deployVerifiableProxy(
    ENSV2_SEPOLIA.resolverImplementation,
    salt,
    initData
  );
  return { resolverAddress: address, txHash };
}

export async function deployParentSubregistry(salt: bigint): Promise<{
  subregistryAddress: Address;
  txHash: Hex;
}> {
  const ownerWallet = getOwnerWalletClient();
  const initData = encodeFunctionData({
    abi: userRegistryAbi,
    functionName: "initialize",
    args: [[{ account: ownerWallet.account.address, roleBitmap: EAC_ALL_ROLES }]],
  });
  const { address, txHash } = await deployVerifiableProxy(
    ENSV2_SEPOLIA.subregistryImplementation,
    salt,
    initData
  );
  return { subregistryAddress: address, txHash };
}

export async function registerParentEthName(opts: {
  label: string;
  subregistry: Address;
  resolver: Address;
  durationSeconds?: bigint;
  secret: Hex;
}): Promise<{
  commitTxHash: Hex;
  approveTxHash: Hex;
  registerTxHash: Hex;
  priceUsdcUnits: bigint;
}> {
  const publicClient = getSepoliaPublicClient();
  const ownerWallet = getOwnerWalletClient();
  const duration = opts.durationSeconds ?? 31_536_000n; // 1 year

  const available = await publicClient.readContract({
    address: ENSV2_SEPOLIA.registrar,
    abi: ethRegistrarAbi,
    functionName: "isAvailable",
    args: [opts.label],
  });
  if (!available) {
    throw new Error(`ENSv2 label "${opts.label}.eth" is not available on Sepolia`);
  }

  const [base, premium] = await publicClient.readContract({
    address: ENSV2_SEPOLIA.registrar,
    abi: ethRegistrarAbi,
    functionName: "getRegisterPrice",
    args: [opts.label, duration, ENSV2_SEPOLIA.paymentToken],
  });
  const totalPrice = base + premium;

  const commitment = await publicClient.readContract({
    address: ENSV2_SEPOLIA.registrar,
    abi: ethRegistrarAbi,
    functionName: "makeCommitment",
    args: [
      opts.label,
      ownerWallet.account.address,
      opts.secret,
      opts.subregistry,
      opts.resolver,
      duration,
      zeroHash,
    ],
  });

  const commitTxHash = await ownerWallet.writeContract({
    address: ENSV2_SEPOLIA.registrar,
    abi: ethRegistrarAbi,
    functionName: "commit",
    args: [commitment],
  });
  await publicClient.waitForTransactionReceipt({ hash: commitTxHash });

  // Approve MockUSDC while commitment ages (>= 60s on ETHRegistrar)
  const approveTxHash = await ownerWallet.writeContract({
    address: ENSV2_SEPOLIA.paymentToken,
    abi: mockUsdcAbi,
    functionName: "approve",
    args: [ENSV2_SEPOLIA.registrar, totalPrice + parseUnits("5", 6)],
  });
  await publicClient.waitForTransactionReceipt({ hash: approveTxHash });

  // Wait 68 seconds to safely pass ENSv2 minimum commitment age
  await new Promise((resolve) => setTimeout(resolve, 68_000));

  const registerTxHash = await ownerWallet.writeContract({
    address: ENSV2_SEPOLIA.registrar,
    abi: ethRegistrarAbi,
    functionName: "register",
    args: [
      opts.label,
      ownerWallet.account.address,
      opts.secret,
      opts.subregistry,
      opts.resolver,
      duration,
      ENSV2_SEPOLIA.paymentToken,
      zeroHash,
    ],
  });
  await publicClient.waitForTransactionReceipt({ hash: registerTxHash });

  return {
    commitTxHash,
    approveTxHash,
    registerTxHash,
    priceUsdcUnits: totalPrice,
  };
}

export async function spawnOrderSubname(opts: {
  subregistry: Address;
  orderLabel: string;
  isolatedResolver: Address;
  durationSeconds?: bigint;
}): Promise<Hex> {
  const publicClient = getSepoliaPublicClient();
  const ownerWallet = getOwnerWalletClient();
  const block = await publicClient.getBlock();
  const expiry = block.timestamp + (opts.durationSeconds ?? 31_536_000n);

  const hash = await ownerWallet.writeContract({
    address: opts.subregistry,
    abi: userRegistryAbi,
    functionName: "register",
    args: [
      opts.orderLabel,
      ownerWallet.account.address,
      zeroAddress,
      opts.isolatedResolver,
      V2_DEFAULT_OWNER_ROLE_BITMAP,
      expiry,
    ],
  });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

export async function ownerSetOrderText(
  resolverAddress: Address,
  fullSubname: string,
  key: string,
  value: string
): Promise<Hex> {
  const publicClient = getSepoliaPublicClient();
  const ownerWallet = getOwnerWalletClient();
  const hash = await ownerWallet.writeContract({
    address: resolverAddress,
    abi: permissionedResolverAbi,
    functionName: "setText",
    args: [dnsEncodeName(fullSubname), key, value],
  });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

export async function grantAgentMutableKeys(
  resolverAddress: Address,
  fullSubname: string,
  agentAddress: Address
): Promise<Record<string, Hex>> {
  const publicClient = getSepoliaPublicClient();
  const ownerWallet = getOwnerWalletClient();
  const hashes: Record<string, Hex> = {};

  for (const key of AGENT_MUTABLE_KEYS) {
    const setter = encodeSetTextCalldata(fullSubname, key, "");
    const hash = await ownerWallet.writeContract({
      address: resolverAddress,
      abi: permissionedResolverAbi,
      functionName: "grantSetterRoles",
      args: [setter, agentAddress],
    });
    await publicClient.waitForTransactionReceipt({ hash });
    hashes[key] = hash;
  }
  return hashes;
}

export async function revokeAgentMutableKeys(
  resolverAddress: Address,
  agentAddress: Address
): Promise<Record<string, Hex>> {
  const publicClient = getSepoliaPublicClient();
  const ownerWallet = getOwnerWalletClient();
  const hashes: Record<string, Hex> = {};

  for (const key of AGENT_MUTABLE_KEYS) {
    const hash = await ownerWallet.writeContract({
      address: resolverAddress,
      abi: permissionedResolverAbi,
      functionName: "revokeRoles",
      args: [textKeyResource(key), ROLE_SET_TEXT, agentAddress],
    });
    await publicClient.waitForTransactionReceipt({ hash });
    hashes[key] = hash;
  }
  return hashes;
}

export async function agentSetOrderText(
  resolverAddress: Address,
  fullSubname: string,
  key: string,
  value: string
): Promise<Hex> {
  const publicClient = getSepoliaPublicClient();
  const agentWallet = getAgentWalletClient();
  const hash = await agentWallet.writeContract({
    address: resolverAddress,
    abi: permissionedResolverAbi,
    functionName: "setText",
    args: [dnsEncodeName(fullSubname), key, value],
  });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

/**
 * Intentionally broadcasts an unauthorized setText from the Agent signer with an explicit gas limit
 * so the on-chain revert receipt is permanently verifiable on Sepolia Etherscan.
 */
export async function proveAgentUnauthorizedRevertOnChain(
  resolverAddress: Address,
  fullSubname: string,
  forbiddenKey: string,
  maliciousValue: string
): Promise<{
  simulationError: string;
  revertedTxHash: Hex;
  receiptStatus: "reverted" | "success";
}> {
  const publicClient = getSepoliaPublicClient();
  const agentWallet = getAgentWalletClient();
  let simulationError = "none";

  try {
    await publicClient.simulateContract({
      account: agentWallet.account,
      address: resolverAddress,
      abi: permissionedResolverAbi,
      functionName: "setText",
      args: [dnsEncodeName(fullSubname), forbiddenKey, maliciousValue],
    });
  } catch (err) {
    simulationError = (err instanceof Error ? err.message : String(err)).slice(
      0,
      260
    );
  }

  const revertedTxHash = await agentWallet.writeContract({
    address: resolverAddress,
    abi: permissionedResolverAbi,
    functionName: "setText",
    args: [dnsEncodeName(fullSubname), forbiddenKey, maliciousValue],
    gas: 160_000n,
  });

  const receipt = await publicClient.waitForTransactionReceipt({
    hash: revertedTxHash,
  });

  return {
    simulationError,
    revertedTxHash,
    receiptStatus: receipt.status,
  };
}

export async function resolveOrderViaUniversalResolver(fullSubname: string) {
  const publicClient = getSepoliaPublicClient();
  const [resolver, node] = await publicClient.readContract({
    address: ENSV2_SEPOLIA.universalResolver,
    abi: universalResolverAbi,
    functionName: "findResolver",
    args: [dnsEncodeName(fullSubname)],
  });
  return { resolver: resolver as Address, node };
}

export async function readOrderTextRecord(
  resolverAddress: Address,
  fullSubname: string,
  key: string
): Promise<string> {
  const publicClient = getSepoliaPublicClient();
  const raw = await publicClient.readContract({
    address: resolverAddress,
    abi: permissionedResolverAbi,
    functionName: "resolve",
    args: [dnsEncodeName(fullSubname), encodeTextLookupCalldata(fullSubname, key)],
  });
  if (!raw || raw === "0x") return "";
  const [decoded] = decodeAbiParameters([{ type: "string" }], raw);
  return decoded;
}

export async function hasAgentTextRole(
  resolverAddress: Address,
  key: string,
  agentAddress: Address
): Promise<boolean> {
  const publicClient = getSepoliaPublicClient();
  return publicClient.readContract({
    address: resolverAddress,
    abi: permissionedResolverAbi,
    functionName: "hasRoles",
    args: [textKeyResource(key), ROLE_SET_TEXT, agentAddress],
  });
}
