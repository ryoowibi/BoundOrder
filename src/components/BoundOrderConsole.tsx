"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  AIDecision,
  BoundOrder,
  EnforcementResult,
  HcsReceipt,
  SignalSnapshot,
} from "@/orders/schema";
import {
  ArrowUpRightIcon,
  BoltIcon,
  BoundOrderLogo,
  CopyIcon,
  LockIcon,
  RefreshIcon,
  ShieldIcon,
  SparkleIcon,
  SpotlightPanel,
  SubnameVaultArtifact,
  SurfaceAtmosphere,
} from "@/components/BoundOrderVisuals";
import type { VaultPulseMode } from "@/components/BoundOrderVault3D";

interface HcsMessageRow {
  sequenceNumber: number;
  consensusTimestamp: string;
  rawText: string;
  parsed: {
    type?: string;
    event?: string;
    orderId?: string;
    ensSubname?: string;
    venue?: string;
    summary?: string;
    timestamp?: string;
    ownerAccountId?: string;
    agentAccountId?: string;
  } | null;
  hashscanUrl: string;
}

interface PendingSchedule {
  scheduleId: string;
  memo: string;
  executed: boolean;
  deleted: boolean;
  hashscanUrl: string;
}

interface OrdersApiResponse {
  ok: boolean;
  error?: string;
  parentName: string;
  hcsTopicId: string;
  hashscanTopicUrl: string;
  signers: {
    evmOwner: string;
    evmAgent: string;
    hederaOwner: string;
    hederaAgent: string;
  };
  balances: {
    hederaAgentHbar: number | null;
    hederaAgentSauce: string | null;
    hederaOwnerToAgentAllowanceHbar: number;
    uniswapAllowance: {
      wethBalanceEth: string;
      wethToPermit2AllowanceEth: string;
      permit2ToRouterAllowanceEth: string;
      permit2ExpirationIso: string | null;
    } | null;
  };
  orders: BoundOrder[];
  hcsMessages: HcsMessageRow[];
  pendingSchedules: PendingSchedule[];
}

interface EvaluationResultState {
  signals: SignalSnapshot;
  aiDecision: AIDecision;
  enforcement: EnforcementResult;
  hcs: HcsReceipt;
}

interface ActionReceiptBanner {
  kind: "success" | "error" | "revert";
  title: string;
  detail: string;
  links?: Array<{ label: string; href: string }>;
}

function shortAddr(value?: string): string {
  if (!value) return "—";
  if (value.length <= 16) return value;
  return `${value.slice(0, 7)}…${value.slice(-5)}`;
}

function formatTokenAmount(raw?: string | null, decimals = 2): string {
  if (!raw) return "0";
  const num = Number.parseFloat(raw);
  if (!Number.isFinite(num)) return raw;
  return num.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
}

function cleanTruncatedSummary(text: string): string {
  const trimmed = text.trim();
  // Detect backend character-sliced strings that cut off mid-word or on a dangling conjunction
  const endsWithPunctuation = /[.!?)]$/.test(trimmed);
  const looksMidWordCut =
    trimmed.length >= 135 &&
    !endsWithPunctuation &&
    /(?:\b(?:and|or|the|of|to|for|in|with|ma|disc|due|is|a)\s*$|[a-zA-Z]{2,}$)/.test(
      trimmed
    );

  if (looksMidWordCut) {
    const withoutLastFragment = trimmed.replace(/\s+\S+$/, "").replace(/[,;:\-–—]+$/, "");
    return `${withoutLastFragment}…`;
  }
  return trimmed;
}

function formatHcsRow(msg: HcsMessageRow): {
  badgeLabel: string;
  badgeStyle: string;
  summary: string;
  isTestnetGuard: boolean;
} {
  const parsed = msg.parsed;
  const rawSummary = parsed?.summary ?? "";

  // Handle raw JSON bootstrap or unparsed JSON messages cleanly (prevents horizontal overflow)
  if (!rawSummary && msg.rawText.trim().startsWith("{")) {
    try {
      const obj = JSON.parse(msg.rawText) as Record<string, unknown>;
      if (obj.event === "BOOTSTRAP_VERIFIED") {
        const owner = typeof obj.ownerAccountId === "string" ? obj.ownerAccountId : "Owner";
        const agent = typeof obj.agentAccountId === "string" ? obj.agentAccountId : "Agent";
        return {
          badgeLabel: "Bootstrap",
          badgeStyle: "bg-[#ECEAE3] text-[#121B1C] border-[#D2CFC5]",
          summary: `Protocol initialized on Hedera Testnet — Owner ${owner} & Agent ${agent} verified.`,
          isTestnetGuard: false,
        };
      }
      const eventName = typeof obj.event === "string" ? obj.event : "System Event";
      return {
        badgeLabel: "System",
        badgeStyle: "bg-[#ECEAE3] text-[#535F60] border-[#D2CFC5]",
        summary: `On-chain protocol event recorded (${eventName}).`,
        isTestnetGuard: false,
      };
    } catch {
      return {
        badgeLabel: "Event",
        badgeStyle: "bg-[#ECEAE3] text-[#535F60] border-[#D2CFC5]",
        summary: cleanTruncatedSummary(msg.rawText.slice(0, 110)),
        isTestnetGuard: false,
      };
    }
  }

  switch (parsed?.type) {
    case "AI_DECISION": {
      if (rawSummary.startsWith("WAIT_DEFER")) {
        const detail = rawSummary.replace(/^WAIT_DEFER\s*\([^)]*\)\s*[—-]\s*/i, "");
        return {
          badgeLabel: "Guard Deferred",
          badgeStyle: "bg-[#FEF4DF] text-[#9A5B06] border-[#EED096]",
          summary: cleanTruncatedSummary(
            detail || "Fail-closed guard deferred execution due to testnet spread or cap constraints."
          ),
          isTestnetGuard: true,
        };
      }
      if (rawSummary.startsWith("REJECT")) {
        const detail = rawSummary.replace(/^REJECT\s*\([^)]*\)\s*[—-]\s*/i, "");
        return {
          badgeLabel: "Guard Blocked",
          badgeStyle: "bg-[#FDECEB] text-[#B42318] border-[#F3BFBB]",
          summary: cleanTruncatedSummary(
            detail || "Fail-closed guard blocked execution due to insufficient allowance or oracle spread."
          ),
          isTestnetGuard: true,
        };
      }
      return {
        badgeLabel: "AI Check",
        badgeStyle: "bg-[#ECEAE3] text-[#121B1C] border-[#D2CFC5]",
        summary: cleanTruncatedSummary(rawSummary),
        isTestnetGuard: false,
      };
    }
    case "ORDER_EXECUTED":
      return {
        badgeLabel: "Swap Filled",
        badgeStyle: "bg-[#E4F5EE] text-[#0B7A54] border-[#B6E2CF]",
        summary: rawSummary,
        isTestnetGuard: false,
      };
    case "ORDER_SCHEDULED":
      return {
        badgeLabel: "Scheduled",
        badgeStyle: "bg-[#FEF4DF] text-[#9A5B06] border-[#EED096]",
        summary: rawSummary,
        isTestnetGuard: false,
      };
    case "ORDER_APPROVED":
      return {
        badgeLabel: "Owner Signed",
        badgeStyle: "bg-[#E4F5EE] text-[#0B7A54] border-[#B6E2CF]",
        summary: rawSummary,
        isTestnetGuard: false,
      };
    case "ORDER_CANCELLED":
      return {
        badgeLabel: "Revoked",
        badgeStyle: "bg-[#FDECEB] text-[#B42318] border-[#F3BFBB]",
        summary: rawSummary,
        isTestnetGuard: false,
      };
    case "ORDER_REACTIVATED":
      return {
        badgeLabel: "Reactivated",
        badgeStyle: "bg-[#ECEAE3] text-[#121B1C] border-[#D2CFC5]",
        summary: rawSummary,
        isTestnetGuard: false,
      };
    case "EAC_REVERT_PROVED":
      return {
        badgeLabel: "Attack Reverted",
        badgeStyle: "bg-[#FDECEB] text-[#B42318] border-[#F3BFBB]",
        summary: rawSummary,
        isTestnetGuard: false,
      };
    default:
      return {
        badgeLabel: parsed?.type ?? "Event",
        badgeStyle: "bg-[#ECEAE3] text-[#535F60] border-[#D2CFC5]",
        summary: cleanTruncatedSummary(rawSummary || msg.rawText.slice(0, 120)),
        isTestnetGuard: false,
      };
  }
}

function humanStatusLabel(status: string): string {
  switch (status) {
    case "pending":
      return "Ready";
    case "filled":
      return "Filled";
    case "awaiting_human_approval":
      return "Needs Owner Sign";
    case "cancelled":
      return "Cancelled";
    case "rejected":
      return "Rejected";
    case "wait_defer":
      return "Deferred";
    default:
      return status;
  }
}

function statusPillClass(status: string): string {
  switch (status) {
    case "filled":
      return "bg-[#E4F5EE] text-[#0B7A54] border-[#B6E2CF]";
    case "awaiting_human_approval":
      return "bg-[#FEF4DF] text-[#9A5B06] border-[#EED096]";
    case "cancelled":
    case "rejected":
      return "bg-[#FDECEB] text-[#B42318] border-[#F3BFBB]";
    default:
      return "bg-[#ECEAE3] text-[#121B1C] border-[#D5D2C8]";
  }
}

