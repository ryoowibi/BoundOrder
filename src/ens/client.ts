import {
  createPublicClient,
  createWalletClient,
  http,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { getServerEnv } from "@/config/env";

function normalizePrivateKey(pk: string | undefined, label: string): Hex {
  if (!pk || !pk.trim()) {
    throw new Error(`Missing ${label} in environment`);
  }
  const clean = pk.trim();
  return (clean.startsWith("0x") ? clean : `0x${clean}`) as Hex;
}

export function getSepoliaPublicClient() {
  const env = getServerEnv();
  return createPublicClient({
    chain: sepolia,
    transport: http(env.SEPOLIA_RPC_URL),
  });
}

export function getOwnerWalletClient() {
  const env = getServerEnv();
  const account = privateKeyToAccount(
    normalizePrivateKey(env.OWNER_EVM_PRIVATE_KEY, "OWNER_EVM_PRIVATE_KEY")
  );
  return createWalletClient({
    account,
    chain: sepolia,
    transport: http(env.SEPOLIA_RPC_URL),
  });
}

export function getAgentWalletClient() {
  const env = getServerEnv();
  const account = privateKeyToAccount(
    normalizePrivateKey(env.AGENT_EVM_PRIVATE_KEY, "AGENT_EVM_PRIVATE_KEY")
  );
  return createWalletClient({
    account,
    chain: sepolia,
    transport: http(env.SEPOLIA_RPC_URL),
  });
}

export function getSignerAddresses(): { owner: Address; agent: Address } {
  const owner = getOwnerWalletClient().account.address;
  const agent = getAgentWalletClient().account.address;
  return { owner, agent };
}
