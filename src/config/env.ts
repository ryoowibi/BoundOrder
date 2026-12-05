import { z } from "zod";

const serverEnvSchema = z.object({
  // EVM Sepolia (ENSv2 + Uniswap)
  SEPOLIA_RPC_URL: z
    .string()
    .url()
    .default("https://ethereum-sepolia-rpc.publicnode.com"),
  OWNER_EVM_PRIVATE_KEY: z.string().optional(),
  AGENT_EVM_PRIVATE_KEY: z.string().optional(),
  ENS_PARENT_NAME: z.string().default("boundorder-demo.eth"),
  ENS_ORDER_01_SUBNAME: z.string().optional(),
  ENS_ORDER_01_RESOLVER: z.string().optional(),
  ENS_ORDER_02_SUBNAME: z.string().optional(),
  ENS_ORDER_02_RESOLVER: z.string().optional(),

  // Uniswap Trading API
  UNISWAP_API_KEY: z.string().optional(),
  UNISWAP_CHAIN_ID: z.coerce.number().int().default(11155111),

  // Hedera Testnet
  HEDERA_NETWORK: z.enum(["testnet", "mainnet"]).default("testnet"),
  HEDERA_OWNER_ACCOUNT_ID: z.string().optional(),
  HEDERA_OWNER_PRIVATE_KEY: z.string().optional(),
  HEDERA_AGENT_ACCOUNT_ID: z.string().optional(),
  HEDERA_AGENT_PRIVATE_KEY: z.string().optional(),
  HEDERA_HCS_TOPIC_ID: z.string().optional(),
  SAUCERSWAP_ROUTER_ID: z.string().default("0.0.19264"),
  SAUCERSWAP_WHBAR_ID: z.string().default("0.0.15058"),

  // Pyth Hermes (public reference price feed)
  PYTH_HERMES_URL: z.string().url().default("https://hermes.pyth.network"),

  // LLM Provider (server-side only)
  LLM_PROVIDER: z.string().default("openai"),
  LLM_BASE_URL: z.string().url().default("https://api.openai.com/v1"),
  LLM_MODEL: z.string().default("gpt-4o-mini"),
  LLM_API_KEY: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function getServerEnv(): ServerEnv {
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `Invalid environment configuration: ${parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")}`
    );
  }
  return parsed.data;
}

const isFilled = (value?: string): boolean =>
  typeof value === "string" &&
  value.trim().length > 0 &&
  !value.includes("xxxxxx") &&
  !value.includes("yyyyyy");

export function getIntegrationReadiness() {
  const env = getServerEnv();

  const evm = {
    rpcConfigured: isFilled(env.SEPOLIA_RPC_URL),
    ownerKeySet: isFilled(env.OWNER_EVM_PRIVATE_KEY),
    agentKeySet: isFilled(env.AGENT_EVM_PRIVATE_KEY),
    ensParentName: env.ENS_PARENT_NAME,
    ready:
      isFilled(env.SEPOLIA_RPC_URL) &&
      isFilled(env.OWNER_EVM_PRIVATE_KEY) &&
      isFilled(env.AGENT_EVM_PRIVATE_KEY),
  };

  const hedera = {
    network: env.HEDERA_NETWORK,
    ownerConfigured:
      isFilled(env.HEDERA_OWNER_ACCOUNT_ID) &&
      isFilled(env.HEDERA_OWNER_PRIVATE_KEY),
    agentConfigured:
      isFilled(env.HEDERA_AGENT_ACCOUNT_ID) &&
      isFilled(env.HEDERA_AGENT_PRIVATE_KEY),
    hcsTopicConfigured: isFilled(env.HEDERA_HCS_TOPIC_ID),
    saucerswapRouterId: env.SAUCERSWAP_ROUTER_ID,
    ready:
      isFilled(env.HEDERA_OWNER_ACCOUNT_ID) &&
      isFilled(env.HEDERA_OWNER_PRIVATE_KEY) &&
      isFilled(env.HEDERA_AGENT_ACCOUNT_ID) &&
      isFilled(env.HEDERA_AGENT_PRIVATE_KEY),
  };

  const uniswap = {
    chainId: env.UNISWAP_CHAIN_ID,
    apiKeySet: isFilled(env.UNISWAP_API_KEY),
    ready: isFilled(env.UNISWAP_API_KEY),
  };

  const ai = {
    provider: env.LLM_PROVIDER,
    model: env.LLM_MODEL,
    pythHermesUrl: env.PYTH_HERMES_URL,
    llmKeySet: isFilled(env.LLM_API_KEY),
    ready: isFilled(env.LLM_API_KEY),
  };

  return {
    allReady: evm.ready && hedera.ready && uniswap.ready && ai.ready,
    evm,
    hedera,
    uniswap,
    ai,
  };
}