function decisionBadgeMeta(action: string): { label: string; style: string } {
  switch (action) {
    case "EXECUTE_FULL":
      return { label: "EXECUTE FULL", style: "bg-[#0B7A54] text-white" };
    case "EXECUTE_PARTIAL":
      return { label: "EXECUTE PARTIAL", style: "bg-[#0B7A54] text-white" };
    case "WAIT_DEFER":
      return { label: "GUARD DEFERRED", style: "bg-[#9A5B06] text-white" };
    default:
      return { label: "GUARD BLOCKED", style: "bg-[#B42318] text-white" };
  }
}

export default function BoundOrderConsole() {
  const [data, setData] = useState<OrdersApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedOrderId, setSelectedOrderId] = useState<string>("order-01");
  const [deskTab, setDeskTab] = useState<"trade" | "guardrails">("trade");
  const [showChecks, setShowChecks] = useState<boolean>(false);
  const [auditFilter, setAuditFilter] = useState<"all" | "order-01" | "order-02">("all");
  const [expandedSeq, setExpandedSeq] = useState<number | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [vaultPulse, setVaultPulse] = useState<{
    mode: VaultPulseMode;
    nonce: number;
  } | null>(null);
  const [amountFlashKey, setAmountFlashKey] = useState(0);

  const triggerVaultPulse = (mode: VaultPulseMode) => {
    setVaultPulse({ mode, nonce: Date.now() });
  };

  const [busyByOrder, setBusyByOrder] = useState<Record<string, string | null>>(
    {}
  );
  const [evalByOrder, setEvalByOrder] = useState<
    Record<string, EvaluationResultState>
  >({});
  const [bannerByOrder, setBannerByOrder] = useState<
    Record<string, ActionReceiptBanner | null>
  >({});
  const [amountInputByOrder, setAmountInputByOrder] = useState<
    Record<string, string>
  >({
    "order-01": "1",
    "order-02": "0.0005",
  });
  const [editingOrder, setEditingOrder] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    maxAmount: "",
    maxSlippageBps: "",
    humanApprovalThreshold: "",
    strategyIntent: "",
  });

  const loadOrders = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setSyncing(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", { cache: "no-store" });
      const json = (await res.json()) as OrdersApiResponse;
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? `HTTP ${res.status}`);
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  function copyValue(key: string, value: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    }
  }

  const setBusy = (orderId: string, label: string | null) =>
    setBusyByOrder((prev) => ({ ...prev, [orderId]: label }));

  const setBanner = (orderId: string, banner: ActionReceiptBanner | null) =>
    setBannerByOrder((prev) => ({ ...prev, [orderId]: banner }));

  async function handleEvaluate(orderId: string) {
    triggerVaultPulse("scan");
    setBusy(orderId, "Checking testnet DEX quote, oracle reference, and remaining allowance…");
    setBanner(orderId, null);
    try {
      const res = await fetch(`/api/orders/${orderId}/evaluate`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Evaluation failed");
      }
      setEvalByOrder((prev) => ({
        ...prev,
        [orderId]: {
          signals: json.signals,
          aiDecision: json.aiDecision,
          enforcement: json.enforcement,
          hcs: json.hcs,
        },
      }));
      const isDeferredOrBlocked =
        json.enforcement.finalAction === "WAIT_DEFER" ||
        json.enforcement.finalAction === "REJECT";
      setBanner(orderId, {
        kind: isDeferredOrBlocked ? "revert" : "success",
        title: isDeferredOrBlocked
          ? `Fail-closed guard held trade (${json.enforcement.finalAction}) — logged to HCS #${json.hcs.sequenceNumber}`
          : `Market check cleared (${json.enforcement.finalAction}) — logged to HCS #${json.hcs.sequenceNumber}`,
        detail: isDeferredOrBlocked
          ? "Testnet oracle spread or remaining allowance did not meet full-cap rules. Guardrails worked as designed; you can still execute a smaller bounded swap below."
          : `Execution mode: ${json.enforcement.executionMode}. Reasoning anchored on Hedera HCS.`,
        links: [
          {
            label: `Verify on HashScan #${json.hcs.sequenceNumber}`,
            href: json.hcs.hashscanUrl,
          },
        ],
      });
      await loadOrders(true);
    } catch (err) {
      setBanner(orderId, {
        kind: "error",
        title: "Market Check Failed",
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(orderId, null);
    }
  }

  async function handleExecute(
    order: BoundOrder,
    overrideAmount?: number,
    forceSchedule?: boolean
  ) {
    const rawAmt =
      overrideAmount ?? Number.parseFloat(amountInputByOrder[order.id] || "0");
    if (!Number.isFinite(rawAmt) || rawAmt <= 0) {
      setBanner(order.id, {
        kind: "error",
        title: "Invalid Amount",
        detail: "Enter a positive amount within the remaining allowance.",
      });
      return;
    }

    setBusy(
      order.id,
      forceSchedule
        ? "Creating Hedera Scheduled Transaction for owner counter-signature…"
        : order.mandate.venue === "hedera_saucerswap"
          ? "Executing bounded SaucerSwap V1 swap & updating ENSv2…"
          : "Executing Uniswap Trading API swap with capped Permit2…"
    );
    setBanner(order.id, null);

    try {
      const res = await fetch(`/api/orders/${order.id}/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: rawAmt,
          forceSchedule: Boolean(forceSchedule),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Execution failed");
      }

      if (json.mode === "SCHEDULED_APPROVAL" && json.scheduled) {
        setBanner(order.id, {
          kind: "success",
          title: `Owner approval scheduled (${json.scheduled.scheduleId})`,
          detail: `${rawAmt} HBAR exceeds the ${order.mandate.humanApprovalThreshold} HBAR autonomous threshold. Waiting for owner signature on Hedera.`,
          links: [
            {
              label: `Schedule ${json.scheduled.scheduleId}`,
              href: json.scheduled.hashscanScheduleUrl,
            },
            {
              label: "ENSv2 Status Update",
              href: `https://sepolia.etherscan.io/tx/${json.scheduled.ensStatusTxHash}`,
            },
            {
              label: `HCS #${json.scheduled.hcs.sequenceNumber}`,
              href: json.scheduled.hcs.hashscanUrl,
            },
          ],
        });
      } else if (json.swap) {
        const isHedera = order.mandate.venue === "hedera_saucerswap";
        setBanner(order.id, {
          kind: "success",
          title: isHedera
            ? `Swap settled: ${json.swap.amountInHbar} HBAR → ~${json.swap.expectedOutFormatted}`
            : `Swap settled: ${json.swap.amountInEth} WETH → ~${json.swap.expectedOutUsdc}`,
          detail: isHedera
            ? `Executed on SaucerSwap V1 and recorded back to ${order.ensSubname}.`
            : `Executed via Uniswap Trading API (${json.swap.routing}) under ${json.swap.cappedAllowanceEth} WETH Permit2 cap.`,
          links: [
            {
              label: isHedera ? "View Swap on HashScan" : "View Swap on Etherscan",
              href: isHedera
                ? json.swap.hashscanTxUrl
                : json.swap.etherscanSwapUrl,
            },
            {
              label: "ENSv2 Receipt",
              href: `https://sepolia.etherscan.io/tx/${json.swap.ensStatusTxHash}`,
            },
            {
              label: `HCS #${json.swap.hcs.sequenceNumber}`,
              href: json.swap.hcs.hashscanUrl,
            },
          ],
        });
      }
      await loadOrders(true);
    } catch (err) {
      setBanner(order.id, {
        kind: "error",
        title: "Execution Blocked",
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(order.id, null);
    }
  }

  async function handleApproveSchedule(
    orderId: string,
    scheduleId: string,
    memo: string
  ) {
    const match = memo.match(/:(\d+(?:\.\d+)?)HBAR/);
    const amountHbar = match ? Number.parseFloat(match[1]) : 6;
    setBusy(orderId, `Owner signing ${scheduleId} & settling SaucerSwap swap…`);
    setBanner(orderId, null);
    try {
      const res = await fetch(`/api/orders/${orderId}/approve-schedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduleId, amountHbar }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Schedule approval failed");
      }
      setBanner(orderId, {
        kind: "success",
        title: `Schedule ${scheduleId} counter-signed & swapped`,
        detail: `Owner approved ${amountHbar} HBAR on Hedera; SaucerSwap settled ~${json.swap.expectedOutFormatted}.`,
        links: [
          { label: "Hedera Schedule", href: json.hashscanScheduleUrl },
          { label: "SaucerSwap Tx", href: json.swap.hashscanTxUrl },
          {
            label: `HCS #${json.swap.hcs.sequenceNumber}`,
            href: json.swap.hcs.hashscanUrl,
          },
        ],
      });
      await loadOrders(true);
    } catch (err) {
      setBanner(orderId, {
        kind: "error",
        title: "Schedule Approval Failed",
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(orderId, null);
    }
  }

  async function handleProveRevert(orderId: string) {
    triggerVaultPulse("attack");
    setBusy(
      orderId,
      "Broadcasting unauthorized agent write (maxAmount=999999) on Sepolia…"
    );
    setBanner(orderId, null);
    try {
      const res = await fetch(`/api/orders/${orderId}/prove-revert`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Revert proof failed");
      }
      setBanner(orderId, {
        kind: "revert",
        title: json.reverted
          ? "Blocked on-chain: EACUnauthorizedAccountRoles"
          : "Unexpected Non-Revert",
        detail: `The agent attempted to raise maxAmount to 999,999 on ${json.ensSubname}. Its isolated ENSv2 PermissionedResolver reverted the transaction on Sepolia.`,
        links: [
          { label: "Inspect Reverted Tx", href: json.etherscanUrl },
          {
            label: `HCS #${json.hcs.sequenceNumber}`,
            href: json.hcs.hashscanUrl,
          },
        ],
      });
      await loadOrders(true);
    } catch (err) {
      setBanner(orderId, {
        kind: "error",
        title: "Security Test Error",
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(orderId, null);
    }
  }

  async function handleCancelOrder(orderId: string) {
    setBusy(
      orderId,
      "Revoking agent access ONLY on this isolated resolver & zeroing spend cap…"
    );
    setBanner(orderId, null);
    try {
      const res = await fetch(`/api/orders/${orderId}/cancel`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Cancel failed");
      }
      const links: Array<{ label: string; href: string }> = [
        {
          label: "ENSv2 Revoke Tx",
          href: `https://sepolia.etherscan.io/tx/${json.ensStatusCancelledTxHash}`,
        },
        {
          label: `HCS #${json.hcs.sequenceNumber}`,
          href: json.hcs.hashscanUrl,
        },
      ];
      if (json.hederaAllowanceRevoke?.hashscanUrl) {
        links.push({
          label: "Hedera Cap → 0 HBAR",
          href: json.hederaAllowanceRevoke.hashscanUrl,
        });
      }
      if (json.uniswapAllowanceRevoke?.etherscanPermit2RevokeUrl) {
        links.push({
          label: "Permit2 Cap → 0 WETH",
          href: json.uniswapAllowanceRevoke.etherscanPermit2RevokeUrl,
        });
      }
      setBanner(orderId, {
        kind: "revert",
        title: `${json.ensSubname} cancelled & isolated`,
        detail:
          "Agent permissions were revoked on this subname resolver and spend allowance reset to 0. Notice the sibling subname remains Authorized and unaffected.",
        links,
      });
      await loadOrders(true);
    } catch (err) {
      setBanner(orderId, {
        kind: "error",
        title: "Cancel Failed",
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(orderId, null);
    }
  }

  async function handleReactivateOrder(orderId: string) {
    setBusy(orderId, "Restoring isolated ENSv2 roles & spend cap as Owner…");
    setBanner(orderId, null);
    try {
      const res = await fetch(`/api/orders/${orderId}/reactivate`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Reactivate failed");
      }
      setBanner(orderId, {
        kind: "success",
        title: `${json.ensSubname} reactivated`,
        detail:
          "Owner restored scoped status/txHash roles on this isolated resolver and returned the order to Ready.",
        links: [
          {
            label: "ENSv2 Reactivate Tx",
            href: `https://sepolia.etherscan.io/tx/${json.ensStatusPendingTxHash}`,
          },
          {
            label: `HCS #${json.hcs.sequenceNumber}`,
            href: json.hcs.hashscanUrl,
          },
        ],
      });
      await loadOrders(true);
    } catch (err) {
      setBanner(orderId, {
        kind: "error",
        title: "Reactivate Failed",
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(orderId, null);
    }
  }

  function startEditMandate(order: BoundOrder) {
    setEditingOrder(order.id);
    setEditForm({
      maxAmount: order.mandate.maxAmount,
      maxSlippageBps: String(order.mandate.maxSlippageBps),
      humanApprovalThreshold: order.mandate.humanApprovalThreshold,
      strategyIntent: order.mandate.strategyIntent,
    });
  }

  async function handleSaveMandate(orderId: string) {
    setBusy(orderId, "Writing updated mandate bounds to ENSv2 as Owner…");
    setBanner(orderId, null);
    try {
      const res = await fetch(`/api/orders/${orderId}/mandate`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          maxAmount: editForm.maxAmount,
          maxSlippageBps: Number.parseInt(editForm.maxSlippageBps, 10),
          humanApprovalThreshold: editForm.humanApprovalThreshold,
          strategyIntent: editForm.strategyIntent,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Mandate update failed");
      }
      setEditingOrder(null);
      setBanner(orderId, {
        kind: "success",
        title: "Mandate bounds updated on ENSv2",
        detail: "Owner multicall saved new limits to this order's isolated resolver.",
        links: [{ label: "View Sepolia Tx", href: json.etherscanUrl }],
      });
      await loadOrders(true);
    } catch (err) {
      setBanner(orderId, {
        kind: "error",
        title: "Mandate Update Failed",
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(orderId, null);
    }
  }

  const activeOrder =
    data?.orders.find((o) => o.id === selectedOrderId) ??
    data?.orders[0] ??
    null;

  const siblingOrder =
    data?.orders.find((o) => o.id !== activeOrder?.id) ?? null;

  const unexecutedSchedules = (data?.pendingSchedules ?? []).filter(
    (s) => !s.executed && !s.deleted
  );

  const isHedera = activeOrder?.mandate.venue === "hedera_saucerswap";
  const unitLabel = isHedera ? "HBAR" : "WETH";
  const roleActive = Boolean(
    activeOrder?.agentHasStatusRole && activeOrder?.agentHasTxHashRole
  );
  const activeBusy = activeOrder ? busyByOrder[activeOrder.id] : null;
  const activeEval = activeOrder ? evalByOrder[activeOrder.id] : undefined;
  const activeBanner = activeOrder ? bannerByOrder[activeOrder.id] : null;

  // Order Cap vs Remaining Allowance metrics
  const maxCapNum = Number.parseFloat(activeOrder?.mandate.maxAmount ?? "1") || 1;
  const liveCapNum = isHedera
    ? (data?.balances.hederaOwnerToAgentAllowanceHbar ?? 0)
    : Number.parseFloat(
        data?.balances.uniswapAllowance?.wethToPermit2AllowanceEth ?? "0"
      );
  const capPct = Math.max(0, Math.min(100, Math.round((liveCapNum / maxCapNum) * 100)));
  const allowanceBelowFullCap = liveCapNum > 0 && liveCapNum < maxCapNum;

  const filteredHcsMessages = (data?.hcsMessages ?? []).filter((msg) => {
    if (auditFilter === "all") return true;
    const sub = msg.parsed?.ensSubname ?? "";
    const oid = msg.parsed?.orderId ?? "";
    return oid === auditFilter || sub.startsWith(`${auditFilter}.`);
  });

  const amountPresets = isHedera
    ? [
        { label: "1 HBAR", value: "1", schedule: false },
        { label: "5 HBAR", value: "5", schedule: false },
        { label: "6 HBAR · Sign", value: "6", schedule: true },
      ]
    : [
        { label: "0.0005 WETH", value: "0.0005", schedule: false },
        { label: "0.001 WETH", value: "0.001", schedule: false },
      ];

  return (
    <div className="relative min-h-screen text-[#121B1C]">
      <SurfaceAtmosphere />

      {/* Architectural Sticky Header + Mobile Jump Nav */}
      <header className="sticky top-0 z-30 border-b border-[#121B1C]/12 bg-[#F3F2EE]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <a href="#" className="shrink-0">
            <BoundOrderLogo />
          </a>

          <nav className="hidden items-center gap-7 text-[13px] font-medium text-[#535F60] md:flex">
            <a href="#orders" className="transition hover:text-[#121B1C]">
              Orders
            </a>
            <a
              href="#orders"
              onClick={() => setDeskTab("guardrails")}
              className="transition hover:text-[#121B1C]"
            >
              Security Proofs
            </a>
            <a href="#audit" className="transition hover:text-[#121B1C]">
              Audit Log
            </a>
            {data && (
              <a
                href={data.hashscanTopicUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-mono text-xs font-medium text-[#0B7A54] hover:underline"
              >
                HCS {data.hcsTopicId}
                <ArrowUpRightIcon className="h-3 w-3" />
              </a>
            )}
          </nav>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-2 rounded-md border border-[#121B1C]/12 bg-[#FCFBF9] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[#121B1C] sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#11A674]" />
              Sepolia + Hedera Testnet
            </span>
            <button
              type="button"
              onClick={() => void loadOrders()}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#121B1C]/18 bg-[#FCFBF9] px-3 py-1.5 text-xs font-semibold text-[#121B1C] transition hover:border-[#121B1C] disabled:opacity-60"
            >
              <RefreshIcon
                className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
              />
              Sync
            </button>
          </div>
        </div>

        {/* Dedicated Compact Mobile Navigation Strip (Solves mobile wayfinding on long pages) */}
        <nav
          aria-label="Mobile section navigation"
          className="flex items-center justify-between gap-2 border-t border-[#121B1C]/8 bg-[#ECEAE3]/70 px-4 py-2 text-xs font-semibold text-[#121B1C] md:hidden"
        >
          <div className="flex items-center gap-4">
            <a
              href="#orders"
              onClick={() => setDeskTab("trade")}
              className="hover:text-[#0B7A54]"
            >
              Orders
            </a>
            <a
              href="#orders"
              onClick={() => setDeskTab("guardrails")}
              className="hover:text-[#B42318]"
            >
              Guardrails
            </a>
            <a href="#audit" className="hover:text-[#0B7A54]">
              Audit Log
            </a>
          </div>
          {data && (
            <a
              href={data.hashscanTopicUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 font-mono text-[10px] font-semibold text-[#0B7A54]"
            >
              HCS {data.hcsTopicId}
              <ArrowUpRightIcon className="h-3 w-3" />
            </a>
          )}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        {/* Asymmetric Swiss Editorial Hero + Flat Architectural Isolation Blueprint */}
        <section className="grid grid-cols-1 items-center gap-10 pb-12 pt-10 lg:grid-cols-12 lg:gap-12 lg:pt-14">
          <div className="animate-reveal lg:col-span-6">
            {/* Clean Architectural Eyebrow (Replaces cliché floating AI pill) */}
            <div className="flex items-center gap-2.5 border-b border-[#121B1C]/12 pb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#535F60]">
              <span className="h-2 w-2 rounded-xs bg-[#0B7A54]" />
              <span>00 / Capped AI Trading Mandates</span>
            </div>

            <h1 className="font-display mt-6 text-[38px] font-bold leading-[1.03] tracking-[-0.035em] text-[#121B1C] sm:text-[52px]">
              Trade orders
              <br />
              for AI agents.{" "}
              <span className="font-editorial block italic font-medium tracking-[-0.015em] text-[#0B7A54] sm:mt-1">
                Never your wallet.
              </span>
            </h1>

            {/* Plain-English 3-Second Value Prop (Zero Jargon Overload) */}
            <p className="mt-5 max-w-lg text-[15px] leading-[1.65] text-[#424E50]">
              Give an AI agent a single capped swap order—never your private
              keys or unlimited token approvals. Lock your spending limit and
              slippage once; the agent checks live markets, logs every decision
              on-chain, and can be revoked per order in one click.
            </p>

            {/* Architectural Dual Action Pair */}
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href="#orders"
                onClick={() => {
                  setDeskTab("trade");
                  triggerVaultPulse("scan");
                }}
                className="tactile-press inline-flex items-center gap-2 rounded-lg bg-[#121B1C] px-5 py-3 text-[13px] font-semibold text-[#F3F2EE] shadow-[0_6px_18px_-10px_rgba(18,27,28,0.55)] hover:bg-[#1E2B2D]"
              >
                Open Order Desk
                <ArrowUpRightIcon className="h-3.5 w-3.5" />
              </a>
              <a
                href="#orders"
                onClick={() => {
                  setDeskTab("guardrails");
                  triggerVaultPulse("attack");
                }}
                className="tactile-press inline-flex items-center gap-2 rounded-lg border border-[#121B1C]/22 bg-[#FCFBF9] px-5 py-3 text-[13px] font-semibold text-[#121B1C] hover:border-[#B42318]/60 hover:bg-white"
              >
                <ShieldIcon className="h-4 w-4 text-[#B42318]" />
                Test Rogue AI Attack
              </a>
            </div>

            {/* Precision Hairline Proof Strip */}
            <div className="mt-9 grid max-w-lg grid-cols-3 gap-5 border-t border-[#121B1C]/12 pt-5">
              <div>
                <div className="font-display text-xl font-bold tracking-tight text-[#121B1C] sm:text-2xl">
                  1:1
                </div>
                <div className="mt-0.5 text-[11px] leading-snug text-[#535F60]">
                  Isolated ENSv2 proxy per order
                </div>
              </div>
              <div>
                <div className="font-display text-xl font-bold tracking-tight text-[#121B1C] sm:text-2xl">
                  3-Signal
                </div>
                <div className="mt-0.5 text-[11px] leading-snug text-[#535F60]">
                  DEX, oracle &amp; live cap guard
                </div>
              </div>
              <div>
                <div className="font-display text-xl font-bold tracking-tight text-[#0B7A54] sm:text-2xl">
                  Zero
                </div>
                <div className="mt-0.5 text-[11px] leading-snug text-[#535F60]">
                  Unlimited token approvals
                </div>
              </div>
            </div>
          </div>

          <div className="animate-reveal-delay lg:col-span-6">
            <SubnameVaultArtifact
              parentName={data?.parentName ?? "boundorder.eth"}
              orders={data?.orders ?? []}
              selectedOrderId={selectedOrderId}
              hederaCapHbar={
                data ? data.balances.hederaOwnerToAgentAllowanceHbar : null
              }
              uniswapCapWeth={
                data?.balances.uniswapAllowance?.wethToPermit2AllowanceEth ?? null
              }
              vaultPulse={vaultPulse}
              onSelectOrder={(id) => {
                setSelectedOrderId(id);
                setEditingOrder(null);
              }}
            />
          </div>
        </section>

        {/* Integrated Swiss 3-Step Architecture Rail (Technical Specs Live Cleanly Here) */}
        <section className="border-y border-[#121B1C]/12 py-5">
          <div className="grid grid-cols-1 gap-5 text-xs md:grid-cols-3 md:divide-x md:divide-[#121B1C]/10 md:gap-0">
            <div className="flex items-start gap-3 md:pr-6">
              <span className="font-mono text-[11px] font-bold text-[#0B7A54]">
                01
              </span>
              <p className="leading-relaxed text-[#424E50]">
                <strong className="font-semibold text-[#121B1C]">
                  Lock rules on ENSv2.
                </strong>{" "}
                Each order gets a dedicated{" "}
                <code className="font-mono text-[11px] text-[#121B1C]">
                  PermissionedResolver
                </code>{" "}
                where only the Owner can change cap or slippage.
              </p>
            </div>
            <div className="flex items-start gap-3 md:px-6">
              <span className="font-mono text-[11px] font-bold text-[#0B7A54]">
                02
              </span>
              <p className="leading-relaxed text-[#424E50]">
                <strong className="font-semibold text-[#121B1C]">
                  AI checks 3 signals → HCS.
                </strong>{" "}
                Gemini scores DEX quotes, Chainlink/CoinGecko oracles, and
                allowance under a fail-closed enforcer logged to Hedera HCS.
              </p>
            </div>
            <div className="flex items-start gap-3 md:pl-6">
              <span className="font-mono text-[11px] font-bold text-[#0B7A54]">
                03
              </span>
              <p className="leading-relaxed text-[#424E50]">
                <strong className="font-semibold text-[#121B1C]">
                  Bounded swap or hard revert.
                </strong>{" "}
                SaucerSwap + Scheduled Tx &amp; Uniswap capped Permit2. Revoking
                one subname leaves every sibling order intact.
              </p>
            </div>
          </div>
        </section>

        {/* Live Testnet Order Workspace */}
        <section id="orders" className="scroll-mt-24 pt-12">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0B7A54]">
                01 / Interactive Testnet Console
              </p>
              <h2 className="font-display mt-1 text-2xl font-bold tracking-[-0.025em] text-[#121B1C] sm:text-3xl">
                Order Mandate Passports
              </h2>
            </div>

            {data && (
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#535F60]">
                <span className="rounded border border-[#121B1C]/12 bg-[#FCFBF9] px-2.5 py-1">
                  Owner {shortAddr(data.signers.evmOwner)}
                </span>
                <span className="rounded border border-[#121B1C]/12 bg-[#FCFBF9] px-2.5 py-1">
                  Agent {shortAddr(data.signers.evmAgent)}
                </span>
              </div>
            )}
          </div>

          {loading && !data && (
            <div className="mandate-panel mt-6 rounded-xl p-10 text-center text-sm text-[#535F60]">
              Reading live ENSv2 resolvers on Ethereum Sepolia &amp; Hedera
              Mirror Node…
            </div>
          )}

          {error && (
            <div className="mt-6 rounded-xl border border-[#F3BFBB] bg-[#FDECEB] p-4 text-sm text-[#B42318]">
              Could not load on-chain testnet state: {error}
            </div>
          )}

          {data && (
            <>
              {/* Dual Subname Isolation Strip (Side-by-Side Proof of Blast Radius) */}
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {data.orders.map((order) => {
                  const isSelected = activeOrder?.id === order.id;
                  const authorized = Boolean(
                    order.agentHasStatusRole && order.agentHasTxHashRole
                  );
                  const isHed = order.mandate.venue === "hedera_saucerswap";
                  const remText = isHed
                    ? `${data.balances.hederaOwnerToAgentAllowanceHbar.toFixed(2)} / ${order.mandate.maxAmount} HBAR left`
                    : `${Number(data.balances.uniswapAllowance?.wethToPermit2AllowanceEth ?? 0).toFixed(4)} / ${order.mandate.maxAmount} WETH left`;

                  return (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => {
                        setSelectedOrderId(order.id);
                        setEditingOrder(null);
                      }}
                      className={`tactile-press group flex items-center justify-between gap-4 rounded-xl border px-4 py-3.5 text-left transition-all duration-150 ${
                        isSelected
                          ? "border-[#121B1C] bg-[#FCFBF9] shadow-[0_8px_22px_-16px_rgba(18,27,28,0.3)]"
                          : "border-[#121B1C]/12 bg-[#FCFBF9]/60 hover:border-[#121B1C]/40 hover:bg-[#FCFBF9]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-xs ${
                              isSelected ? "bg-[#0B7A54]" : "bg-[#C7C4BA]"
                            }`}
                          />
                          <span className="truncate font-mono text-[13px] font-bold text-[#121B1C]">
                            {order.ensSubname}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#535F60]">
                          <span className="font-semibold text-[#121B1C]">
                            {order.mandate.pair}
                          </span>
                          <span>·</span>
                          <span>
                            {isHed ? "Hedera SaucerSwap" : "Sepolia Uniswap"}
                          </span>
                          <span className="hidden text-[#B4B1A6] sm:inline">
                            |
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-[#535F60]">
                            {remText}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <span
                          className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] ${statusPillClass(order.status)}`}
                        >
                          {humanStatusLabel(order.status)}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold ${
                            authorized ? "text-[#0B7A54]" : "text-[#B42318]"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              authorized ? "bg-[#0B7A54]" : "bg-[#B42318]"
                            }`}
                          />
                          {authorized ? "Authorized" : "Revoked"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Focused Single-Order Workspace */}
              {activeOrder && (
                <div className="mt-5 grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                  {/* LEFT (5 cols): Mandate Passport Certificate */}
                  <SpotlightPanel
                    key={`passport-${activeOrder.id}`}
                    className="mandate-panel animate-panel-enter flex flex-col gap-5 rounded-xl p-5 sm:p-6 lg:col-span-5"
                  >
                    {/* Certificate Header */}
                    <div className="flex items-start justify-between gap-3 border-b border-[#121B1C]/10 pb-4">
                      <div className="min-w-0">
                        <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#535F60]">
                          Active Subname Passport
                        </div>
                        <h3 className="font-display mt-1 truncate text-xl font-bold tracking-tight text-[#121B1C]">
                          {activeOrder.ensSubname}
                        </h3>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                          {activeOrder.resolverAddress && (
                            <span className="inline-flex items-center gap-1 rounded border border-[#121B1C]/12 bg-[#F3F2EE] px-2 py-0.5 font-mono text-[11px] text-[#121B1C]">
                              <a
                                href={`https://sepolia.etherscan.io/address/${activeOrder.resolverAddress}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 hover:text-[#0B7A54] hover:underline"
                              >
                                {shortAddr(activeOrder.resolverAddress)}
                                <ArrowUpRightIcon className="h-3 w-3" />
                              </a>
                              <button
                                type="button"
                                title="Copy resolver address"
                                onClick={() =>
                                  copyValue(
                                    "resolver",
                                    activeOrder.resolverAddress ?? ""
                                  )
                                }
                                className="ml-0.5 text-[#535F60] hover:text-[#121B1C]"
                              >
                                {copiedKey === "resolver" ? (
                                  <span className="text-[10px] font-semibold text-[#0B7A54]">
                                    ✓
                                  </span>
                                ) : (
                                  <CopyIcon className="h-3 w-3" />
                                )}
                              </button>
                            </span>
                          )}
                          {activeOrder.universalResolverMatch && (
                            <span className="rounded bg-[#E4F5EE] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#0B7A54]">
                              UniversalResolver ✓
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={Boolean(activeBusy)}
                        onClick={() =>
                          editingOrder === activeOrder.id
                            ? setEditingOrder(null)
                            : startEditMandate(activeOrder)
                        }
                        className="shrink-0 rounded-md border border-[#121B1C]/16 bg-[#F3F2EE] px-3 py-1.5 text-[11px] font-semibold text-[#121B1C] transition hover:border-[#121B1C] disabled:opacity-40"
                      >
                        {editingOrder === activeOrder.id ? "Close" : "Edit Cap"}
                      </button>
                    </div>

                    {/* Owner-Locked Mandate Table or Editor */}
                    {editingOrder === activeOrder.id ? (
                      <div className="space-y-3 rounded-lg border border-[#121B1C]/14 bg-[#F3F2EE] p-4 text-xs">
                        <div className="inline-flex items-center gap-1.5 font-semibold text-[#121B1C]">
                          <LockIcon className="h-3.5 w-3.5 text-[#0B7A54]" />
                          Update Owner-Locked Bounds
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <label className="flex flex-col gap-1">
                            <span className="text-[11px] text-[#535F60]">
                              Cap ({unitLabel})
                            </span>
                            <input
                              value={editForm.maxAmount}
                              onChange={(e) =>
                                setEditForm((f) => ({
                                  ...f,
                                  maxAmount: e.target.value,
                                }))
                              }
                              className="rounded-md border border-[#121B1C]/18 bg-white px-2.5 py-1.5 font-mono text-[#121B1C]"
                            />
                          </label>
                          <label className="flex flex-col gap-1">
                            <span className="text-[11px] text-[#535F60]">
                              Slippage bps
                            </span>
                            <input
                              value={editForm.maxSlippageBps}
                              onChange={(e) =>
                                setEditForm((f) => ({
                                  ...f,
                                  maxSlippageBps: e.target.value,
                                }))
                              }
                              className="rounded-md border border-[#121B1C]/18 bg-white px-2.5 py-1.5 font-mono text-[#121B1C]"
                            />
                          </label>
                          <label className="flex flex-col gap-1">
                            <span className="text-[11px] text-[#535F60]">
                              Sign &gt; ({unitLabel})
                            </span>
                            <input
                              value={editForm.humanApprovalThreshold}
                              onChange={(e) =>
                                setEditForm((f) => ({
                                  ...f,
                                  humanApprovalThreshold: e.target.value,
                                }))
                              }
                              className="rounded-md border border-[#121B1C]/18 bg-white px-2.5 py-1.5 font-mono text-[#121B1C]"
                            />
                          </label>
                        </div>
                        <label className="flex flex-col gap-1">
                          <span className="text-[11px] text-[#535F60]">
                            Strategy Intent
                          </span>
                          <textarea
                            rows={2}
                            value={editForm.strategyIntent}
                            onChange={(e) =>
                              setEditForm((f) => ({
                                ...f,
                                strategyIntent: e.target.value,
                              }))
                            }
                            className="rounded-md border border-[#121B1C]/18 bg-white px-2.5 py-1.5 text-[#121B1C]"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={Boolean(activeBusy)}
                          onClick={() => void handleSaveMandate(activeOrder.id)}
                          className="w-full rounded-lg bg-[#121B1C] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#1E2B2D] disabled:opacity-40"
                        >
                          Save to ENSv2 (Owner Tx)
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#121B1C]">
                            <LockIcon className="h-3.5 w-3.5 text-[#0B7A54]" />
                            Owner-Locked Order Mandate
                          </span>
                          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#535F60]">
                            READ-ONLY TO AI
                          </span>
                        </div>

                        <dl className="divide-y divide-[#121B1C]/8 rounded-lg border border-[#121B1C]/10 bg-[#F7F6F2] px-3.5 text-xs tabular-nums">
                          <div className="flex items-center justify-between py-2.5">
                            <dt className="text-[#535F60]">Trading Pair</dt>
                            <dd className="font-mono font-bold text-[#121B1C]">
                              {activeOrder.mandate.pair}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between py-2.5">
                            <dt className="text-[#535F60]">
                              Max Order Cap (Policy)
                            </dt>
                            <dd className="font-mono font-bold text-[#121B1C]">
                              {activeOrder.mandate.maxAmount} {unitLabel}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between py-2.5">
                            <dt className="text-[#535F60]">Max Slippage</dt>
                            <dd className="font-mono font-semibold text-[#121B1C]">
                              {(activeOrder.mandate.maxSlippageBps / 100).toFixed(
                                2
                              )}
                              % ({activeOrder.mandate.maxSlippageBps} bps)
                            </dd>
                          </div>
                          <div className="flex items-center justify-between py-2.5">
                            <dt className="text-[#535F60]">
                              Owner Counter-Sign Above
                            </dt>
                            <dd className="font-mono font-semibold text-[#121B1C]">
                              {activeOrder.mandate.humanApprovalThreshold}{" "}
                              {unitLabel}
                            </dd>
                          </div>
                        </dl>

                        <blockquote className="border-l-2 border-[#0B7A54]/50 pl-3 text-xs leading-relaxed text-[#424E50]">
                          &ldquo;{activeOrder.mandate.strategyIntent}&rdquo;
                        </blockquote>
                      </div>
                    )}

                    {/* Remaining Spend Allowance vs Order Cap Clarity (Resolves Yuki Finding #4) */}
                    <div className="space-y-2.5 border-t border-[#121B1C]/10 pt-4">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#121B1C]">
                          {isHedera
                            ? "Remaining Hedera Allowance"
                            : "Remaining Permit2 Allowance"}
                        </span>
                        <span className="font-mono font-bold tabular-nums text-[#121B1C]">
                          {isHedera
                            ? `${liveCapNum.toFixed(2)} / ${activeOrder.mandate.maxAmount} HBAR`
                            : `${liveCapNum.toFixed(4)} / ${activeOrder.mandate.maxAmount} WETH`}
                        </span>
                      </div>

                      <div className="h-2 w-full overflow-hidden rounded-sm bg-[#E5E3DC]">
                        <div
                          className={`allowance-bar h-full transition-all duration-500 ${
                            roleActive ? "bg-[#0B7A54]" : "bg-[#B42318]"
                          }`}
                          style={{ width: `${capPct}%` }}
                        />
                      </div>

                      {allowanceBelowFullCap && (
                        <p className="rounded-md border border-[#EED096] bg-[#FFF9EC] px-3 py-2 text-[11px] leading-relaxed text-[#7A4805]">
                          Remaining allowance (
                          <strong className="font-mono">
                            {isHedera
                              ? `${liveCapNum.toFixed(2)} HBAR`
                              : `${liveCapNum.toFixed(4)} WETH`}
                          </strong>
                          ) is lower than the full{" "}
                          <strong className="font-mono">
                            {activeOrder.mandate.maxAmount} {unitLabel}
                          </strong>{" "}
                          policy cap after earlier testnet fills. Smaller trades
                          within remaining allowance execute normally; full-cap
                          AI checks defer.
                        </p>
                      )}

                      {/* Explicit Permission Split Matrix */}
                      <div className="grid grid-cols-2 gap-2 pt-1 font-mono text-[10px]">
                        <div className="rounded-md border border-[#121B1C]/10 bg-[#F7F6F2] px-2.5 py-2">
                          <div className="uppercase tracking-[0.08em] text-[#535F60]">
                            Agent Scope
                          </div>
                          <div
                            className={`mt-0.5 font-semibold ${
                              roleActive ? "text-[#0B7A54]" : "text-[#B42318]"
                            }`}
                          >
                            {roleActive ? "status, txHash" : "REVOKED"}
                          </div>
                        </div>
                        <div className="rounded-md border border-[#121B1C]/10 bg-[#F7F6F2] px-2.5 py-2">
                          <div className="uppercase tracking-[0.08em] text-[#535F60]">
                            Agent Balance
                          </div>
                          <div className="mt-0.5 font-semibold tabular-nums text-[#121B1C]">
                            {isHedera
                              ? `${formatTokenAmount(data.balances.hederaAgentSauce, 2)} SAUCE`
                              : `${Number(data.balances.uniswapAllowance?.wethBalanceEth ?? 0).toFixed(4)} WETH`}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Latest On-Chain Receipt Footer */}
                    {activeOrder.lastTxHash && (
                      <div className="flex items-center justify-between rounded-lg border border-[#121B1C]/10 bg-[#ECEAE3]/70 px-3.5 py-2.5 text-xs">
                        <span className="text-[#424E50]">
                          Last settled{" "}
                          <code className="font-mono text-[11px] font-semibold text-[#121B1C]">
                            txHash
                          </code>
                        </span>
                        <a
                          href={
                            activeOrder.lastTxHash.startsWith("0x")
                              ? `https://sepolia.etherscan.io/tx/${activeOrder.lastTxHash}`
                              : `https://hashscan.io/testnet/transaction/${activeOrder.lastTxHash.replace("@", "-").replace(/\.(\d+)$/, "-$1")}`
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono font-semibold text-[#0B7A54] hover:underline"
                        >
                          {shortAddr(activeOrder.lastTxHash)}
                          <ArrowUpRightIcon className="h-3 w-3" />
                        </a>
                      </div>
                    )}
                  </SpotlightPanel>

                  {/* RIGHT (7 cols): Focused Action Desk (Balanced Height, Zero Dead Void) */}
                  <SpotlightPanel className="mandate-panel flex flex-col gap-5 rounded-xl p-5 sm:p-6 lg:col-span-7">
                    {/* Sharp Architectural Tab Header */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#121B1C]/10 pb-4">
                      <div className="inline-flex rounded-lg border border-[#121B1C]/14 bg-[#ECEAE3] p-1 text-xs font-semibold">
                        <button
                          type="button"
                          onClick={() => setDeskTab("trade")}
                          className={`rounded-md px-3.5 py-1.5 transition ${
                            deskTab === "trade"
                              ? "bg-[#121B1C] text-[#F3F2EE]"
                              : "text-[#535F60] hover:text-[#121B1C]"
                          }`}
                        >
                          Market &amp; Execution
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeskTab("guardrails")}
                          className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 transition ${
                            deskTab === "guardrails"
                              ? "bg-[#121B1C] text-[#F3F2EE]"
                              : "text-[#535F60] hover:text-[#121B1C]"
                          }`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-[#B42318]" />
                          Security Proofs
                        </button>
                      </div>

                      <span className="font-mono text-[11px] font-medium text-[#535F60]">
                        {isHedera
                          ? "SaucerSwap V1 · Hedera Testnet"
                          : "Uniswap Trading API · Sepolia"}
                      </span>
                    </div>

                    {/* Active Progress Banner */}
                    {activeBusy && (
                      <div className="animate-reveal flex items-center gap-3 rounded-lg border border-[#121B1C]/14 bg-[#F3F2EE] px-4 py-3 text-xs font-medium text-[#121B1C]">
                        <span className="h-2.5 w-2.5 shrink-0 animate-ping rounded-full bg-[#0B7A54]" />
                        <span>{activeBusy}</span>
                      </div>
                    )}

                    {/* Action Receipt Slip */}
                    {activeBanner && (
                      <div
                        className={`animate-reveal rounded-lg border p-4 text-xs ${
                          activeBanner.kind === "success"
                            ? "border-[#B6E2CF] bg-[#ECF8F2] text-[#095C40]"
                            : activeBanner.kind === "revert"
                              ? "border-[#EED096] bg-[#FFF9EC] text-[#7A4805]"
                              : "border-[#F3BFBB] bg-[#FDECEB] text-[#B42318]"
                        }`}
                      >
                        <div className="font-display text-sm font-bold">
                          {activeBanner.title}
                        </div>
                        <p className="mt-1 leading-relaxed opacity-95">
                          {activeBanner.detail}
                        </p>
                        {activeBanner.links && activeBanner.links.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {activeBanner.links.map((l) => (
                              <a
                                key={l.href + l.label}
                                href={l.href}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-md border border-current/25 bg-white/90 px-2.5 py-1 font-mono text-[11px] font-semibold transition hover:bg-white"
                              >
                                {l.label}
                                <ArrowUpRightIcon className="h-3 w-3" />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {deskTab === "trade" ? (
                      <div
                        key={`desk-trade-${activeOrder.id}`}
                        className="animate-panel-enter divide-y divide-[#121B1C]/10"
                      >
                        {/* Pending Hedera Scheduled Approvals */}
                        {isHedera && unexecutedSchedules.length > 0 && (
                          <div className="pb-5">
                            <div className="rounded-lg border border-[#EED096] bg-[#FFF9EC] p-4 text-xs">
                              <div className="font-display text-sm font-bold text-[#9A5B06]">
                                Pending Owner Signature (Hedera Schedule)
                              </div>
                              {unexecutedSchedules.slice(0, 2).map((s) => (
                                <div
                                  key={s.scheduleId}
                                  className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#EED096] bg-white px-3.5 py-2.5"
                                >
                                  <div>
                                    <a
                                      href={s.hashscanUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 font-mono font-bold text-[#9A5B06] hover:underline"
                                    >
                                      Schedule {s.scheduleId}
                                      <ArrowUpRightIcon className="h-3 w-3" />
                                    </a>
                                    <div className="text-[11px] text-[#535F60]">
                                      {s.memo}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={Boolean(activeBusy)}
                                    onClick={() =>
                                      void handleApproveSchedule(
                                        activeOrder.id,
                                        s.scheduleId,
                                        s.memo
                                      )
                                    }
                                    className="rounded-md bg-[#9A5B06] px-4 py-1.5 font-semibold text-white transition hover:bg-[#7A4805] disabled:opacity-40"
                                  >
                                    Owner Sign &amp; Execute
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Step 01: AI 3-Signal Evaluation + Permanent Readiness Strip */}
                        <div className="pb-6">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                              <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#535F60]">
                                <SparkleIcon className="h-3 w-3 text-[#0B7A54]" />
                                Step 01 · 3-Signal AI Guardrail Check
                              </div>
                              <h4 className="font-display mt-1 text-base font-bold text-[#121B1C]">
                                Evaluate market conditions before swapping
                              </h4>
                              <p className="mt-0.5 text-xs text-[#535F60]">
                                Compares testnet DEX quote, reference oracle, and
                                remaining allowance, then anchors reasoning to
                                Hedera HCS.
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={Boolean(activeBusy)}
                              onClick={() => void handleEvaluate(activeOrder.id)}
                              className="tactile-press shrink-0 rounded-lg bg-[#121B1C] px-4 py-2.5 text-xs font-semibold text-[#F3F2EE] shadow-[0_6px_16px_-10px_rgba(18,27,28,0.5)] hover:bg-[#1E2B2D] disabled:opacity-40"
                            >
                              Run 3-Signal Check
                            </button>
                          </div>

                          {/* 3-Signal Live Feed Strip (Gives clear context & animates laser scan while running) */}
                          {!activeEval && (
                            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                              <div
                                className={`rounded-lg border bg-[#F7F6F2] p-3 transition duration-200 hover:border-[#0B7A54]/45 ${
                                  activeBusy
                                    ? "scan-beam border-[#0B7A54]/50"
                                    : "border-[#121B1C]/10"
                                }`}
                              >
                                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#535F60]">
                                  1 · DEX Quote
                                </div>
                                <div className="mt-1 font-mono text-xs font-bold text-[#121B1C]">
                                  {isHedera ? "SaucerSwap V1" : "Uniswap API"}
                                </div>
                                <div className="mt-0.5 text-[11px] text-[#535F60]">
                                  {activeOrder.mandate.pair}
                                </div>
                              </div>
                              <div
                                className={`rounded-lg border bg-[#F7F6F2] p-3 transition duration-200 hover:border-[#0B7A54]/45 ${
                                  activeBusy
                                    ? "scan-beam border-[#0B7A54]/50"
                                    : "border-[#121B1C]/10"
                                }`}
                              >
                                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#535F60]">
                                  2 · Oracle Guard
                                </div>
                                <div className="mt-1 font-mono text-xs font-bold text-[#121B1C]">
                                  {isHedera ? "CoinGecko Live" : "Chainlink ETH"}
                                </div>
                                <div className="mt-0.5 text-[11px] text-[#535F60]">
                                  Max spread ≤ {activeOrder.mandate.maxSlippageBps} bps
                                </div>
                              </div>
                              <div
                                className={`rounded-lg border bg-[#F7F6F2] p-3 transition duration-200 hover:border-[#0B7A54]/45 ${
                                  activeBusy
                                    ? "scan-beam border-[#0B7A54]/50"
                                    : "border-[#121B1C]/10"
                                }`}
                              >
                                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#535F60]">
                                  3 · Live Cap
                                </div>
                                <div className="mt-1 font-mono text-xs font-bold tabular-nums text-[#121B1C]">
                                  {isHedera
                                    ? `${liveCapNum.toFixed(2)} HBAR`
                                    : `${liveCapNum.toFixed(4)} WETH`}
                                </div>
                                <div className="mt-0.5 text-[11px] text-[#535F60]">
                                  Remaining allowance
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Crisp Decision Slip after Evaluation */}
                          {activeEval && (() => {
                            const badge = decisionBadgeMeta(
                              activeEval.enforcement.finalAction
                            );
                            const isGuardHold =
                              activeEval.enforcement.finalAction ===
                                "WAIT_DEFER" ||
                              activeEval.enforcement.finalAction === "REJECT";
                            return (
                              <div className="animate-reveal mt-4 rounded-lg border border-[#121B1C]/14 bg-[#F7F6F2] p-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span
                                      className={`rounded px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.06em] ${badge.style}`}
                                    >
                                      {badge.label}
                                    </span>
                                    {isGuardHold && (
                                      <span className="rounded border border-[#EED096] bg-[#FFF9EC] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#9A5B06]">
                                        Testnet Safety Hold
                                      </span>
                                    )}
                                    <span className="font-mono text-[11px] text-[#535F60]">
                                      {activeEval.aiDecision.model}
                                    </span>
                                  </div>
                                  <a
                                    href={activeEval.hcs.hashscanUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#0B7A54] hover:underline"
                                  >
                                    HCS #{activeEval.hcs.sequenceNumber}
                                    <ArrowUpRightIcon className="h-3 w-3" />
                                  </a>
                                </div>

                                <p className="mt-2.5 text-xs leading-relaxed text-[#121B1C]">
                                  {activeEval.aiDecision.reason}
                                </p>

                                <div className="mt-3.5 grid grid-cols-1 gap-3 border-t border-[#121B1C]/10 pt-3 sm:grid-cols-3 tabular-nums">
                                  <div>
                                    <div className="font-mono text-[10px] uppercase text-[#535F60]">
                                      1 · DEX Quote
                                    </div>
                                    <div className="mt-1 font-mono text-xs font-bold text-[#121B1C]">
                                      {activeEval.signals.dexExpectedOut}
                                    </div>
                                    <div className="text-[11px] text-[#535F60]">
                                      Impact{" "}
                                      {activeEval.signals.estimatedPriceImpactBps}{" "}
                                      bps
                                    </div>
                                  </div>
                                  <div>
                                    <div className="font-mono text-[10px] uppercase text-[#535F60]">
                                      2 · Oracle Reference
                                    </div>
                                    <div className="mt-1 font-mono text-xs font-bold text-[#121B1C]">
                                      {activeEval.signals.referencePrice}
                                    </div>
                                    <div className="text-[11px] text-[#535F60]">
                                      Spread{" "}
                                      {activeEval.signals.priceDeviationBps.toLocaleString()}{" "}
                                      bps
                                    </div>
                                  </div>
                                  <div>
                                    <div className="font-mono text-[10px] uppercase text-[#535F60]">
                                      3 · Allowance
                                    </div>
                                    <div className="mt-1 font-mono text-xs font-bold text-[#121B1C]">
                                      {activeEval.signals.remainingAllowance}
                                    </div>
                                    <div className="text-[11px] text-[#535F60]">
                                      Cap ratio{" "}
                                      {activeEval.signals.orderToAllowanceRatio}x
                                    </div>
                                  </div>
                                </div>

                                <div className="mt-3 border-t border-[#121B1C]/10 pt-2.5">
                                  <button
                                    type="button"
                                    onClick={() => setShowChecks((v) => !v)}
                                    className="font-mono text-[11px] font-semibold text-[#535F60] hover:text-[#121B1C]"
                                  >
                                    {showChecks ? "− Hide" : "+ Inspect"} 7
                                    Deterministic Fail-Closed Checks
                                  </button>
                                  {showChecks && (
                                    <div className="mt-2.5 space-y-1.5 text-[11px]">
                                      {activeEval.enforcement.checks.map((c) => (
                                        <div
                                          key={c.name}
                                          className="flex items-start justify-between gap-3"
                                        >
                                          <span
                                            className={`font-semibold ${
                                              c.passed
                                                ? "text-[#0B7A54]"
                                                : "text-[#B42318]"
                                            }`}
                                          >
                                            {c.passed ? "✓" : "✕"} {c.name}
                                          </span>
                                          <span className="text-right text-[#535F60]">
                                            {c.detail}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                        </div>

                        {/* Step 02: Bounded Execution with Quick Demo Presets */}
                        <div className="pt-5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#535F60]">
                              <BoltIcon className="h-3 w-3 text-[#0B7A54]" />
                              Step 02 · Bounded Execution
                            </div>
                            <span className="font-mono text-[10px] tabular-nums text-[#535F60]">
                              Remaining:{" "}
                              <strong className="text-[#121B1C]">
                                {isHedera
                                  ? `${liveCapNum.toFixed(2)} HBAR`
                                  : `${liveCapNum.toFixed(4)} WETH`}
                              </strong>
                            </span>
                          </div>

                          <h4 className="font-display mt-1 text-base font-bold text-[#121B1C]">
                            Execute swap inside remaining allowance
                          </h4>
                          <p className="mt-0.5 text-xs text-[#535F60]">
                            {isHedera
                              ? `≤ ${activeOrder.mandate.humanApprovalThreshold} HBAR swaps autonomously via Native Allowance; larger trades create a Hedera Scheduled Transaction for Owner sign-off.`
                              : `Routes via Uniswap Trading API on Sepolia under a capped WETH → Permit2 allowance (1-hour expiry).`}
                          </p>

                          {/* Quick Demo Amount Chips */}
                          <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                            <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[#535F60]">
                              Quick amount:
                            </span>
                            {amountPresets.map((preset) => {
                              const activePreset =
                                amountInputByOrder[activeOrder.id] ===
                                preset.value;
                              return (
                                <button
                                  key={preset.label}
                                  type="button"
                                  onClick={() => {
                                    setAmountInputByOrder((prev) => ({
                                      ...prev,
                                      [activeOrder.id]: preset.value,
                                    }));
                                    setAmountFlashKey((k) => k + 1);
                                  }}
                                  className={`tactile-press rounded border px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                                    activePreset
                                      ? "border-[#121B1C] bg-[#121B1C] text-[#F3F2EE]"
                                      : "border-[#121B1C]/15 bg-[#F7F6F2] text-[#121B1C] hover:border-[#121B1C]/45"
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              );
                            })}
                            {isHedera && (
                              <span
                                className={`ml-auto rounded px-2 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                                  Number.parseFloat(
                                    amountInputByOrder[activeOrder.id] || "0"
                                  ) >
                                  Number.parseFloat(
                                    activeOrder.mandate.humanApprovalThreshold
                                  )
                                    ? "bg-[#FEF4DF] text-[#9A5B06]"
                                    : "bg-[#E4F5EE] text-[#0B7A54]"
                                }`}
                              >
                                {Number.parseFloat(
                                  amountInputByOrder[activeOrder.id] || "0"
                                ) >
                                Number.parseFloat(
                                  activeOrder.mandate.humanApprovalThreshold
                                )
                                  ? "Path: Owner Schedule"
                                  : "Path: Autonomous"}
                              </span>
                            )}
                          </div>

                          <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
                            <div
                              key={amountFlashKey}
                              className={`flex flex-1 items-center gap-2 rounded-lg border border-[#121B1C]/20 bg-[#F7F6F2] px-3.5 py-2.5 transition focus-within:border-[#121B1C] focus-within:bg-white ${
                                amountFlashKey > 0 ? "animate-value-flash" : ""
                              }`}
                            >
                              <span className="text-xs font-medium text-[#535F60]">
                                Amount
                              </span>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                aria-label={`Swap amount in ${unitLabel}`}
                                value={amountInputByOrder[activeOrder.id] ?? ""}
                                onChange={(e) =>
                                  setAmountInputByOrder((prev) => ({
                                    ...prev,
                                    [activeOrder.id]: e.target.value,
                                  }))
                                }
                                className="w-full bg-transparent font-mono text-sm font-bold tabular-nums text-[#121B1C] outline-none"
                              />
                              <span className="font-mono text-xs font-semibold text-[#535F60]">
                                {unitLabel}
                              </span>
                            </div>

                            <button
                              type="button"
                              disabled={Boolean(activeBusy) || !roleActive}
                              onClick={() => void handleExecute(activeOrder)}
                              className="tactile-press rounded-lg bg-[#0B7A54] px-5 py-2.5 text-xs font-semibold text-white shadow-[0_6px_16px_-10px_rgba(11,122,84,0.65)] hover:bg-[#086142] disabled:opacity-40"
                            >
                              Execute Swap
                            </button>

                            {isHedera && (
                              <button
                                type="button"
                                disabled={Boolean(activeBusy) || !roleActive}
                                onClick={() =>
                                  void handleExecute(activeOrder, 6, true)
                                }
                                className="tactile-press rounded-lg border border-[#E2BA6F] bg-[#FFF9EC] px-4 py-2.5 text-xs font-semibold text-[#9A5B06] hover:bg-[#FEF4DF] disabled:opacity-40"
                              >
                                Schedule 6 HBAR
                              </button>
                            )}
                          </div>

                          {!roleActive && (
                            <p className="mt-3 text-xs font-medium text-[#B42318]">
                              This order&apos;s ENSv2 agent role is revoked. Open{" "}
                              <button
                                type="button"
                                onClick={() => setDeskTab("guardrails")}
                                className="underline"
                              >
                                Security Proofs
                              </button>{" "}
                              to reactivate.
                            </p>
                          )}
                        </div>
                      </div>
                    ) : (
                      /* Security Proofs Tab */
                      <div
                        key={`desk-guardrails-${activeOrder.id}`}
                        className="animate-panel-enter divide-y divide-[#121B1C]/10"
                      >
                        <div className="pb-6">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#B42318]">
                              Proof 01 · Anti-Escalation Attack
                            </span>
                            <span className="rounded bg-[#FDECEB] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#B42318]">
                              LIVE SEPOLIA REVERT
                            </span>
                          </div>
                          <h4 className="font-display mt-2 text-base font-bold text-[#121B1C]">
                            Simulate a rogue AI trying to raise{" "}
                            <code className="font-mono text-sm">maxAmount</code>
                          </h4>
                          <p className="mt-1 text-xs leading-relaxed text-[#424E50]">
                            Broadcasts a real transaction from the Agent signer
                            trying to raise the cap to{" "}
                            <strong className="font-mono text-[#121B1C]">
                              999,999
                            </strong>{" "}
                            on{" "}
                            <code className="font-mono text-[#121B1C]">
                              {activeOrder.ensSubname}
                            </code>
                            . The isolated ENSv2 resolver rejects it on-chain.
                          </p>

                          {/* Concrete On-Chain Call Preview */}
                          <div className="mt-3 rounded-lg bg-[#121B1C] px-3.5 py-2.5 font-mono text-[11px] leading-relaxed text-[#DCE5E3]">
                            <div className="truncate">
                              <span className="text-[#889999]">tx:</span>{" "}
                              agent.setText(&quot;{activeOrder.ensSubname}
                              &quot;, &quot;order.maxAmount&quot;, &quot;999999&quot;)
                            </div>
                            <div className="mt-0.5 text-[#F97066]">
                              ↳ revert EACUnauthorizedAccountRoles (0x4b27a133)
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={Boolean(activeBusy)}
                            onClick={() => void handleProveRevert(activeOrder.id)}
                            className="tactile-press mt-4 inline-flex items-center gap-2 rounded-lg border border-[#121B1C] bg-[#FCFBF9] px-4 py-2.5 text-xs font-semibold text-[#121B1C] transition hover:bg-[#121B1C] hover:text-white disabled:opacity-40"
                          >
                            <ShieldIcon className="h-3.5 w-3.5 text-[#B42318]" />
                            Run Rogue Write → Prove On-Chain Revert
                          </button>
                        </div>

                        <div className="pt-5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#B42318]">
                              Proof 02 · Isolated Kill Switch
                            </span>
                            <span className="rounded bg-[#E4F5EE] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#0B7A54]">
                              SIBLING STAYS ACTIVE
                            </span>
                          </div>
                          <h4 className="font-display mt-2 text-base font-bold text-[#121B1C]">
                            Revoke only{" "}
                            <span className="font-mono text-sm">
                              {activeOrder.ensSubname}
                            </span>
                          </h4>
                          <p className="mt-1 text-xs leading-relaxed text-[#424E50]">
                            Revokes agent roles on this order&apos;s isolated
                            resolver and resets its spend allowance to{" "}
                            <code className="font-mono font-semibold text-[#121B1C]">
                              0
                            </code>
                            .{" "}
                            {siblingOrder ? (
                              <>
                                Sibling{" "}
                                <code className="font-mono font-semibold text-[#121B1C]">
                                  {siblingOrder.ensSubname}
                                </code>{" "}
                                stays{" "}
                                <strong className="text-[#0B7A54]">
                                  Authorized
                                </strong>{" "}
                                because each order owns its own proxy resolver.
                              </>
                            ) : (
                              "Sibling orders stay Authorized on their own resolvers."
                            )}
                          </p>
                          <div className="mt-4">
                            {roleActive && activeOrder.status !== "cancelled" ? (
                              <button
                                type="button"
                                disabled={Boolean(activeBusy)}
                                onClick={() =>
                                  void handleCancelOrder(activeOrder.id)
                                }
                                className="rounded-lg bg-[#B42318] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#911D14] disabled:opacity-40"
                              >
                                Cancel Order &amp; Revoke Isolated Access
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={Boolean(activeBusy)}
                                onClick={() =>
                                  void handleReactivateOrder(activeOrder.id)
                                }
                                className="rounded-lg bg-[#0B7A54] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#086142] disabled:opacity-40"
                              >
                                Reactivate Order (Restore Roles &amp; Cap)
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </SpotlightPanel>
                </div>
              )}
            </>
          )}
        </section>

        {/* Bottom Swiss Immutable Audit Ledger (Zero Overflow + Expandable Verbatim Payload) */}
        {data && (
          <section
            id="audit"
            className="scroll-mt-24 mt-14 border-t border-[#121B1C]/12 pt-10"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0B7A54]">
                  02 / Hedera Consensus Service · Topic {data.hcsTopicId}
                </p>
                <h2 className="font-display mt-1 text-2xl font-bold tracking-[-0.025em] text-[#121B1C] sm:text-3xl">
                  Immutable Audit Ledger
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {/* Order Filter Controls */}
                <div className="inline-flex rounded-lg border border-[#121B1C]/12 bg-[#ECEAE3] p-0.5 font-mono text-[11px] font-semibold">
                  {(["all", "order-01", "order-02"] as const).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setAuditFilter(key)}
                      className={`rounded-md px-2.5 py-1 transition ${
                        auditFilter === key
                          ? "bg-[#121B1C] text-[#F3F2EE]"
                          : "text-[#535F60] hover:text-[#121B1C]"
                      }`}
                    >
                      {key === "all" ? "All" : key}
                    </button>
                  ))}
                </div>

                <a
                  href={data.hashscanTopicUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B7A54] hover:underline"
                >
                  Inspect Topic
                  <ArrowUpRightIcon className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            <div className="mandate-panel mt-5 overflow-hidden rounded-xl">
              <div className="hidden grid-cols-12 gap-3 border-b border-[#121B1C]/10 bg-[#F7F6F2] px-5 py-3 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#535F60] md:grid">
                <div className="col-span-1">Seq</div>
                <div className="col-span-2">Event</div>
                <div className="col-span-3">Subname</div>
                <div className="col-span-4">Summary</div>
                <div className="col-span-2 text-right">Verification</div>
              </div>

              {filteredHcsMessages.length === 0 ? (
                <div className="p-6 text-xs text-[#535F60]">
                  No HCS messages match this filter yet.
                </div>
              ) : (
                <div className="divide-y divide-[#121B1C]/8">
                  {filteredHcsMessages.map((msg) => {
                    const fmt = formatHcsRow(msg);
                    const isExpanded = expandedSeq === msg.sequenceNumber;
                    return (
                      <div key={msg.sequenceNumber}>
                        <div className="grid grid-cols-1 items-start gap-2.5 px-4 py-3.5 text-xs transition hover:bg-[#F7F6F2] sm:px-5 md:grid-cols-12 md:items-center md:gap-3">
                          <div className="flex items-center justify-between md:col-span-1 md:block">
                            <span className="font-mono text-[11px] font-bold tabular-nums text-[#535F60]">
                              #{msg.sequenceNumber}
                            </span>
                            <span className="md:hidden">
                              <span
                                className={`inline-block rounded border px-2 py-0.5 text-[10px] font-semibold ${fmt.badgeStyle}`}
                              >
                                {fmt.badgeLabel}
                              </span>
                            </span>
                          </div>

                          <div className="hidden md:col-span-2 md:block">
                            <span
                              className={`inline-block rounded border px-2 py-0.5 text-[10px] font-semibold ${fmt.badgeStyle}`}
                            >
                              {fmt.badgeLabel}
                            </span>
                          </div>

                          <div className="min-w-0 truncate font-mono text-[11px] font-semibold text-[#121B1C] md:col-span-3">
                            {msg.parsed?.ensSubname ?? data.parentName}
                          </div>

                          <div className="min-w-0 break-words leading-relaxed text-[#424E50] md:col-span-4">
                            {fmt.isTestnetGuard && (
                              <span className="mr-1.5 inline-block rounded bg-[#ECEAE3] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.06em] text-[#535F60]">
                                Testnet
                              </span>
                            )}
                            {fmt.summary}
                          </div>

                          <div className="flex items-center justify-end gap-3 md:col-span-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSeq(
                                  isExpanded ? null : msg.sequenceNumber
                                )
                              }
                              className="font-mono text-[10px] font-semibold text-[#535F60] hover:text-[#121B1C]"
                            >
                              {isExpanded ? "Hide JSON" : "Payload"}
                            </button>
                            <a
                              href={msg.hashscanUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[11px] font-semibold text-[#0B7A54] hover:underline"
                            >
                              HashScan
                              <ArrowUpRightIcon className="h-3 w-3" />
                            </a>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="border-t border-[#121B1C]/8 bg-[#F3F2EE] px-4 py-3 sm:px-5">
                            <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-[#121B1C]">
                              {msg.rawText}
                            </pre>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Compact Architectural Proof Footer */}
        <footer className="mt-14 border-t border-[#121B1C]/12 pt-6 text-xs text-[#535F60]">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <BoundOrderLogo compact />
              <div>
                <div className="font-display font-semibold text-[#121B1C]">
                  BoundOrder Protocol
                </div>
                <div className="text-[11px] text-[#535F60]">
                  ENSv2 Isolated Resolvers · Hedera HCS &amp; SaucerSwap ·
                  Uniswap Trading API
                </div>
              </div>
            </div>

            {data && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[11px]">
                <a
                  href={`https://sepolia.etherscan.io/address/${data.signers.evmOwner}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-[#121B1C]"
                >
                  Sepolia Owner {shortAddr(data.signers.evmOwner)}
                  <ArrowUpRightIcon className="h-3 w-3" />
                </a>
                <a
                  href={`https://hashscan.io/testnet/account/${data.signers.hederaAgent}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-[#121B1C]"
                >
                  Hedera Agent {data.signers.hederaAgent}
                  <ArrowUpRightIcon className="h-3 w-3" />
                </a>
                <a
                  href={data.hashscanTopicUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#0B7A54] hover:underline"
                >
                  HCS {data.hcsTopicId}
                  <ArrowUpRightIcon className="h-3 w-3" />
                </a>
              </div>
            )}
          </div>
        </footer>
      </main>
    </div>
  );
}
