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
  ArrowRightIcon,
  ArrowUpRightIcon,
  BoundOrderLogo,
  CopyIcon,
  GlassMandateMonoliths,
  ProtocolMarkStrip,
  RefreshIcon,
  ScrollRevealStatement,
} from "@/components/BoundOrderVisuals";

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
  const endsWithPunctuation = /[.!?)]$/.test(trimmed);
  const looksMidWordCut =
    trimmed.length >= 135 &&
    !endsWithPunctuation &&
    /(?:\b(?:and|or|the|of|to|for|in|with|ma|disc|due|is|a)\s*$|[a-zA-Z]{2,}$)/.test(
      trimmed
    );

  if (looksMidWordCut) {
    const withoutLastFragment = trimmed
      .replace(/\s+\S+$/, "")
      .replace(/[,;:\-–—]+$/, "");
    return `${withoutLastFragment}…`;
  }
  return trimmed;
}

function formatHcsRow(msg: HcsMessageRow): {
  label: string;
  dotColor: string;
  textColor: string;
  summary: string;
} {
  const parsed = msg.parsed;
  const rawSummary = parsed?.summary ?? "";

  if (!rawSummary && msg.rawText.trim().startsWith("{")) {
    try {
      const obj = JSON.parse(msg.rawText) as Record<string, unknown>;
      if (obj.event === "BOOTSTRAP_VERIFIED") {
        const owner =
          typeof obj.ownerAccountId === "string" ? obj.ownerAccountId : "Owner";
        const agent =
          typeof obj.agentAccountId === "string" ? obj.agentAccountId : "Agent";
        return {
          label: "Bootstrap",
          dotColor: "#94A3B8",
          textColor: "text-[#CBD5E1]",
          summary: `Protocol initialized on Hedera Testnet — Owner ${owner} & Agent ${agent} verified.`,
        };
      }
      const eventName =
        typeof obj.event === "string" ? obj.event : "System Event";
      return {
        label: "System",
        dotColor: "#94A3B8",
        textColor: "text-[#CBD5E1]",
        summary: `On-chain protocol event recorded (${eventName}).`,
      };
    } catch {
      return {
        label: "Event",
        dotColor: "#94A3B8",
        textColor: "text-[#CBD5E1]",
        summary: cleanTruncatedSummary(msg.rawText.slice(0, 110)),
      };
    }
  }

  switch (parsed?.type) {
    case "AI_DECISION": {
      if (rawSummary.startsWith("WAIT_DEFER")) {
        const detail = rawSummary.replace(
          /^WAIT_DEFER\s*\([^)]*\)\s*[—-]\s*/i,
          ""
        );
        return {
          label: "Guard Deferred",
          dotColor: "#FBBF24",
          textColor: "text-[#FDE68A]",
          summary: cleanTruncatedSummary(
            detail ||
              "Fail-closed guard held trade due to testnet oracle distortion or cap constraints."
          ),
        };
      }
      if (rawSummary.startsWith("REJECT")) {
        const detail = rawSummary.replace(/^REJECT\s*\([^)]*\)\s*[—-]\s*/i, "");
        return {
          label: "Guard Blocked",
          dotColor: "#F87171",
          textColor: "text-[#FCA5A5]",
          summary: cleanTruncatedSummary(
            detail ||
              "Fail-closed guard blocked execution due to insufficient allowance or oracle spread."
          ),
        };
      }
      return {
        label: "AI Check",
        dotColor: "#34D399",
        textColor: "text-[#A7F3D0]",
        summary: cleanTruncatedSummary(rawSummary),
      };
    }
    case "ORDER_EXECUTED":
      return {
        label: "Swap Filled",
        dotColor: "#34D399",
        textColor: "text-[#6EE7B7]",
        summary: rawSummary,
      };
    case "ORDER_SCHEDULED":
      return {
        label: "Scheduled",
        dotColor: "#FBBF24",
        textColor: "text-[#FDE68A]",
        summary: rawSummary,
      };
    case "ORDER_APPROVED":
      return {
        label: "Owner Signed",
        dotColor: "#34D399",
        textColor: "text-[#6EE7B7]",
        summary: rawSummary,
      };
    case "ORDER_CANCELLED":
      return {
        label: "Revoked",
        dotColor: "#F87171",
        textColor: "text-[#FCA5A5]",
        summary: rawSummary,
      };
    case "ORDER_REACTIVATED":
      return {
        label: "Reactivated",
        dotColor: "#34D399",
        textColor: "text-[#A7F3D0]",
        summary: rawSummary,
      };
    case "EAC_REVERT_PROVED":
      return {
        label: "Attack Reverted",
        dotColor: "#F87171",
        textColor: "text-[#FCA5A5]",
        summary: rawSummary,
      };
    default:
      return {
        label: parsed?.type ?? "Event",
        dotColor: "#94A3B8",
        textColor: "text-[#CBD5E1]",
        summary: cleanTruncatedSummary(rawSummary || msg.rawText.slice(0, 120)),
      };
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
  const [auditFilter, setAuditFilter] = useState<"all" | "order-01" | "order-02">(
    "all"
  );
  const [expandedSeq, setExpandedSeq] = useState<number | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showFloatingDock, setShowFloatingDock] = useState(false);
  const [recoilKey, setRecoilKey] = useState(0);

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

  useEffect(() => {
    const onScroll = () => {
      setShowFloatingDock(window.scrollY > 360);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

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
    setBusy(
      orderId,
      "Evaluating DEX quote, oracle spread, and live allowance…"
    );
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
      const isHold =
        json.enforcement.finalAction === "WAIT_DEFER" ||
        json.enforcement.finalAction === "REJECT";
      setBanner(orderId, {
        kind: isHold ? "revert" : "success",
        title: isHold
          ? `Fail-closed guard held trade (${json.enforcement.finalAction}) · HCS #${json.hcs.sequenceNumber}`
          : `Market check cleared (${json.enforcement.finalAction}) · HCS #${json.hcs.sequenceNumber}`,
        detail: isHold
          ? "Testnet oracle spread or remaining allowance did not meet full-cap rules. Smaller bounded swaps below remain available."
          : `Execution mode: ${json.enforcement.executionMode}. Reasoning anchored on Hedera HCS.`,
        links: [
          {
            label: `HashScan #${json.hcs.sequenceNumber}`,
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
              label: "ENSv2 Status",
              href: `https://sepolia.etherscan.io/tx/${json.scheduled.ensStatusTxHash}`,
            },
            {
              label: `HCS #${json.scheduled.hcs.sequenceNumber}`,
              href: json.scheduled.hcs.hashscanUrl,
            },
          ],
        });
      } else if (json.swap) {
        const isHed = order.mandate.venue === "hedera_saucerswap";
        setBanner(order.id, {
          kind: "success",
          title: isHed
            ? `Swap settled · ${json.swap.amountInHbar} HBAR → ~${json.swap.expectedOutFormatted}`
            : `Swap settled · ${json.swap.amountInEth} WETH → ~${json.swap.expectedOutUsdc}`,
          detail: isHed
            ? `Executed on SaucerSwap V1 and recorded back to ${order.ensSubname}.`
            : `Executed via Uniswap Trading API (${json.swap.routing}) under ${json.swap.cappedAllowanceEth} WETH Permit2 cap.`,
          links: [
            {
              label: isHed ? "HashScan Swap" : "Etherscan Swap",
              href: isHed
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
    setRecoilKey((k) => k + 1);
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
      setRecoilKey((k) => k + 1);
      setBanner(orderId, {
        kind: "revert",
        title: json.reverted
          ? "Blocked on-chain · EACUnauthorizedAccountRoles"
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
          label: "Hedera Cap → 0",
          href: json.hederaAllowanceRevoke.hashscanUrl,
        });
      }
      if (json.uniswapAllowanceRevoke?.etherscanPermit2RevokeUrl) {
        links.push({
          label: "Permit2 Cap → 0",
          href: json.uniswapAllowanceRevoke.etherscanPermit2RevokeUrl,
        });
      }
      setBanner(orderId, {
        kind: "revert",
        title: `${json.ensSubname} cancelled & isolated`,
        detail:
          "Agent permissions were revoked on this subname resolver and allowance reset to 0. Notice the sibling subname remains Authorized.",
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
          "Owner restored scoped status/txHash roles on this isolated resolver and returned the order to active status.",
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
        detail: "Owner multicall saved new limits to this isolated resolver.",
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

  const maxCapNum =
    Number.parseFloat(activeOrder?.mandate.maxAmount ?? "1") || 1;
  const liveCapNum = isHedera
    ? (data?.balances.hederaOwnerToAgentAllowanceHbar ?? 0)
    : Number.parseFloat(
        data?.balances.uniswapAllowance?.wethToPermit2AllowanceEth ?? "0"
      );
  const capPct = Math.max(
    0,
    Math.min(100, Math.round((liveCapNum / maxCapNum) * 100))
  );
  const allowanceBelowFullCap = liveCapNum > 0 && liveCapNum < maxCapNum;

  const filteredHcsMessages = (data?.hcsMessages ?? []).filter((msg) => {
    if (auditFilter === "all") return true;
    const sub = msg.parsed?.ensSubname ?? "";
    const oid = msg.parsed?.orderId ?? "";
    return oid === auditFilter || sub.startsWith(`${auditFilter}.`);
  });

  const amountPresets = isHedera
    ? [
        { label: "1 HBAR", value: "1" },
        { label: "5 HBAR", value: "5" },
        { label: "6 HBAR · Sign", value: "6" },
      ]
    : [
        { label: "0.0005 WETH", value: "0.0005" },
        { label: "0.001 WETH", value: "0.001" },
      ];

  const currentAmountNum = Number.parseFloat(
    (activeOrder && amountInputByOrder[activeOrder.id]) || "0"
  );
  const needsOwnerSchedule =
    Boolean(isHedera) &&
    currentAmountNum >
      Number.parseFloat(activeOrder?.mandate.humanApprovalThreshold ?? "5");

  return (
    <div className="relative min-h-screen bg-[#F6F5F2] text-[#0E1113]">
      {/* =====================================================================
          ACT I · THE GALLERY HERO (Bright Museum Sunlight + Glass Monoliths)
         ===================================================================== */}
      <section className="relative flex min-h-[92vh] flex-col justify-between overflow-hidden">
        {/* Bespoke Studio Architectural Gallery Photography Backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/visuals/gallery-hero-bg.webp"
            alt=""
            className="h-full w-full object-cover object-right opacity-90"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(90deg, rgba(246,245,242,0.88) 0%, rgba(246,245,242,0.68) 46%, rgba(246,245,242,0.12) 100%)",
            }}
          />
          <div
            className="absolute inset-x-0 bottom-0 h-32"
            style={{
              background:
                "linear-gradient(180deg, transparent 0%, #F6F5F2 100%)",
            }}
          />
        </div>

        {/* Ultra-Minimal Top Bar (Zero Pill Soup, Inspired by Laurel) */}
        <header className="relative z-20 mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-6 sm:px-8">
          <div className="flex items-center gap-5">
            <a href="#" className="shrink-0">
              <BoundOrderLogo />
            </a>
            <span className="hidden items-center gap-2 text-xs text-[#5E6568] sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981] shadow-[0_0_8px_#10B981]" />
              Sepolia &amp; Hedera testnet
            </span>
          </div>

          <nav className="flex items-center gap-5 text-[13px] font-medium text-[#4C5457] sm:gap-7">
            <a
              href="#orders"
              className="hidden transition-colors hover:text-[#0E1113] md:inline"
            >
              Orders
            </a>
            <a
              href="#orders"
              onClick={() => setDeskTab("guardrails")}
              className="hidden transition-colors hover:text-[#0E1113] md:inline"
            >
              Security
            </a>
            <a
              href="#audit"
              className="hidden transition-colors hover:text-[#0E1113] md:inline"
            >
              Audit
            </a>
            {data && (
              <a
                href={data.hashscanTopicUrl}
                target="_blank"
                rel="noreferrer"
                className="hidden items-center gap-1 font-mono text-xs text-[#5E6568] transition-colors hover:text-[#0E1113] lg:inline-flex"
              >
                HCS {data.hcsTopicId}
                <ArrowUpRightIcon className="h-3 w-3" />
              </a>
            )}
            <button
              type="button"
              onClick={() => void loadOrders()}
              disabled={syncing}
              className="luxury-press inline-flex items-center gap-1.5 rounded-full border border-[#0E1113]/15 bg-white/60 px-4 py-1.5 text-xs font-medium text-[#0E1113] backdrop-blur-md hover:border-[#0E1113]/40 hover:bg-white disabled:opacity-50"
            >
              <RefreshIcon
                className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`}
              />
              Sync
            </button>
          </nav>
        </header>

        {/* Main Gallery Composition */}
        <div className="relative z-10 mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-12 px-5 py-8 sm:px-8 lg:grid-cols-12 lg:gap-8 lg:py-10">
          <div className="animate-fade-rise lg:col-span-6">
            <h1 className="font-serif-editorial text-[52px] font-medium leading-[0.98] tracking-[-0.03em] text-[#0E1113] sm:text-[68px] lg:text-[78px]">
              Orders,
              <span className="mt-1 block italic text-[#0B7A54]">
                never your wallet.
              </span>
            </h1>

            <p className="animate-fade-rise-1 mt-6 max-w-md text-[16px] leading-[1.6] text-[#4C5457]">
              Give an AI agent a capped swap on its own ENSv2 subname. Lock
              spend limits once, inspect every decision on Hedera, and revoke
              any order in one click.
            </p>

            <div className="animate-fade-rise-2 mt-9 flex flex-wrap items-center gap-6">
              <a
                href="#orders"
                onClick={() => setDeskTab("trade")}
                className="luxury-press group inline-flex items-center gap-2.5 rounded-full bg-[#0E1113] px-6 py-3 text-[13px] font-medium text-[#F6F5F2] shadow-[0_14px_30px_-14px_rgba(14,17,19,0.55)] hover:bg-[#1E2528]"
              >
                Enter Vault
                <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </a>

              <a
                href="#orders"
                onClick={() => setDeskTab("guardrails")}
                className="group inline-flex items-center gap-1.5 border-b border-[#0E1113]/25 pb-0.5 text-[13px] font-medium text-[#0E1113] transition-colors hover:border-[#0E1113]"
              >
                Prove rogue AI revert
                <ArrowUpRightIcon className="h-3.5 w-3.5 text-[#5E6568] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#0E1113]" />
              </a>
            </div>

            <div className="animate-fade-rise-2 mt-12">
              <ProtocolMarkStrip />
            </div>
          </div>

          <div className="animate-fade-rise-1 lg:col-span-6">
            <GlassMandateMonoliths
              orders={data?.orders ?? []}
              selectedOrderId={selectedOrderId}
              hederaCapHbar={
                data ? data.balances.hederaOwnerToAgentAllowanceHbar : null
              }
              uniswapCapWeth={
                data?.balances.uniswapAllowance?.wethToPermit2AllowanceEth ??
                null
              }
              onSelectOrder={(id) => {
                setSelectedOrderId(id);
                setEditingOrder(null);
              }}
            />
          </div>
        </div>

        {/* Minimal Bottom Scroll Cue */}
        <div className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-5 pb-7 pt-2 sm:px-8">
          <a
            href="#architecture"
            className="inline-flex items-center gap-3 text-xs tracking-wide text-[#5E6568] transition-colors hover:text-[#0E1113]"
          >
            <span className="h-6 w-[1px] overflow-hidden bg-[#0E1113]/15">
              <span className="animate-scroll-line block h-full w-full bg-[#0E1113]" />
            </span>
            Scroll
          </a>

          <span className="font-mono text-[11px] text-[#6B7275]">
            {data?.parentName ?? "boundorder.eth"} · 2 isolated subnames
          </span>
        </div>
      </section>

      {/* =====================================================================
          ACT II · SCROLL-ILLUMINATING EDITORIAL STATEMENT (Leetaudit Craft)
         ===================================================================== */}
      <section
        id="architecture"
        className="mx-auto max-w-5xl px-5 py-20 sm:px-8 sm:py-28"
      >
        <ScrollRevealStatement text="Every conditional swap lives on its own ENSv2 subname. You lock the cap and slippage once. The AI evaluates live markets, anchors its reasoning to Hedera HCS, and executes—without ever touching the limits." />

        <div className="mt-16 grid grid-cols-1 gap-10 border-t border-[#0E1113]/10 pt-10 md:grid-cols-3 md:gap-12">
          <div>
            <div className="font-mono text-[11px] text-[#0B7A54]">01</div>
            <h2 className="mt-2.5 text-[15px] font-semibold tracking-[-0.015em] text-[#0E1113]">
              Isolated ENSv2 Subname
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-[#5E6568]">
              Each order owns a dedicated{" "}
              <code className="font-mono text-[12px] text-[#0E1113]">
                PermissionedResolver
              </code>
              . Only the Owner sets spending caps; the agent can write only
              status and settlement hashes.
            </p>
          </div>

          <div>
            <div className="font-mono text-[11px] text-[#0B7A54]">02</div>
            <h2 className="mt-2.5 text-[15px] font-semibold tracking-[-0.015em] text-[#0E1113]">
              3-Signal Guard on Hedera HCS
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-[#5E6568]">
              Before touching funds, Gemini compares live DEX quotes,
              Chainlink/CoinGecko oracles, and live allowance under a
              deterministic fail-closed enforcer logged to HCS.
            </p>
          </div>

          <div>
            <div className="font-mono text-[11px] text-[#0B7A54]">03</div>
            <h2 className="mt-2.5 text-[15px] font-semibold tracking-[-0.015em] text-[#0E1113]">
              Bounded Swap or Hard Revert
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-[#5E6568]">
              SaucerSwap native allowances &amp; Scheduled Transactions on
              Hedera, capped Permit2 on Uniswap Sepolia. Cancelling one subname
              never disturbs its sibling.
            </p>
          </div>
        </div>
      </section>

      {/* Seamless Architectural Transition: Light Gallery → Dark Sealed Vault */}
      <div
        aria-hidden="true"
        className="h-24 w-full"
        style={{
          background:
            "linear-gradient(180deg, #F6F5F2 0%, #868886 38%, #1C2022 76%, #0A0D0F 100%)",
        }}
      />

      {/* =====================================================================
          ACT III & IV · DEEP OBSIDIAN SEALED EXECUTION VAULT (Laurel Craft)
         ===================================================================== */}
      <div className="relative overflow-hidden bg-[#0A0D0F] text-[#F3F2EE]">
        {/* Subtle Honed-Basalt Studio Skylight Backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[760px] overflow-hidden"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/visuals/vault-dark-bg.webp"
            alt=""
            className="h-full w-full object-cover object-right opacity-45"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(180deg, rgba(10,13,15,0.25) 0%, rgba(10,13,15,0.72) 68%, #0A0D0F 100%)",
            }}
          />
        </div>

        {/* ACT III · ORDER MANDATES WORKSPACE */}
        <section
          id="orders"
          className="relative z-10 mx-auto max-w-6xl scroll-mt-10 px-5 pt-16 sm:px-8 sm:pt-20"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#7D8A8D]">
                Sealed Execution Vault
              </p>
              <h2 className="font-serif-editorial mt-2 text-4xl font-medium tracking-[-0.025em] text-[#F3F2EE] sm:text-5xl">
                Order Mandates
              </h2>
            </div>

            {data && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-[#7D8A8D]">
                <span>Owner {shortAddr(data.signers.evmOwner)}</span>
                <span className="text-white/20">·</span>
                <span>Agent {shortAddr(data.signers.evmAgent)}</span>
              </div>
            )}
          </div>

          {loading && !data && (
            <div className="mt-12 border-y border-white/10 py-14 text-center text-sm text-[#8B9497]">
              Reading live ENSv2 resolvers on Sepolia &amp; Hedera Mirror Node…
            </div>
          )}

          {error && (
            <div className="mt-10 border-l-2 border-[#F87171] pl-4 text-sm text-[#FCA5A5]">
              Could not load on-chain testnet state: {error}
            </div>
          )}

          {data && (
            <>
              {/* Razor-Sharp Sliding Underline Order Switcher (Side-by-Side Isolation) */}
              <div className="mt-10 grid grid-cols-1 border-b border-white/10 sm:grid-cols-2">
                {data.orders.map((order) => {
                  const isSelected = activeOrder?.id === order.id;
                  const authorized = Boolean(
                    order.agentHasStatusRole && order.agentHasTxHashRole
                  );
                  const isHed = order.mandate.venue === "hedera_saucerswap";
                  const remText = isHed
                    ? `${data.balances.hederaOwnerToAgentAllowanceHbar.toFixed(2)} / ${order.mandate.maxAmount} HBAR`
                    : `${Number(data.balances.uniswapAllowance?.wethToPermit2AllowanceEth ?? 0).toFixed(4)} / ${order.mandate.maxAmount} WETH`;

                  return (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => {
                        setSelectedOrderId(order.id);
                        setEditingOrder(null);
                      }}
                      className={`luxury-press group relative flex items-center justify-between gap-4 px-2 py-5 text-left transition-colors sm:px-4 ${
                        isSelected
                          ? "text-[#F3F2EE]"
                          : "text-[#7D8A8D] hover:text-[#CBD5E1]"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={
                            isHed
                              ? "/protocols/saucerswap.webp"
                              : "/protocols/uniswap.webp"
                          }
                          alt={isHed ? "SaucerSwap" : "Uniswap"}
                          width={28}
                          height={28}
                          className={`h-7 w-7 shrink-0 rounded-full object-cover transition-opacity ${
                            isSelected ? "opacity-100" : "opacity-55 group-hover:opacity-85"
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="truncate font-mono text-[13px] font-medium">
                            {order.ensSubname}
                          </div>
                          <div className="mt-0.5 text-xs text-[#7D8A8D]">
                            {order.mandate.pair} ·{" "}
                            <span className="font-mono tabular-nums">
                              {remText}
                            </span>
                          </div>
                        </div>
                      </div>

                      <span
                        className={`inline-flex shrink-0 items-center gap-2 text-xs font-medium ${
                          authorized ? "text-[#34D399]" : "text-[#F87171]"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            authorized
                              ? "bg-[#34D399] shadow-[0_0_8px_#34D399]"
                              : "bg-[#F87171] shadow-[0_0_8px_#F87171]"
                          }`}
                        />
                        {authorized ? "Authorized" : "Revoked"}
                      </span>

                      {/* Smooth Luminous Active Underline */}
                      <span
                        aria-hidden="true"
                        className={`absolute inset-x-0 bottom-[-1px] h-[2px] transition-all duration-300 ${
                          isSelected
                            ? "bg-gradient-to-r from-[#34D399] via-[#F3F2EE] to-transparent opacity-100"
                            : "opacity-0"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              {activeOrder && (
                <div
                  key={`vault-${activeOrder.id}`}
                  className="animate-panel-fade"
                >
                  {/* Laurel-Inspired Luminous Horizontal Allowance Telemetry Strip */}
                  <div className="border-b border-white/[0.08] py-9">
                    <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
                      <div className="lg:col-span-4">
                        <div className="text-xs text-[#7D8A8D]">
                          {isHedera
                            ? "Remaining Hedera Allowance"
                            : "Remaining Sepolia Permit2 Allowance"}
                        </div>
                        <div className="mt-1.5 flex items-baseline gap-2.5 tabular-nums">
                          <span className="font-serif-editorial text-4xl font-medium tracking-[-0.02em] text-[#F3F2EE] sm:text-5xl">
                            {isHedera
                              ? liveCapNum.toFixed(2)
                              : liveCapNum.toFixed(4)}
                          </span>
                          <span className="font-mono text-sm text-[#7D8A8D]">
                            / {activeOrder.mandate.maxAmount} {unitLabel}
                          </span>
                        </div>
                      </div>

                      <div className="lg:col-span-8">
                        <div className="h-3 w-full overflow-hidden rounded-full bg-white/[0.07]">
                          <div
                            className={`h-full rounded-full transition-all duration-700 ease-out ${
                              roleActive
                                ? "luminous-bar-emerald"
                                : "luminous-bar-crimson"
                            }`}
                            style={{ width: `${Math.max(capPct, roleActive ? 4 : 0)}%` }}
                          />
                        </div>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#7D8A8D]">
                          <span>
                            {allowanceBelowFullCap
                              ? `Remaining allowance is below the full ${activeOrder.mandate.maxAmount} ${unitLabel} policy cap after prior testnet fills — smaller trades execute normally; full-cap AI checks defer.`
                              : `Strict on-chain spend ceiling enforced directly at the venue layer.`}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-[#A7B3B6]">
                            {capPct}% available
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Clean Hairline Two-Column Workspace (Zero Boxed Clutter) */}
                  <div className="grid grid-cols-1 gap-12 pt-10 lg:grid-cols-12 lg:gap-0 lg:divide-x lg:divide-white/[0.08]">
                    {/* LEFT (5 cols): Owner-Locked Mandate Specification */}
                    <div className="lg:col-span-5 lg:pr-10">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium tracking-wide text-[#7D8A8D]">
                          Owner-locked ENSv2 mandate
                        </span>
                        <button
                          type="button"
                          disabled={Boolean(activeBusy)}
                          onClick={() =>
                            editingOrder === activeOrder.id
                              ? setEditingOrder(null)
                              : startEditMandate(activeOrder)
                          }
                          className="text-xs font-medium text-[#A7B3B6] transition-colors hover:text-[#F3F2EE] disabled:opacity-40"
                        >
                          {editingOrder === activeOrder.id
                            ? "Close editor"
                            : "Edit bounds"}
                        </button>
                      </div>

                      {editingOrder === activeOrder.id ? (
                        <div className="animate-panel-fade mt-5 space-y-4 border-t border-white/[0.08] pt-5 text-xs">
                          <div className="grid grid-cols-3 gap-3">
                            <label className="flex flex-col gap-1.5">
                              <span className="text-[11px] text-[#7D8A8D]">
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
                                className="border-b border-white/20 bg-transparent pb-1.5 font-mono text-sm text-[#F3F2EE] outline-none focus:border-[#34D399]"
                              />
                            </label>
                            <label className="flex flex-col gap-1.5">
                              <span className="text-[11px] text-[#7D8A8D]">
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
                                className="border-b border-white/20 bg-transparent pb-1.5 font-mono text-sm text-[#F3F2EE] outline-none focus:border-[#34D399]"
                              />
                            </label>
                            <label className="flex flex-col gap-1.5">
                              <span className="text-[11px] text-[#7D8A8D]">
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
                                className="border-b border-white/20 bg-transparent pb-1.5 font-mono text-sm text-[#F3F2EE] outline-none focus:border-[#34D399]"
                              />
                            </label>
                          </div>

                          <label className="flex flex-col gap-1.5">
                            <span className="text-[11px] text-[#7D8A8D]">
                              Strategy intent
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
                              className="border-b border-white/20 bg-transparent pb-1.5 text-xs leading-relaxed text-[#F3F2EE] outline-none focus:border-[#34D399]"
                            />
                          </label>

                          <button
                            type="button"
                            disabled={Boolean(activeBusy)}
                            onClick={() =>
                              void handleSaveMandate(activeOrder.id)
                            }
                            className="luxury-press rounded-full bg-[#F3F2EE] px-5 py-2 text-xs font-medium text-[#0A0D0F] hover:bg-white disabled:opacity-40"
                          >
                            Save to ENSv2 (Owner Tx)
                          </button>
                        </div>
                      ) : (
                        <dl className="mt-4 divide-y divide-white/[0.07] text-[13px] tabular-nums">
                          <div className="flex items-center justify-between py-3">
                            <dt className="text-[#7D8A8D]">Trading pair</dt>
                            <dd className="font-mono font-medium text-[#F3F2EE]">
                              {activeOrder.mandate.pair}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between py-3">
                            <dt className="text-[#7D8A8D]">Policy cap</dt>
                            <dd className="font-mono font-medium text-[#F3F2EE]">
                              {activeOrder.mandate.maxAmount} {unitLabel}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between py-3">
                            <dt className="text-[#7D8A8D]">Max slippage</dt>
                            <dd className="font-mono text-[#D5DCDF]">
                              {(
                                activeOrder.mandate.maxSlippageBps / 100
                              ).toFixed(2)}
                              % · {activeOrder.mandate.maxSlippageBps} bps
                            </dd>
                          </div>
                          <div className="flex items-center justify-between py-3">
                            <dt className="text-[#7D8A8D]">
                              Owner counter-sign
                            </dt>
                            <dd className="font-mono text-[#D5DCDF]">
                              Above {activeOrder.mandate.humanApprovalThreshold}{" "}
                              {unitLabel}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between py-3">
                            <dt className="text-[#7D8A8D]">Isolated resolver</dt>
                            <dd className="inline-flex items-center gap-2 font-mono text-xs text-[#D5DCDF]">
                              {activeOrder.resolverAddress ? (
                                <>
                                  <a
                                    href={`https://sepolia.etherscan.io/address/${activeOrder.resolverAddress}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 hover:text-[#F3F2EE] hover:underline"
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
                                    className="text-[#7D8A8D] hover:text-[#F3F2EE]"
                                  >
                                    {copiedKey === "resolver" ? (
                                      <span className="text-[11px] text-[#34D399]">
                                        ✓
                                      </span>
                                    ) : (
                                      <CopyIcon className="h-3 w-3" />
                                    )}
                                  </button>
                                </>
                              ) : (
                                "—"
                              )}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between py-3">
                            <dt className="text-[#7D8A8D]">Agent write scope</dt>
                            <dd
                              className={`inline-flex items-center gap-2 font-mono text-xs ${
                                roleActive ? "text-[#34D399]" : "text-[#F87171]"
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  roleActive ? "bg-[#34D399]" : "bg-[#F87171]"
                                }`}
                              />
                              {roleActive ? "status, txHash only" : "Revoked"}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between py-3">
                            <dt className="text-[#7D8A8D]">Agent holdings</dt>
                            <dd className="font-mono text-xs text-[#D5DCDF]">
                              {isHedera
                                ? `${formatTokenAmount(data.balances.hederaAgentSauce, 2)} SAUCE`
                                : `${Number(data.balances.uniswapAllowance?.wethBalanceEth ?? 0).toFixed(4)} WETH`}
                            </dd>
                          </div>
                          {activeOrder.lastTxHash && (
                            <div className="flex items-center justify-between py-3">
                              <dt className="text-[#7D8A8D]">Last settlement</dt>
                              <dd>
                                <a
                                  href={
                                    activeOrder.lastTxHash.startsWith("0x")
                                      ? `https://sepolia.etherscan.io/tx/${activeOrder.lastTxHash}`
                                      : `https://hashscan.io/testnet/transaction/${activeOrder.lastTxHash.replace("@", "-").replace(/\.(\d+)$/, "-$1")}`
                                  }
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-mono text-xs text-[#34D399] hover:underline"
                                >
                                  {shortAddr(activeOrder.lastTxHash)}
                                  <ArrowUpRightIcon className="h-3 w-3" />
                                </a>
                              </dd>
                            </div>
                          )}
                        </dl>
                      )}

                      <p className="mt-6 border-t border-white/[0.08] pt-5 font-serif-editorial text-[15px] italic leading-relaxed text-[#9AA5A8]">
                        &ldquo;{activeOrder.mandate.strategyIntent}&rdquo;
                      </p>
                    </div>

                    {/* RIGHT (7 cols): Interactive Execution & Security Proofs */}
                    <div className="lg:col-span-7 lg:pl-10">
                      {/* Minimal Sliding Underline Tab Strip */}
                      <div className="flex items-center justify-between gap-4 border-b border-white/[0.08]">
                        <div className="flex items-center gap-7 text-[13px] font-medium">
                          <button
                            type="button"
                            onClick={() => setDeskTab("trade")}
                            className={`relative pb-3.5 transition-colors ${
                              deskTab === "trade"
                                ? "text-[#F3F2EE]"
                                : "text-[#7D8A8D] hover:text-[#CBD5E1]"
                            }`}
                          >
                            Evaluate &amp; Execute
                            <span
                              className={`absolute inset-x-0 bottom-[-1px] h-[1.5px] bg-[#F3F2EE] transition-opacity duration-200 ${
                                deskTab === "trade"
                                  ? "opacity-100"
                                  : "opacity-0"
                              }`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeskTab("guardrails")}
                            className={`relative inline-flex items-center gap-2 pb-3.5 transition-colors ${
                              deskTab === "guardrails"
                                ? "text-[#F3F2EE]"
                                : "text-[#7D8A8D] hover:text-[#CBD5E1]"
                            }`}
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-[#F87171]" />
                            Security Proofs
                            <span
                              className={`absolute inset-x-0 bottom-[-1px] h-[1.5px] bg-[#F87171] transition-opacity duration-200 ${
                                deskTab === "guardrails"
                                  ? "opacity-100"
                                  : "opacity-0"
                              }`}
                            />
                          </button>
                        </div>

                        <span className="hidden font-mono text-[11px] text-[#7D8A8D] sm:inline">
                          {isHedera
                            ? "SaucerSwap V1 · Hedera"
                            : "Uniswap API · Sepolia"}
                        </span>
                      </div>

                      {/* Quiet Live Progress Indicator */}
                      {activeBusy && (
                        <div className="animate-panel-fade mt-6 flex items-center gap-3 border-l-2 border-[#34D399] pl-4 text-xs text-[#D5DCDF]">
                          <span className="h-2 w-2 shrink-0 animate-ping rounded-full bg-[#34D399]" />
                          <span>{activeBusy}</span>
                        </div>
                      )}

                      {/* Quiet Receipt Slip (Zero Heavy Box Clutter) */}
                      {activeBanner && (
                        <div
                          className={`animate-panel-fade mt-6 border-l-2 py-1 pl-4 text-xs ${
                            activeBanner.kind === "success"
                              ? "border-[#34D399]"
                              : activeBanner.kind === "revert"
                                ? "border-[#FBBF24]"
                                : "border-[#F87171]"
                          }`}
                        >
                          <div className="font-medium text-[#F3F2EE]">
                            {activeBanner.title}
                          </div>
                          <p className="mt-1 leading-relaxed text-[#9AA5A8]">
                            {activeBanner.detail}
                          </p>
                          {activeBanner.links &&
                            activeBanner.links.length > 0 && (
                              <div className="mt-2.5 flex flex-wrap gap-4">
                                {activeBanner.links.map((l) => (
                                  <a
                                    key={l.href + l.label}
                                    href={l.href}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 font-mono text-[11px] text-[#34D399] hover:underline"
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
                          key={`tab-trade-${activeOrder.id}`}
                          className="animate-panel-fade divide-y divide-white/[0.08]"
                        >
                          {/* Pending Hedera Scheduled Approvals */}
                          {isHedera && unexecutedSchedules.length > 0 && (
                            <div className="py-6">
                              <div className="text-xs font-medium text-[#FBBF24]">
                                Pending Owner Signature · Hedera Schedule
                              </div>
                              {unexecutedSchedules.slice(0, 2).map((s) => (
                                <div
                                  key={s.scheduleId}
                                  className="mt-3 flex flex-wrap items-center justify-between gap-3 border-l border-[#FBBF24]/50 pl-4 text-xs"
                                >
                                  <div>
                                    <a
                                      href={s.hashscanUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 font-mono text-[#FDE68A] hover:underline"
                                    >
                                      Schedule {s.scheduleId}
                                      <ArrowUpRightIcon className="h-3 w-3" />
                                    </a>
                                    <div className="mt-0.5 text-[11px] text-[#7D8A8D]">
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
                                    className="luxury-press rounded-full border border-[#FBBF24]/50 px-4 py-1.5 text-xs font-medium text-[#FDE68A] hover:border-[#FBBF24] hover:bg-[#FBBF24]/10 disabled:opacity-40"
                                  >
                                    Owner Sign &amp; Execute
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Step 01 · 3-Signal AI Evaluation */}
                          <div className="py-7">
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                              <div>
                                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#7D8A8D]">
                                  01 · 3-Signal AI Guard
                                </div>
                                <h3 className="mt-1.5 text-lg font-medium tracking-[-0.015em] text-[#F3F2EE]">
                                  Evaluate live market &amp; log to HCS
                                </h3>
                                <p className="mt-1 max-w-md text-xs leading-relaxed text-[#7D8A8D]">
                                  Compares DEX quote, reference oracle spread,
                                  and remaining allowance before anchoring the
                                  verdict to Hedera.
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={Boolean(activeBusy)}
                                onClick={() =>
                                  void handleEvaluate(activeOrder.id)
                                }
                                className="luxury-press shrink-0 rounded-full border border-white/20 bg-white/[0.04] px-5 py-2.5 text-xs font-medium text-[#F3F2EE] hover:border-white/45 hover:bg-white/[0.09] disabled:opacity-40"
                              >
                                Run 3-Signal Check
                              </button>
                            </div>

                            {/* Borderless 3-Column Telemetry Grid */}
                            <div
                              className={`mt-6 grid grid-cols-1 gap-4 border-t border-white/[0.07] pt-5 sm:grid-cols-3 ${
                                activeBusy ? "signal-scanning" : ""
                              }`}
                            >
                              <div>
                                <div className="text-[11px] text-[#7D8A8D]">
                                  DEX Quote
                                </div>
                                <div className="mt-1 font-mono text-xs font-medium text-[#F3F2EE]">
                                  {activeEval
                                    ? activeEval.signals.dexExpectedOut
                                    : isHedera
                                      ? "SaucerSwap V1"
                                      : "Uniswap Trading API"}
                                </div>
                                <div className="mt-0.5 text-[11px] text-[#6B7679]">
                                  {activeEval
                                    ? `Impact ${activeEval.signals.estimatedPriceImpactBps} bps`
                                    : activeOrder.mandate.pair}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-[#7D8A8D]">
                                  Oracle Guard
                                </div>
                                <div className="mt-1 font-mono text-xs font-medium text-[#F3F2EE]">
                                  {activeEval
                                    ? activeEval.signals.referencePrice
                                    : isHedera
                                      ? "CoinGecko Live"
                                      : "Chainlink ETH/USD"}
                                </div>
                                <div className="mt-0.5 text-[11px] text-[#6B7679]">
                                  {activeEval
                                    ? `Spread ${activeEval.signals.priceDeviationBps.toLocaleString()} bps`
                                    : `Max ≤ ${activeOrder.mandate.maxSlippageBps} bps`}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-[#7D8A8D]">
                                  Live Allowance
                                </div>
                                <div className="mt-1 font-mono text-xs font-medium tabular-nums text-[#F3F2EE]">
                                  {activeEval
                                    ? activeEval.signals.remainingAllowance
                                    : isHedera
                                      ? `${liveCapNum.toFixed(2)} HBAR`
                                      : `${liveCapNum.toFixed(4)} WETH`}
                                </div>
                                <div className="mt-0.5 text-[11px] text-[#6B7679]">
                                  {activeEval
                                    ? `Ratio ${activeEval.signals.orderToAllowanceRatio}x`
                                    : "On-chain ceiling"}
                                </div>
                              </div>
                            </div>

                            {activeEval && (
                              <div className="animate-panel-fade mt-5 border-t border-white/[0.07] pt-4 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-2 font-mono text-[11px] font-medium text-[#F3F2EE]">
                                    <span
                                      className={`h-1.5 w-1.5 rounded-full ${
                                        activeEval.enforcement.finalAction.startsWith(
                                          "EXECUTE"
                                        )
                                          ? "bg-[#34D399]"
                                          : activeEval.enforcement
                                                .finalAction === "WAIT_DEFER"
                                            ? "bg-[#FBBF24]"
                                            : "bg-[#F87171]"
                                      }`}
                                    />
                                    {activeEval.enforcement.finalAction} ·{" "}
                                    <span className="text-[#7D8A8D]">
                                      {activeEval.aiDecision.model}
                                    </span>
                                  </span>
                                  <a
                                    href={activeEval.hcs.hashscanUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 font-mono text-[11px] text-[#34D399] hover:underline"
                                  >
                                    HCS #{activeEval.hcs.sequenceNumber}
                                    <ArrowUpRightIcon className="h-3 w-3" />
                                  </a>
                                </div>
                                <p className="mt-2 leading-relaxed text-[#A7B3B6]">
                                  {activeEval.aiDecision.reason}
                                </p>

                                <button
                                  type="button"
                                  onClick={() => setShowChecks((v) => !v)}
                                  className="mt-3 font-mono text-[11px] text-[#7D8A8D] transition-colors hover:text-[#F3F2EE]"
                                >
                                  {showChecks ? "− Hide" : "+ Inspect"} 7
                                  deterministic checks
                                </button>
                                {showChecks && (
                                  <div className="mt-3 space-y-1.5 text-[11px]">
                                    {activeEval.enforcement.checks.map((c) => (
                                      <div
                                        key={c.name}
                                        className="flex items-start justify-between gap-4"
                                      >
                                        <span
                                          className={
                                            c.passed
                                              ? "text-[#34D399]"
                                              : "text-[#F87171]"
                                          }
                                        >
                                          {c.passed ? "✓" : "✕"} {c.name}
                                        </span>
                                        <span className="text-right text-[#7D8A8D]">
                                          {c.detail}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Step 02 · Bounded Execution */}
                          <div className="py-7">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#7D8A8D]">
                                02 · Bounded Execution
                              </span>
                              {isHedera && (
                                <span
                                  className={`inline-flex items-center gap-1.5 text-xs ${
                                    needsOwnerSchedule
                                      ? "text-[#FDE68A]"
                                      : "text-[#6EE7B7]"
                                  }`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      needsOwnerSchedule
                                        ? "bg-[#FBBF24]"
                                        : "bg-[#34D399]"
                                    }`}
                                  />
                                  {needsOwnerSchedule
                                    ? "Owner Schedule path"
                                    : "Autonomous allowance path"}
                                </span>
                              )}
                            </div>

                            <h3 className="mt-1.5 text-lg font-medium tracking-[-0.015em] text-[#F3F2EE]">
                              Execute swap inside remaining allowance
                            </h3>

                            {/* Clean Minimal Preset Row */}
                            <div className="mt-5 flex flex-wrap items-center gap-5 text-xs">
                              {amountPresets.map((preset) => {
                                const isActive =
                                  amountInputByOrder[activeOrder.id] ===
                                  preset.value;
                                return (
                                  <button
                                    key={preset.label}
                                    type="button"
                                    onClick={() =>
                                      setAmountInputByOrder((prev) => ({
                                        ...prev,
                                        [activeOrder.id]: preset.value,
                                      }))
                                    }
                                    className={`border-b pb-1 font-mono transition-colors ${
                                      isActive
                                        ? "border-[#34D399] text-[#F3F2EE]"
                                        : "border-transparent text-[#7D8A8D] hover:text-[#CBD5E1]"
                                    }`}
                                  >
                                    {preset.label}
                                  </button>
                                );
                              })}
                            </div>

                            {/* Luxury Bottom-Bordered Dieter Rams Amount Input */}
                            <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-end">
                              <div className="flex flex-1 items-baseline justify-between gap-3 border-b border-white/20 pb-2.5 transition-colors focus-within:border-[#34D399]">
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  aria-label={`Swap amount in ${unitLabel}`}
                                  value={
                                    amountInputByOrder[activeOrder.id] ?? ""
                                  }
                                  onChange={(e) =>
                                    setAmountInputByOrder((prev) => ({
                                      ...prev,
                                      [activeOrder.id]: e.target.value,
                                    }))
                                  }
                                  className="w-full bg-transparent font-mono text-2xl font-medium tabular-nums text-[#F3F2EE] outline-none"
                                />
                                <span className="font-mono text-xs text-[#7D8A8D]">
                                  {unitLabel}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2.5">
                                <button
                                  type="button"
                                  disabled={Boolean(activeBusy) || !roleActive}
                                  onClick={() =>
                                    void handleExecute(activeOrder)
                                  }
                                  className="luxury-press rounded-full bg-[#F3F2EE] px-6 py-2.5 text-xs font-medium text-[#0A0D0F] hover:bg-white disabled:opacity-35"
                                >
                                  Execute Swap
                                </button>

                                {isHedera && (
                                  <button
                                    type="button"
                                    disabled={
                                      Boolean(activeBusy) || !roleActive
                                    }
                                    onClick={() =>
                                      void handleExecute(activeOrder, 6, true)
                                    }
                                    className="luxury-press rounded-full border border-[#FBBF24]/40 px-4 py-2.5 text-xs font-medium text-[#FDE68A] hover:border-[#FBBF24] hover:bg-[#FBBF24]/10 disabled:opacity-35"
                                  >
                                    Schedule 6 HBAR
                                  </button>
                                )}
                              </div>
                            </div>

                            {!roleActive && (
                              <p className="mt-4 text-xs text-[#FCA5A5]">
                                Agent access on this subname is revoked. Switch
                                to{" "}
                                <button
                                  type="button"
                                  onClick={() => setDeskTab("guardrails")}
                                  className="underline hover:text-white"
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
                          key={`tab-guardrails-${activeOrder.id}`}
                          className="animate-panel-fade divide-y divide-white/[0.08]"
                        >
                          <div className="py-7">
                            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#F87171]">
                              Proof 01 · On-Chain Anti-Escalation
                            </div>
                            <h3 className="mt-1.5 text-lg font-medium tracking-[-0.015em] text-[#F3F2EE]">
                              Rogue AI tries to raise{" "}
                              <code className="font-mono text-base">
                                maxAmount
                              </code>
                            </h3>
                            <p className="mt-1.5 max-w-lg text-xs leading-relaxed text-[#9AA5A8]">
                              Sends a real Sepolia transaction from the Agent
                              key trying to overwrite the cap to 999,999. The
                              isolated ENSv2 resolver rejects it at the contract
                              layer.
                            </p>

                            <div
                              key={recoilKey}
                              className={`mt-5 border-l-2 border-[#F87171]/60 bg-white/[0.025] px-4 py-3 font-mono text-[11px] leading-relaxed ${
                                recoilKey > 0 ? "animate-revert-recoil" : ""
                              }`}
                            >
                              <div className="truncate text-[#D5DCDF]">
                                agent.setText(&quot;{activeOrder.ensSubname}
                                &quot;, &quot;order.maxAmount&quot;,
                                &quot;999999&quot;)
                              </div>
                              <div className="mt-1 text-[#F87171]">
                                ↳ revert EACUnauthorizedAccountRoles
                                (0x4b27a133)
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={Boolean(activeBusy)}
                              onClick={() =>
                                void handleProveRevert(activeOrder.id)
                              }
                              className="luxury-press mt-5 rounded-full border border-white/25 px-5 py-2.5 text-xs font-medium text-[#F3F2EE] hover:border-[#F87171] hover:text-[#FCA5A5] disabled:opacity-40"
                            >
                              Prove On-Chain Revert
                            </button>
                          </div>

                          <div className="py-7">
                            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#F87171]">
                              Proof 02 · Per-Order Blast-Radius Isolation
                            </div>
                            <h3 className="mt-1.5 text-lg font-medium tracking-[-0.015em] text-[#F3F2EE]">
                              Revoke only {activeOrder.ensSubname}
                            </h3>
                            <p className="mt-1.5 max-w-lg text-xs leading-relaxed text-[#9AA5A8]">
                              Revokes agent roles on this order&apos;s resolver
                              and resets its spend allowance to 0.{" "}
                              {siblingOrder && (
                                <>
                                  Sibling{" "}
                                  <span className="font-mono text-[#F3F2EE]">
                                    {siblingOrder.ensSubname}
                                  </span>{" "}
                                  remains{" "}
                                  <span className="text-[#34D399]">
                                    Authorized
                                  </span>{" "}
                                  on its own proxy.
                                </>
                              )}
                            </p>

                            <div className="mt-5">
                              {roleActive &&
                              activeOrder.status !== "cancelled" ? (
                                <button
                                  type="button"
                                  disabled={Boolean(activeBusy)}
                                  onClick={() =>
                                    void handleCancelOrder(activeOrder.id)
                                  }
                                  className="luxury-press rounded-full border border-[#F87171]/50 bg-[#F87171]/10 px-5 py-2.5 text-xs font-medium text-[#FCA5A5] hover:border-[#F87171] hover:bg-[#F87171]/20 disabled:opacity-40"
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
                                  className="luxury-press rounded-full border border-[#34D399]/50 bg-[#34D399]/10 px-5 py-2.5 text-xs font-medium text-[#6EE7B7] hover:border-[#34D399] hover:bg-[#34D399]/20 disabled:opacity-40"
                                >
                                  Reactivate Order (Restore Roles &amp; Cap)
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        {/* ACT IV · BADGE-FREE IMMUTABLE AUDIT LEDGER (Laurel Table Craft) */}
        {data && (
          <section
            id="audit"
            className="relative z-10 mx-auto max-w-6xl scroll-mt-10 px-5 pb-28 pt-24 sm:px-8"
          >
            <div className="flex flex-col gap-5 border-t border-white/[0.09] pt-14 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#7D8A8D]">
                  Hedera Consensus Service · Topic {data.hcsTopicId}
                </p>
                <h2 className="font-serif-editorial mt-2 text-3xl font-medium tracking-[-0.025em] text-[#F3F2EE] sm:text-4xl">
                  Audit Ledger
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-6 text-xs">
                <div className="flex items-center gap-4 font-mono">
                  {(["all", "order-01", "order-02"] as const).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setAuditFilter(key)}
                      className={`border-b pb-1 transition-colors ${
                        auditFilter === key
                          ? "border-[#F3F2EE] text-[#F3F2EE]"
                          : "border-transparent text-[#7D8A8D] hover:text-[#CBD5E1]"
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
                  className="inline-flex items-center gap-1 font-mono text-xs text-[#34D399] hover:underline"
                >
                  HashScan
                  <ArrowUpRightIcon className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            <div className="mt-8">
              <div className="hidden grid-cols-12 gap-4 border-b border-white/[0.09] pb-3 font-mono text-[10px] uppercase tracking-[0.14em] text-[#6B7679] md:grid">
                <div className="col-span-1">Seq</div>
                <div className="col-span-2">Event</div>
                <div className="col-span-3">Subname</div>
                <div className="col-span-4">Summary</div>
                <div className="col-span-2 text-right">Proof</div>
              </div>

              {filteredHcsMessages.length === 0 ? (
                <div className="py-8 text-xs text-[#7D8A8D]">
                  No HCS messages match this filter.
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {filteredHcsMessages.map((msg) => {
                    const fmt = formatHcsRow(msg);
                    const isExpanded = expandedSeq === msg.sequenceNumber;
                    return (
                      <div key={msg.sequenceNumber}>
                        <div className="group grid grid-cols-1 items-start gap-2.5 py-4 text-xs transition-colors hover:bg-white/[0.02] md:grid-cols-12 md:items-center md:gap-4">
                          <div className="flex items-center justify-between md:col-span-1 md:block">
                            <span className="font-mono text-[11px] tabular-nums text-[#6B7679]">
                              #{msg.sequenceNumber}
                            </span>
                            <span
                              className={`inline-flex items-center gap-2 font-medium md:hidden ${fmt.textColor}`}
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: fmt.dotColor }}
                              />
                              {fmt.label}
                            </span>
                          </div>

                          <div className="hidden md:col-span-2 md:block">
                            <span
                              className={`inline-flex items-center gap-2 font-medium ${fmt.textColor}`}
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: fmt.dotColor }}
                              />
                              {fmt.label}
                            </span>
                          </div>

                          <div className="min-w-0 truncate font-mono text-[11px] text-[#D5DCDF] md:col-span-3">
                            {msg.parsed?.ensSubname ?? data.parentName}
                          </div>

                          <div className="min-w-0 break-words leading-relaxed text-[#8B9497] md:col-span-4">
                            {fmt.summary}
                          </div>

                          <div className="flex items-center justify-end gap-4 md:col-span-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSeq(
                                  isExpanded ? null : msg.sequenceNumber
                                )
                              }
                              className="font-mono text-[11px] text-[#6B7679] transition-colors hover:text-[#F3F2EE]"
                            >
                              {isExpanded ? "Hide" : "Payload"}
                            </button>
                            <a
                              href={msg.hashscanUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[11px] text-[#A7B3B6] transition-colors hover:text-[#34D399]"
                            >
                              HashScan
                              <ArrowUpRightIcon className="h-3 w-3" />
                            </a>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="mb-3 border-l border-white/15 bg-white/[0.02] px-4 py-3">
                            <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-[#A7B3B6]">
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

            {/* Minimal Verification Footer */}
            <footer className="mt-20 flex flex-col justify-between gap-5 border-t border-white/[0.08] pt-8 text-xs text-[#6B7679] sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <BoundOrderLogo dark />
                <span className="hidden text-white/15 sm:inline">·</span>
                <span className="hidden text-[11px] sm:inline">
                  ETHGlobal Agentic Markets
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[11px]">
                <a
                  href={`https://sepolia.etherscan.io/address/${data.signers.evmOwner}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 transition-colors hover:text-[#F3F2EE]"
                >
                  Owner {shortAddr(data.signers.evmOwner)}
                  <ArrowUpRightIcon className="h-3 w-3" />
                </a>
                <a
                  href={`https://hashscan.io/testnet/account/${data.signers.hederaAgent}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 transition-colors hover:text-[#F3F2EE]"
                >
                  Hedera {data.signers.hederaAgent}
                  <ArrowUpRightIcon className="h-3 w-3" />
                </a>
                <a
                  href={data.hashscanTopicUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#34D399] hover:underline"
                >
                  HCS {data.hcsTopicId}
                  <ArrowUpRightIcon className="h-3 w-3" />
                </a>
              </div>
            </footer>
          </section>
        )}
      </div>

      {/* =====================================================================
          FLOATING MINIMAL BOTTOM GLASS DOCK (Leetaudit Craft · Desktop & Mobile)
         ===================================================================== */}
      <nav
        aria-label="Quick navigation dock"
        className={`fixed bottom-5 left-1/2 z-40 -translate-x-1/2 transition-all duration-300 ${
          showFloatingDock
            ? "pointer-events-auto translate-y-0 opacity-100"
            : "pointer-events-none translate-y-4 opacity-0"
        }`}
      >
        <div className="flex items-center gap-4 rounded-full border border-white/15 bg-[#121619]/85 px-4 py-2 text-xs font-medium text-[#D5DCDF] shadow-[0_18px_40px_-10px_rgba(0,0,0,0.6)] backdrop-blur-xl sm:gap-5 sm:px-5">
          <a href="#" aria-label="Back to top" className="shrink-0">
            <BoundOrderLogo dark compact />
          </a>
          <span className="h-3.5 w-[1px] bg-white/15" />
          <a
            href="#orders"
            onClick={() => setDeskTab("trade")}
            className="transition-colors hover:text-white"
          >
            Orders
          </a>
          <a
            href="#orders"
            onClick={() => setDeskTab("guardrails")}
            className="transition-colors hover:text-[#FCA5A5]"
          >
            Security
          </a>
          <a href="#audit" className="transition-colors hover:text-white">
            Audit
          </a>
          <button
            type="button"
            onClick={() => void loadOrders()}
            disabled={syncing}
            className="luxury-press inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-[11px] text-white hover:bg-white/20 disabled:opacity-40"
          >
            <RefreshIcon
              className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`}
            />
            Sync
          </button>
        </div>
      </nav>
    </div>
  );
}
