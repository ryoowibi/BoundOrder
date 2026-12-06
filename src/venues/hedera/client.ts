import { AccountId, Client, PrivateKey } from "@hashgraph/sdk";
import { getServerEnv } from "@/config/env";

export const HEDERA_MIRROR_BASE = "https://testnet.mirrornode.hedera.com/api/v1";
export const HEDERA_HASHIO_RPC = "https://testnet.hashio.io/api";

export function parseHederaPrivateKey(raw: string | undefined, label: string): PrivateKey {
  if (!raw || !raw.trim()) {
    throw new Error(`Missing ${label} in environment`);
  }
  const clean = raw.trim();
  const hexNoPrefix = clean.startsWith("0x") ? clean.slice(2) : clean;
  if (/^[0-9a-fA-F]{64}$/.test(hexNoPrefix)) {
    return PrivateKey.fromStringECDSA(hexNoPrefix);
  }
  return PrivateKey.fromStringDer(clean);
}

export function getHederaOwnerConfig() {
  const env = getServerEnv();
  if (!env.HEDERA_OWNER_ACCOUNT_ID) {
    throw new Error("Missing HEDERA_OWNER_ACCOUNT_ID");
  }
  return {
    accountId: AccountId.fromString(env.HEDERA_OWNER_ACCOUNT_ID),
    accountIdStr: env.HEDERA_OWNER_ACCOUNT_ID,
    privateKey: parseHederaPrivateKey(
      env.HEDERA_OWNER_PRIVATE_KEY,
      "HEDERA_OWNER_PRIVATE_KEY"
    ),
  };
}

export function getHederaAgentConfig() {
  const env = getServerEnv();
  if (!env.HEDERA_AGENT_ACCOUNT_ID) {
    throw new Error("Missing HEDERA_AGENT_ACCOUNT_ID");
  }
  return {
    accountId: AccountId.fromString(env.HEDERA_AGENT_ACCOUNT_ID),
    accountIdStr: env.HEDERA_AGENT_ACCOUNT_ID,
    privateKey: parseHederaPrivateKey(
      env.HEDERA_AGENT_PRIVATE_KEY,
      "HEDERA_AGENT_PRIVATE_KEY"
    ),
  };
}

export function createHederaOwnerClient(): Client {
  const { accountId, privateKey } = getHederaOwnerConfig();
  return Client.forTestnet().setOperator(accountId, privateKey);
}

export function createHederaAgentClient(): Client {
  const { accountId, privateKey } = getHederaAgentConfig();
  return Client.forTestnet().setOperator(accountId, privateKey);
}

export function accountIdToEvmAddress(accountIdStr: string): `0x${string}` {
  const solidity = AccountId.fromString(accountIdStr).toSolidityAddress();
  return `0x${solidity.toLowerCase()}` as `0x${string}`;
}

export async function fetchHederaAccountSummary(accountIdStr: string): Promise<{
  accountId: string;
  evmAddress: string;
  hbarBalance: number;
  tinybars: bigint;
}> {
  const res = await fetch(`${HEDERA_MIRROR_BASE}/accounts/${accountIdStr}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Hedera mirror account lookup failed (${res.status})`);
  }
  const data = (await res.json()) as {
    account: string;
    evm_address?: string;
    balance?: { balance?: number };
  };
  const tinybars = BigInt(data.balance?.balance ?? 0);
  return {
    accountId: data.account ?? accountIdStr,
    evmAddress: data.evm_address ?? accountIdToEvmAddress(accountIdStr),
    hbarBalance: Number(tinybars) / 1e8,
    tinybars,
  };
}

export async function fetchHederaCryptoAllowance(
  ownerAccountId: string,
  spenderAccountId: string
): Promise<{ amountTinybars: bigint; amountHbar: number }> {
  const res = await fetch(
    `${HEDERA_MIRROR_BASE}/accounts/${ownerAccountId}/allowances/crypto?spender.id=${spenderAccountId}&limit=10`,
    { cache: "no-store" }
  );
  if (!res.ok) {
    return { amountTinybars: 0n, amountHbar: 0 };
  }
  const data = (await res.json()) as {
    allowances?: Array<{ spender: string; amount?: number; amount_granted?: number }>;
  };
  const match = data.allowances?.find((a) => a.spender === spenderAccountId);
  const tinybars = BigInt(match?.amount ?? 0);
  return {
    amountTinybars: tinybars,
    amountHbar: Number(tinybars) / 1e8,
  };
}

export async function fetchHederaTokenBalance(
  accountIdStr: string,
  tokenIdStr: string
): Promise<{ associated: boolean; rawBalance: bigint; decimals: number; formatted: string }> {
  const res = await fetch(
    `${HEDERA_MIRROR_BASE}/accounts/${accountIdStr}/tokens?token.id=${tokenIdStr}`,
    { cache: "no-store" }
  );
  if (!res.ok) {
    return { associated: false, rawBalance: 0n, decimals: 6, formatted: "0" };
  }
  const data = (await res.json()) as {
    tokens?: Array<{ token_id: string; balance: number; decimals: number }>;
  };
  const found = data.tokens?.find((t) => t.token_id === tokenIdStr);
  if (!found) {
    return { associated: false, rawBalance: 0n, decimals: 6, formatted: "0" };
  }
  const dec = found.decimals ?? 6;
  const raw = BigInt(found.balance ?? 0);
  return {
    associated: true,
    rawBalance: raw,
    decimals: dec,
    formatted: (Number(raw) / Math.pow(10, dec)).toFixed(Math.min(dec, 6)),
  };
}
