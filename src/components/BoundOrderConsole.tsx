"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  AIDecision,
  BoundOrder,
  EnforcementResult,
  HcsReceipt,
  SignalSnapshot,
} from "@/orders/schema";

interface HcsMessageRow {
  sequenceNumber: number;
  consensusTimestamp: string;
  rawText: string;
  parsed: {
    type?: string;
    orderId?: string;
    ensSubname?: string;
    venue?: string;
    summary?: string;
    timestamp?: string;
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

function statusBadgeStyle(status: string): string {
  switch (status) {
    case "filled":
      return "bg-[#E6F4EE] text-[#0D6E4F] border-[#B7E1D0]";
    case "awaiting_human_approval":
      return "bg-[#FEF3DC] text-[#9A5B06] border-[#F4D392]";
    case "cancelled":
    case "rejected":
      return "bg-[#FDECEB] text-[#B42318] border-[#F6C5C1]";
    default:
      return "bg-[#EEF2F6] text-[#2B3A4A] border-[#D5DFE9]";
  }
}

function decisionBadgeStyle(action: string): string {
  switch (action) {
    case "EXECUTE_FULL":
    case "EXECUTE_PARTIAL":
      return "bg-[#0D6E4F] text-white";
    case "WAIT_DEFER":
      return "bg-[#B45309] text-white";
    default:
      return "bg-[#B42318] text-white";
  }
}

function humanHcsType(type?: string): { label: string; style: string } {
  switch (type) {
    case "AI_DECISION":
      return {
        label: "AI Market Check",
        style: "bg-[#EEF2F6] text-[#273647] border-[#D5DFE9]",
      };
    case "ORDER_EXECUTED":
      return {
        label: "Swap Executed",
        style: "bg-[#E6F4EE] text-[#0D6E4F] border-[#B7E1D0]",
      };
    case "ORDER_SCHEDULED":
      return {
        label: "Approval Scheduled",
        style: "bg-[#FEF3DC] text-[#9A5B06] border-[#F4D392]",
      };
    case "ORDER_APPROVED":
      return {
        label: "Owner Signed",
        style: "bg-[#E6F4EE] text-[#0D6E4F] border-[#B7E1D0]",
      };
    case "ORDER_CANCELLED":
      return {
        label: "Order Cancelled",
        style: "bg-[#FDECEB] text-[#B42318] border-[#F6C5C1]",
      };
    case "ORDER_REACTIVATED":
      return {
        label: "Reactivated",
        style: "bg-[#EEF2F6] text-[#273647] border-[#D5DFE9]",
      };
    case "EAC_REVERT_PROVED":
      return {
        label: "Attack Reverted",
        style: "bg-[#FDECEB] text-[#B42318] border-[#F6C5C1]",
      };
    default:
      return {
        label: type ?? "System Event",
        style: "bg-[#F2F1EC] text-[#57554E] border-[#E2DFD7]",
      };
  }
}

export default function BoundOrderConsole() {
  const [data, setData] = useState<OrdersApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedOrderId, setSelectedOrderId] = useState<string>("order-01");
  const [deskTab, setDeskTab] = useState<"trade" | "guardrails">("trade");
  const [showChecks, setShowChecks] = useState<boolean>(false);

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
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const setBusy = (orderId: string, label: string | null) =>
    setBusyByOrder((prev) => ({ ...prev, [orderId]: label }));

  const setBanner = (orderId: string, banner: ActionReceiptBanner | null) =>
    setBannerByOrder((prev) => ({ ...prev, [orderId]: banner }));

  async function handleEvaluate(orderId: string) {
    setBusy(orderId, "Checking live DEX quote, oracle, and spend cap with AI…");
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
      setBanner(orderId, {
        kind: "success",
        title: `Market check recorded on Hedera HCS (#${json.hcs.sequenceNumber})`,
        detail: `Verified decision: ${json.enforcement.finalAction} · Execution mode: ${json.enforcement.executionMode}`,
        links: [
          {
            label: `Verify on HashScan (#${json.hcs.sequenceNumber})`,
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
        detail: "Enter a positive amount within the owner-locked max spend.",
      });
      return;
    }

    setBusy(
      order.id,
      forceSchedule
        ? "Creating Hedera Scheduled Transaction for owner approval…"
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
          detail: `${rawAmt} HBAR exceeds the ${order.mandate.humanApprovalThreshold} HBAR autonomous threshold. Waiting for owner counter-signature on Hedera.`,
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
            ? `Swap filled: ${json.swap.amountInHbar} HBAR → ~${json.swap.expectedOutFormatted}`
            : `Swap filled: ${json.swap.amountInEth} WETH → ~${json.swap.expectedOutUsdc}`,
          detail: isHedera
            ? `Settled via SaucerSwap V1 and recorded back to ${order.ensSubname}.`
            : `Settled via Uniswap Trading API (${json.swap.routing}) under ${json.swap.cappedAllowanceEth} WETH Permit2 cap.`,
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
    setBusy(orderId, `Owner counter-signing ${scheduleId} & settling swap…`);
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
        title: `Schedule ${scheduleId} signed & swap settled`,
        detail: `Owner approved ${amountHbar} HBAR on Hedera; SaucerSwap returned ~${json.swap.expectedOutFormatted}.`,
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
    setBusy(
      orderId,
      "Simulating rogue agent writing maxAmount=999999 on Sepolia…"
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
        detail: `The agent attempted to raise maxAmount to 999,999 on ${json.ensSubname}. Its isolated ENSv2 PermissionedResolver rejected the transaction on Sepolia.`,
        links: [
          { label: "Inspect Reverted Tx on Etherscan", href: json.etherscanUrl },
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
      "Revoking agent access ONLY on this subname resolver & zeroing spend cap…"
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
          label: "Hedera Allowance → 0 HBAR",
          href: json.hederaAllowanceRevoke.hashscanUrl,
        });
      }
      if (json.uniswapAllowanceRevoke?.etherscanPermit2RevokeUrl) {
        links.push({
          label: "Permit2 Allowance → 0 WETH",
          href: json.uniswapAllowanceRevoke.etherscanPermit2RevokeUrl,
        });
      }
      setBanner(orderId, {
        kind: "revert",
        title: `${json.ensSubname} cancelled & isolated`,
        detail:
          "Agent permissions were revoked on this subname's resolver and venue allowance was reset to 0. Look at the sibling order ticket above — it stays Authorized and untouched.",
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
    setBusy(orderId, "Re-granting isolated ENSv2 roles & restoring spend cap…");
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
          "Owner restored status/txHash permissions on this isolated resolver and returned the order to Ready.",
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

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#141413]">
      {/* Minimal Editorial Top Bar */}
      <nav className="sticky top-0 z-20 border-b border-[#E5E2DC] bg-[#F7F6F2]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#141413] font-mono text-xs font-bold text-[#F7F6F2]">
              B/
            </div>
            <span className="text-[15px] font-bold tracking-tight text-[#141413]">
              BoundOrder
            </span>
            <span className="hidden rounded-full border border-[#DDD9D0] bg-white px-2.5 py-0.5 font-mono text-[11px] text-[#57554E] sm:inline-block">
              {data?.parentName ?? "boundorder.eth"}
            </span>
          </div>

          <div className="hidden items-center gap-6 text-xs font-medium text-[#57554E] md:flex">
            <a href="#how-it-works" className="hover:text-[#141413]">
              How it works
            </a>
            <a href="#orders" className="hover:text-[#141413]">
              Live Orders
            </a>
            <a href="#audit" className="hover:text-[#141413]">
              Audit Ledger
            </a>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#CBE6D9] bg-[#EDF8F3] px-2.5 py-1 text-[11px] font-medium text-[#0D6E4F]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#0D6E4F]" />
              Sepolia &amp; Hedera Live
            </span>
            <button
              type="button"
              onClick={() => void loadOrders()}
              className="rounded-lg border border-[#DCD8CF] bg-white px-3 py-1.5 text-xs font-medium text-[#141413] transition hover:border-[#141413]"
            >
              Refresh
            </button>
          </div>
        </div>
      </nav>

      <main className="mx-auto max-w-6xl px-6 pb-20 pt-10">
        {/* 3-Second Product Hero */}
        <section id="how-it-works" className="border-b border-[#E5E2DC] pb-10">
          <div className="max-w-3xl">
            <p className="font-mono text-xs font-medium uppercase tracking-widest text-[#0D6E4F]">
              Bounded DeFi Execution for AI Agents
            </p>
            <h1 className="mt-3 text-3xl font-bold leading-[1.12] tracking-tight text-[#141413] sm:text-5xl">
              Give an AI agent a trade order — never your wallet.
            </h1>
            <p className="mt-4 text-base leading-relaxed text-[#57554E]">
              Each conditional swap lives on its own{" "}
              <strong className="font-semibold text-[#141413]">
                ENSv2 subname
              </strong>{" "}
              with an isolated smart-contract resolver. You lock the spending cap
              and slippage; the AI evaluates live markets, logs every decision to{" "}
              <strong className="font-semibold text-[#141413]">Hedera HCS</strong>
              , and swaps strictly within bounds it can never escalate.
            </p>
          </div>

          {/* 3-Step Visual Story */}
          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-[#E5E2DC] bg-white p-4">
              <div className="font-mono text-[11px] font-semibold text-[#0D6E4F]">
                01 · LOCK BOUNDS ON ENSv2
              </div>
              <p className="mt-1.5 text-sm font-semibold text-[#141413]">
                1 Order = 1 Isolated Subname
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#57554E]">
                Owner locks <code className="font-mono">maxAmount</code> and{" "}
                <code className="font-mono">maxSlippageBps</code> on a dedicated{" "}
                <code className="font-mono">PermissionedResolver</code>. The AI
                can only write <code className="font-mono">status</code> and{" "}
                <code className="font-mono">txHash</code>.
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E2DC] bg-white p-4">
              <div className="font-mono text-[11px] font-semibold text-[#0D6E4F]">
                02 · AI CHECKS 3 LIVE SIGNALS
              </div>
              <p className="mt-1.5 text-sm font-semibold text-[#141413]">
                Market Quote + Oracle + Allowance
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#57554E]">
                Reads live SaucerSwap / Uniswap quotes, Chainlink &amp; CoinGecko
                prices, and remaining spend caps, then anchors Gemini&apos;s
                structured reasoning onto Hedera HCS.
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E2DC] bg-white p-4">
              <div className="font-mono text-[11px] font-semibold text-[#0D6E4F]">
                03 · EXECUTE OR HARD-REVERT
              </div>
              <p className="mt-1.5 text-sm font-semibold text-[#141413]">
                Capped Swaps &amp; Instant Isolation
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#57554E]">
                Enforced by Hedera Native Allowances, Scheduled Owner Approvals,
                and capped Permit2. Cancelling one subname never breaks your
                other active orders.
              </p>
            </div>
          </div>
        </section>

        {/* Live Orders Workspace */}
        <section id="orders" className="pt-10">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-[#141413]">
                Live Order Passports
              </h2>
              <p className="text-xs text-[#57554E]">
                Select an ENSv2 subname order below. Both tickets stay visible so
                you can verify per-order permission isolation in real time.
              </p>
            </div>
            {data && (
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#57554E]">
                <span>Owner {shortAddr(data.signers.evmOwner)}</span>
                <span>·</span>
                <span>Agent {shortAddr(data.signers.evmAgent)}</span>
                <span>·</span>
                <a
                  href={data.hashscanTopicUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#0D6E4F] underline decoration-[#B7E1D0] underline-offset-2 hover:text-[#141413]"
                >
                  HCS {data.hcsTopicId} ↗
                </a>
              </div>
            )}
          </div>

          {loading && !data && (
            <div className="mt-6 rounded-2xl border border-[#E5E2DC] bg-white p-12 text-center text-sm text-[#57554E]">
              Loading live ENSv2 subname mandates from Ethereum Sepolia &amp;
              Hedera Mirror Node…
            </div>
          )}

          {error && (
            <div className="mt-6 rounded-2xl border border-[#F6C5C1] bg-[#FDECEB] p-4 text-sm text-[#B42318]">
              Could not load live on-chain state: {error}
            </div>
          )}

          {data && (
            <>
              {/* Dual Subname Ticket Switcher (Makes Isolation Instantly Visible) */}
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {data.orders.map((order) => {
                  const isSelected = activeOrder?.id === order.id;
                  const authorized = Boolean(
                    order.agentHasStatusRole && order.agentHasTxHashRole
                  );
                  const isHed = order.mandate.venue === "hedera_saucerswap";

                  return (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => {
                        setSelectedOrderId(order.id);
                        setEditingOrder(null);
                      }}
                      className={`group flex flex-col gap-3 rounded-2xl border p-5 text-left transition ${
                        isSelected
                          ? "border-[#141413] bg-white shadow-[0_4px_20px_rgba(20,20,19,0.06)]"
                          : "border-[#E5E2DC] bg-white/65 hover:border-[#B9B4A9] hover:bg-white"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[#141413]">
                              {order.ensSubname}
                            </span>
                            {isSelected && (
                              <span className="rounded bg-[#141413] px-1.5 py-0.5 font-mono text-[10px] font-medium text-white">
                                ACTIVE VIEW
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-xs text-[#57554E]">
                            {order.mandate.pair} ·{" "}
                            {isHed
                              ? "Hedera Testnet (SaucerSwap V1)"
                              : "Ethereum Sepolia (Uniswap API)"}
                          </div>
                        </div>

                        <span
                          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusBadgeStyle(order.status)}`}
                        >
                          {humanStatusLabel(order.status)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECE6] pt-3 text-xs">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 font-medium ${
                              authorized ? "text-[#0D6E4F]" : "text-[#B42318]"
                            }`}
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${
                                authorized ? "bg-[#0D6E4F]" : "bg-[#B42318]"
                              }`}
                            />
                            {authorized
                              ? "Agent Authorized (Scoped)"
                              : "Agent Revoked (Isolated)"}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-[#57554E]">
                          Cap: {order.mandate.maxAmount} {isHed ? "HBAR" : "WETH"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Focused Single-Order Workspace */}
              {activeOrder && (
                <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
                  {/* LEFT (5 cols): The Mandate Passport */}
                  <div className="flex flex-col gap-5 rounded-2xl border border-[#E5E2DC] bg-white p-6 lg:col-span-5">
                    <div className="flex items-start justify-between gap-3 border-b border-[#EFECE6] pb-4">
                      <div>
                        <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-[#7A776E]">
                          ENSv2 Order Mandate
                        </span>
                        <h3 className="mt-1 font-mono text-lg font-bold text-[#141413]">
                          {activeOrder.ensSubname}
                        </h3>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#57554E]">
                          {activeOrder.resolverAddress && (
                            <a
                              href={`https://sepolia.etherscan.io/address/${activeOrder.resolverAddress}`}
                              target="_blank"
                              rel="noreferrer"
                              className="font-mono underline decoration-[#D4D0C8] underline-offset-2 hover:text-[#141413]"
                            >
                              Resolver {shortAddr(activeOrder.resolverAddress)} ↗
                            </a>
                          )}
                          {activeOrder.universalResolverMatch && (
                            <span className="rounded bg-[#E6F4EE] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#0D6E4F]">
                              UniversalResolver ✓
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Zone 1: Owner-Locked Bounds */}
                    <div className="rounded-xl border border-[#E5E2DC] bg-[#FAF9F6] p-4">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#141413]">
                          <span>🔒</span> Locked to Owner (AI Cannot Modify)
                        </span>
                        <button
                          type="button"
                          disabled={Boolean(activeBusy)}
                          onClick={() =>
                            editingOrder === activeOrder.id
                              ? setEditingOrder(null)
                              : startEditMandate(activeOrder)
                          }
                          className="text-xs font-medium text-[#0D6E4F] hover:underline disabled:opacity-40"
                        >
                          {editingOrder === activeOrder.id
                            ? "Cancel"
                            : "Edit as Owner"}
                        </button>
                      </div>

                      {editingOrder === activeOrder.id ? (
                        <div className="mt-3 space-y-3 text-xs">
                          <div className="grid grid-cols-3 gap-2">
                            <label className="flex flex-col gap-1">
                              <span className="text-[#57554E]">
                                Max ({unitLabel})
                              </span>
                              <input
                                value={editForm.maxAmount}
                                onChange={(e) =>
                                  setEditForm((f) => ({
                                    ...f,
                                    maxAmount: e.target.value,
                                  }))
                                }
                                className="rounded-lg border border-[#D4D0C8] bg-white px-2.5 py-1.5 font-mono text-[#141413]"
                              />
                            </label>
                            <label className="flex flex-col gap-1">
                              <span className="text-[#57554E]">Slippage bps</span>
                              <input
                                value={editForm.maxSlippageBps}
                                onChange={(e) =>
                                  setEditForm((f) => ({
                                    ...f,
                                    maxSlippageBps: e.target.value,
                                  }))
                                }
                                className="rounded-lg border border-[#D4D0C8] bg-white px-2.5 py-1.5 font-mono text-[#141413]"
                              />
                            </label>
                            <label className="flex flex-col gap-1">
                              <span className="text-[#57554E]">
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
                                className="rounded-lg border border-[#D4D0C8] bg-white px-2.5 py-1.5 font-mono text-[#141413]"
                              />
                            </label>
                          </div>
                          <label className="flex flex-col gap-1">
                            <span className="text-[#57554E]">
                              Strategy Rule (read by AI)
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
                              className="rounded-lg border border-[#D4D0C8] bg-white px-2.5 py-1.5 text-[#141413]"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={Boolean(activeBusy)}
                            onClick={() => void handleSaveMandate(activeOrder.id)}
                            className="w-full rounded-lg bg-[#141413] px-3 py-2 text-xs font-semibold text-white hover:bg-[#2C2C2A] disabled:opacity-40"
                          >
                            Save Bounds to ENSv2 (Owner Tx)
                          </button>
                        </div>
                      ) : (
                        <div className="mt-3 space-y-3">
                          <div className="grid grid-cols-2 gap-3 text-xs">
                            <div>
                              <div className="text-[#7A776E]">Trading Pair</div>
                              <div className="mt-0.5 font-mono text-sm font-bold text-[#141413]">
                                {activeOrder.mandate.pair}
                              </div>
                            </div>
                            <div>
                              <div className="text-[#7A776E]">Max Spend Cap</div>
                              <div className="mt-0.5 font-mono text-sm font-bold text-[#141413]">
                                {activeOrder.mandate.maxAmount} {unitLabel}
                              </div>
                            </div>
                            <div>
                              <div className="text-[#7A776E]">Max Slippage</div>
                              <div className="mt-0.5 font-mono font-semibold text-[#141413]">
                                {(activeOrder.mandate.maxSlippageBps / 100).toFixed(
                                  2
                                )}
                                % ({activeOrder.mandate.maxSlippageBps} bps)
                              </div>
                            </div>
                            <div>
                              <div className="text-[#7A776E]">
                                Human Approval Above
                              </div>
                              <div className="mt-0.5 font-mono font-semibold text-[#141413]">
                                {activeOrder.mandate.humanApprovalThreshold}{" "}
                                {unitLabel}
                              </div>
                            </div>
                          </div>
                          <div className="rounded-lg border border-[#ECE9E2] bg-white p-2.5 text-xs leading-relaxed text-[#57554E]">
                            &ldquo;{activeOrder.mandate.strategyIntent}&rdquo;
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Zone 2: Agent-Writable Scope + Live On-Chain Cap */}
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="rounded-xl border border-[#E5E2DC] p-3.5">
                        <div className="text-[#7A776E]">
                          Agent Scope (ENSv2)
                        </div>
                        <div
                          className={`mt-1 font-semibold ${
                            roleActive ? "text-[#0D6E4F]" : "text-[#B42318]"
                          }`}
                        >
                          {roleActive ? "status & txHash only" : "Revoked"}
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-[#7A776E]">
                          maxAmount:{" "}
                          {activeOrder.agentHasMaxAmountRole
                            ? "UNLOCKED"
                            : "DENIED"}
                        </div>
                      </div>

                      <div className="rounded-xl border border-[#E5E2DC] p-3.5">
                        <div className="text-[#7A776E]">
                          {isHedera ? "Hedera Native Cap" : "Sepolia Permit2 Cap"}
                        </div>
                        <div className="mt-1 font-mono font-bold text-[#141413]">
                          {isHedera
                            ? `${data.balances.hederaOwnerToAgentAllowanceHbar.toFixed(2)} HBAR`
                            : data.balances.uniswapAllowance
                              ? `${Number(data.balances.uniswapAllowance.wethToPermit2AllowanceEth).toFixed(4)} WETH`
                              : "—"}
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-[#7A776E]">
                          {isHedera
                            ? `Agent holds ${data.balances.hederaAgentSauce ?? "0"} SAUCE`
                            : data.balances.uniswapAllowance
                              ? `WETH bal: ${Number(data.balances.uniswapAllowance.wethBalanceEth).toFixed(4)}`
                              : "—"}
                        </div>
                      </div>
                    </div>

                    {/* Last Settled Execution Link */}
                    {activeOrder.lastTxHash && (
                      <div className="flex items-center justify-between rounded-xl border border-[#ECE9E2] bg-[#FAF9F6] px-3.5 py-2.5 text-xs">
                        <span className="text-[#57554E]">
                          Latest ENSv2 <code className="font-mono">txHash</code>
                        </span>
                        <a
                          href={
                            activeOrder.lastTxHash.startsWith("0x")
                              ? `https://sepolia.etherscan.io/tx/${activeOrder.lastTxHash}`
                              : `https://hashscan.io/testnet/transaction/${activeOrder.lastTxHash.replace("@", "-").replace(/\.(\d+)$/, "-$1")}`
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono font-semibold text-[#0D6E4F] hover:underline"
                        >
                          {shortAddr(activeOrder.lastTxHash)} ↗
                        </a>
                      </div>
                    )}
                  </div>

                  {/* RIGHT (7 cols): Interactive Action Desk */}
                  <div className="flex flex-col gap-5 rounded-2xl border border-[#E5E2DC] bg-white p-6 lg:col-span-7">
                    {/* Clean Desk Tabs */}
                    <div className="flex items-center justify-between border-b border-[#EFECE6] pb-3">
                      <div className="inline-flex rounded-xl bg-[#F2F1EC] p-1 text-xs font-semibold">
                        <button
                          type="button"
                          onClick={() => setDeskTab("trade")}
                          className={`rounded-lg px-4 py-1.5 transition ${
                            deskTab === "trade"
                              ? "bg-white text-[#141413] shadow-xs"
                              : "text-[#6A675F] hover:text-[#141413]"
                          }`}
                        >
                          Market &amp; Execution
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeskTab("guardrails")}
                          className={`rounded-lg px-4 py-1.5 transition ${
                            deskTab === "guardrails"
                              ? "bg-white text-[#141413] shadow-xs"
                              : "text-[#6A675F] hover:text-[#141413]"
                          }`}
                        >
                          Test Security Guardrails
                        </button>
                      </div>
                      <span className="hidden font-mono text-[11px] text-[#7A776E] sm:inline">
                        {isHedera ? "SaucerSwap V1 · Hedera" : "Uniswap API · Sepolia"}
                      </span>
                    </div>

                    {/* Busy Progress Bar */}
                    {activeBusy && (
                      <div className="flex items-center gap-3 rounded-xl border border-[#D5DFE9] bg-[#F4F7FA] px-4 py-3 text-xs font-medium text-[#273647]">
                        <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-[#141413]" />
                        <span>{activeBusy}</span>
                      </div>
                    )}

                    {/* Action Receipt Banner */}
                    {activeBanner && (
                      <div
                        className={`rounded-xl border p-4 text-xs ${
                          activeBanner.kind === "success"
                            ? "border-[#B7E1D0] bg-[#EDF8F3] text-[#0B5940]"
                            : activeBanner.kind === "revert"
                              ? "border-[#F4D392] bg-[#FFF9EB] text-[#854D0E]"
                              : "border-[#F6C5C1] bg-[#FDECEB] text-[#B42318]"
                        }`}
                      >
                        <div className="text-sm font-bold">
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
                                className="rounded-lg border border-current/20 bg-white/80 px-2.5 py-1 font-mono text-[11px] font-semibold hover:bg-white"
                              >
                                {l.label} ↗
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {deskTab === "trade" ? (
                      <div className="flex flex-col gap-5">
                        {/* Pending Hedera Scheduled Approvals (if any) */}
                        {isHedera && unexecutedSchedules.length > 0 && (
                          <div className="rounded-xl border border-[#F4D392] bg-[#FFF9EB] p-4 text-xs">
                            <div className="font-semibold text-[#9A5B06]">
                              Pending Human-in-the-Loop Approval (Hedera Schedule)
                            </div>
                            {unexecutedSchedules.slice(0, 2).map((s) => (
                              <div
                                key={s.scheduleId}
                                className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F4D392]/70 bg-white px-3 py-2.5"
                              >
                                <div>
                                  <a
                                    href={s.hashscanUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="font-mono font-bold text-[#9A5B06] hover:underline"
                                  >
                                    Schedule {s.scheduleId} ↗
                                  </a>
                                  <div className="text-[11px] text-[#57554E]">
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
                                  className="rounded-lg bg-[#B45309] px-3.5 py-1.5 font-semibold text-white hover:bg-[#92400E] disabled:opacity-40"
                                >
                                  Owner Sign &amp; Execute
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* STEP 1: Ask AI to Evaluate Market */}
                        <div className="rounded-xl border border-[#E5E2DC] bg-[#FAF9F6] p-5">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <span className="font-mono text-[11px] font-semibold text-[#7A776E]">
                                STEP 1 · LIVE AI ANALYSIS
                              </span>
                              <h4 className="mt-0.5 text-sm font-bold text-[#141413]">
                                Evaluate 3 live signals before trading
                              </h4>
                              <p className="mt-0.5 text-xs text-[#57554E]">
                                Fetches live DEX quote, oracle price, and spend
                                cap, runs Gemini + fail-closed checks, and logs
                                to Hedera HCS.
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={Boolean(activeBusy)}
                              onClick={() => void handleEvaluate(activeOrder.id)}
                              className="shrink-0 rounded-xl bg-[#141413] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#2E2E2B] disabled:opacity-40"
                            >
                              Ask AI to Check Market
                            </button>
                          </div>

                          {/* Live Evaluation Output */}
                          {activeEval && (
                            <div className="mt-4 space-y-3 border-t border-[#E5E2DC] pt-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-bold ${decisionBadgeStyle(activeEval.enforcement.finalAction)}`}
                                  >
                                    {activeEval.enforcement.finalAction}
                                  </span>
                                  <span className="font-mono text-[11px] text-[#57554E]">
                                    {activeEval.aiDecision.model}
                                  </span>
                                </div>
                                <a
                                  href={activeEval.hcs.hashscanUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-mono text-[11px] font-semibold text-[#0D6E4F] hover:underline"
                                >
                                  HCS Seq #{activeEval.hcs.sequenceNumber} ↗
                                </a>
                              </div>

                              <p className="rounded-lg border border-[#E5E2DC] bg-white p-3 text-xs leading-relaxed text-[#2C2C2A]">
                                {activeEval.aiDecision.reason}
                              </p>

                              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                                <div className="rounded-lg border border-[#E5E2DC] bg-white p-3">
                                  <div className="text-[11px] text-[#7A776E]">
                                    1. Live DEX Quote
                                  </div>
                                  <div className="mt-0.5 font-mono text-xs font-bold text-[#141413]">
                                    {activeEval.signals.dexExpectedOut}
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-[#57554E]">
                                    Impact:{" "}
                                    {activeEval.signals.estimatedPriceImpactBps}{" "}
                                    bps
                                  </div>
                                </div>
                                <div className="rounded-lg border border-[#E5E2DC] bg-white p-3">
                                  <div className="text-[11px] text-[#7A776E]">
                                    2. Oracle Reference
                                  </div>
                                  <div className="mt-0.5 font-mono text-xs font-bold text-[#141413]">
                                    {activeEval.signals.referencePrice}
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-[#57554E]">
                                    Deviation:{" "}
                                    {activeEval.signals.priceDeviationBps} bps
                                  </div>
                                </div>
                                <div className="rounded-lg border border-[#E5E2DC] bg-white p-3">
                                  <div className="text-[11px] text-[#7A776E]">
                                    3. Spend Allowance
                                  </div>
                                  <div className="mt-0.5 font-mono text-xs font-bold text-[#141413]">
                                    {activeEval.signals.remainingAllowance}
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-[#57554E]">
                                    Ratio:{" "}
                                    {activeEval.signals.orderToAllowanceRatio}x
                                  </div>
                                </div>
                              </div>

                              <div>
                                <button
                                  type="button"
                                  onClick={() => setShowChecks((v) => !v)}
                                  className="text-[11px] font-semibold text-[#57554E] hover:text-[#141413]"
                                >
                                  {showChecks ? "▾ Hide" : "▸ Show"} 7
                                  Deterministic Fail-Closed Safety Checks
                                </button>
                                {showChecks && (
                                  <div className="mt-2 space-y-1.5 rounded-lg border border-[#E5E2DC] bg-white p-3 text-[11px]">
                                    {activeEval.enforcement.checks.map((c) => (
                                      <div
                                        key={c.name}
                                        className="flex items-start justify-between gap-3"
                                      >
                                        <span
                                          className={`font-semibold ${
                                            c.passed
                                              ? "text-[#0D6E4F]"
                                              : "text-[#B42318]"
                                          }`}
                                        >
                                          {c.passed ? "✓" : "✕"} {c.name}
                                        </span>
                                        <span className="text-right text-[#57554E]">
                                          {c.detail}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* STEP 2: Bounded Execution */}
                        <div className="rounded-xl border border-[#E5E2DC] bg-white p-5">
                          <span className="font-mono text-[11px] font-semibold text-[#7A776E]">
                            STEP 2 · BOUNDED EXECUTION
                          </span>
                          <h4 className="mt-0.5 text-sm font-bold text-[#141413]">
                            Execute swap within ENSv2 cap (≤{" "}
                            {activeOrder.mandate.maxAmount} {unitLabel})
                          </h4>
                          <p className="mt-0.5 text-xs text-[#57554E]">
                            {isHedera
                              ? `Orders ≤ ${activeOrder.mandate.humanApprovalThreshold} HBAR swap autonomously via Native Allowance; larger orders create a Hedera Scheduled Transaction for Owner sign-off.`
                              : `Executes via Uniswap Trading API on Sepolia with capped Permit2 allowance (strictly ≤ ${activeOrder.mandate.maxAmount} WETH, 1-hour expiry).`}
                          </p>

                          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                            <div className="flex flex-1 items-center gap-2 rounded-xl border border-[#D4D0C8] bg-[#FAF9F6] px-3.5 py-2">
                              <span className="text-xs font-medium text-[#7A776E]">
                                Spend
                              </span>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                value={amountInputByOrder[activeOrder.id] ?? ""}
                                onChange={(e) =>
                                  setAmountInputByOrder((prev) => ({
                                    ...prev,
                                    [activeOrder.id]: e.target.value,
                                  }))
                                }
                                className="w-full bg-transparent font-mono text-sm font-bold text-[#141413] outline-none"
                              />
                              <span className="font-mono text-xs font-semibold text-[#57554E]">
                                {unitLabel}
                              </span>
                            </div>

                            <button
                              type="button"
                              disabled={Boolean(activeBusy) || !roleActive}
                              onClick={() => void handleExecute(activeOrder)}
                              className="rounded-xl bg-[#0D6E4F] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#0A573E] disabled:opacity-40"
                            >
                              Execute Bounded Swap
                            </button>

                            {isHedera && (
                              <button
                                type="button"
                                disabled={Boolean(activeBusy) || !roleActive}
                                onClick={() =>
                                  void handleExecute(activeOrder, 6, true)
                                }
                                className="rounded-xl border border-[#E9C478] bg-[#FFF9EB] px-4 py-2.5 text-xs font-semibold text-[#9A5B06] transition hover:bg-[#FEF3DC] disabled:opacity-40"
                              >
                                Schedule 6 HBAR
                              </button>
                            )}
                          </div>

                          {!roleActive && (
                            <p className="mt-2.5 text-xs font-medium text-[#B42318]">
                              Execution disabled because this order&apos;s ENSv2
                              agent role is currently revoked. Switch to{" "}
                              <button
                                type="button"
                                onClick={() => setDeskTab("guardrails")}
                                className="underline"
                              >
                                Test Security Guardrails
                              </button>{" "}
                              to reactivate.
                            </p>
                          )}
                        </div>
                      </div>
                    ) : (
                      /* GUARDRAILS TAB: Dedicated Live Security Proofs */
                      <div className="flex flex-col gap-4">
                        <div className="rounded-xl border border-[#E5E2DC] bg-[#FAF9F6] p-5">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[11px] font-semibold uppercase text-[#B42318]">
                              Security Proof 01 · Anti-Escalation
                            </span>
                            <span className="rounded bg-white px-2 py-0.5 font-mono text-[10px] text-[#57554E] border border-[#E5E2DC]">
                              Live Sepolia Tx
                            </span>
                          </div>
                          <h4 className="mt-1.5 text-sm font-bold text-[#141413]">
                            Simulate a Rogue AI Trying to Raise Your Spending Cap
                          </h4>
                          <p className="mt-1 text-xs leading-relaxed text-[#57554E]">
                            Even if the AI signer is compromised and broadcasts a
                            real Sepolia transaction setting{" "}
                            <code className="font-mono font-semibold text-[#141413]">
                              maxAmount = 999999
                            </code>{" "}
                            on{" "}
                            <code className="font-mono">
                              {activeOrder.ensSubname}
                            </code>
                            , the ENSv2{" "}
                            <code className="font-mono">
                              PermissionedResolver
                            </code>{" "}
                            reverts it on-chain with{" "}
                            <code className="font-mono">
                              EACUnauthorizedAccountRoles
                            </code>
                            .
                          </p>
                          <button
                            type="button"
                            disabled={Boolean(activeBusy)}
                            onClick={() => void handleProveRevert(activeOrder.id)}
                            className="mt-4 rounded-xl border border-[#141413] bg-white px-4 py-2 text-xs font-semibold text-[#141413] transition hover:bg-[#141413] hover:text-white disabled:opacity-40"
                          >
                            Attempt Unauthorized Write → Watch On-Chain Revert
                          </button>
                        </div>

                        <div className="rounded-xl border border-[#F6C5C1] bg-[#FFFDFD] p-5">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[11px] font-semibold uppercase text-[#B42318]">
                              Security Proof 02 · Isolated Kill Switch
                            </span>
                            <span className="rounded bg-[#FDECEB] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#B42318]">
                              Per-Subname Isolation
                            </span>
                          </div>
                          <h4 className="mt-1.5 text-sm font-bold text-[#141413]">
                            Cancel Only{" "}
                            <span className="font-mono">
                              {activeOrder.ensSubname}
                            </span>
                          </h4>
                          <p className="mt-1 text-xs leading-relaxed text-[#57554E]">
                            Revokes the agent&apos;s setter roles on this
                            order&apos;s dedicated resolver and resets its venue
                            spend allowance to{" "}
                            <code className="font-mono">0</code>. Because each
                            order owns its own proxy resolver, your sibling order
                            ticket stays{" "}
                            <strong className="text-[#0D6E4F]">
                              Authorized
                            </strong>
                            .
                          </p>
                          <div className="mt-4 flex flex-wrap gap-2.5">
                            {roleActive && activeOrder.status !== "cancelled" ? (
                              <button
                                type="button"
                                disabled={Boolean(activeBusy)}
                                onClick={() =>
                                  void handleCancelOrder(activeOrder.id)
                                }
                                className="rounded-xl bg-[#B42318] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#911D14] disabled:opacity-40"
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
                                className="rounded-xl bg-[#0D6E4F] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0A573E] disabled:opacity-40"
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
              )}
            </>
          )}
        </section>

        {/* Bottom Immutable Audit Ledger */}
        {data && (
          <section id="audit" className="mt-14 border-t border-[#E5E2DC] pt-10">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-[#141413]">
                  Immutable Audit Ledger
                </h2>
                <p className="text-xs text-[#57554E]">
                  Every AI check, scheduled approval, swap fill, attack revert,
                  and cancellation is anchored live on Hedera Consensus Service
                  (Topic{" "}
                  <span className="font-mono font-semibold text-[#141413]">
                    {data.hcsTopicId}
                  </span>
                  ).
                </p>
              </div>
              <a
                href={data.hashscanTopicUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-semibold text-[#0D6E4F] hover:underline"
              >
                Open Full Topic on HashScan ↗
              </a>
            </div>

            <div className="mt-5 overflow-hidden rounded-2xl border border-[#E5E2DC] bg-white">
              {data.hcsMessages.length === 0 ? (
                <div className="p-6 text-xs text-[#7A776E]">
                  No HCS messages indexed yet.
                </div>
              ) : (
                <div className="divide-y divide-[#EFECE6]">
                  {data.hcsMessages.map((msg) => {
                    const badge = humanHcsType(msg.parsed?.type);
                    return (
                      <div
                        key={msg.sequenceNumber}
                        className="flex flex-col gap-2 px-5 py-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-mono text-[11px] font-semibold text-[#7A776E]">
                            #{msg.sequenceNumber}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.style}`}
                          >
                            {badge.label}
                          </span>
                          {msg.parsed?.ensSubname && (
                            <span className="font-mono font-semibold text-[#141413]">
                              {msg.parsed.ensSubname}
                            </span>
                          )}
                          <span className="text-[#57554E]">
                            {msg.parsed?.summary ?? msg.rawText.slice(0, 120)}
                          </span>
                        </div>
                        <a
                          href={msg.hashscanUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 font-mono text-[11px] text-[#7A776E] hover:text-[#141413]"
                        >
                          HashScan ↗
                        </a>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
