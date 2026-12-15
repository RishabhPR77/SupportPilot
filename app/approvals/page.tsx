import Link from "next/link";
import type { ReactNode } from "react";
import { ApprovalButtons, ManagerName } from "@/components/ApprovalButtons";
import { AutoRefresh } from "@/components/AutoRefresh";
import { ActionStatusBadge } from "@/components/StatusBadge";
import { TimeAgo, WaitingTime } from "@/components/TimeAgo";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { ACTION_LABELS, formatINR } from "@/lib/format";
import { listApprovalItems, listRecentDecisions, type ApprovalItem } from "@/lib/queries";

export default function ApprovalsPage() {
  const items = listApprovalItems();
  const recent = listRecentDecisions();

  return (
    <>
      {/* Pick up approvals created by the agent in the background. */}
      <AutoRefresh active intervalMs={5000} />
      <PageHeader
        title="Approvals"
        description="Risky actions the AI agent wants to take. Nothing here runs until you decide."
        actions={<ManagerName />}
      />

      {items.length === 0 ? (
        <EmptyState title="All clear 🎉">Nothing is waiting for approval right now.</EmptyState>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <ApprovalCard key={item.action.id} item={item} />
          ))}
        </div>
      )}

      {recent.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-sm font-semibold text-zinc-500 dark:text-zinc-400">Recently decided</h2>
          <Card>
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {recent.map(({ action, ticket, customer }) => (
                <li key={action.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <ActionStatusBadge status={action.status} />
                    <span className="font-medium">{ACTION_LABELS[action.type]}</span>
                    <span className="text-zinc-500 dark:text-zinc-400">for {customer.name}</span>
                    <Link href={`/tickets/${ticket.id}`} className="font-mono text-xs text-indigo-600 hover:underline dark:text-indigo-400">
                      {ticket.id}
                    </Link>
                  </div>
                  <span className="text-zinc-500 dark:text-zinc-400">
                    by {action.decidedBy}, <TimeAgo iso={action.decidedAt!} />
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}
    </>
  );
}

function ApprovalCard({ item }: { item: ApprovalItem }) {
  const { action, ticket, customer, order } = item;
  return (
    <Card className="overflow-hidden border-l-4 border-l-amber-400 dark:border-l-amber-500">
      <div className="flex flex-col gap-5 p-5 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0 flex-1 space-y-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-lg font-semibold">{ACTION_LABELS[action.type]}</h2>
            <WaitingTime since={action.createdAt} />
          </div>

          <ActionDetails item={item} />

          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
            <Field label="Customer">{customer.name}</Field>
            <Field label="Order">{order ? <span className="font-mono">{order.id}</span> : "None"}</Field>
            <Field label="Item">{order?.item ?? "None"}</Field>
            <Field label="Order total">{order ? formatINR(order.amount) : "None"}</Field>
          </dl>

          <div className="space-y-1.5 rounded-lg bg-zinc-50 px-4 py-3 text-sm dark:bg-zinc-800/50">
            <p>
              <span className="font-medium">AI says:</span> {action.rationale}
            </p>
            <p className="text-amber-700 dark:text-amber-400">
              <span className="font-medium">Why approval:</span> {action.approvalReason}
            </p>
            <p className="text-zinc-500 dark:text-zinc-400">
              From ticket{" "}
              <Link href={`/tickets/${ticket.id}`} className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">
                {ticket.id}: {ticket.subject}
              </Link>
            </p>
          </div>
        </div>

        <div className="md:w-64 md:shrink-0">
          <ApprovalButtons actionId={action.id} />
        </div>
      </div>
    </Card>
  );
}

/** The exact change being approved, shown as clearly as possible per action type. */
function ActionDetails({ item: { action, order } }: { item: ApprovalItem }) {
  const p = action.params;
  switch (action.type) {
    case "issue_refund":
    case "issue_discount":
    case "cancel_order":
      return (
        <div className="flex items-baseline gap-3">
          <span className="text-3xl font-semibold tabular-nums">{formatINR(p.amount ?? order?.amount ?? 0)}</span>
          <span className="text-sm text-zinc-500 dark:text-zinc-400">
            {action.type === "issue_refund"
              ? order && `of ${formatINR(order.amount)} paid${p.amount === order.amount ? " (full refund)" : ""}`
              : action.type === "cancel_order"
                ? "refunded when the order is cancelled"
                : "discount code"}
          </span>
        </div>
      );
    case "change_address":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-rose-200 bg-rose-50/60 px-4 py-3 dark:border-rose-900 dark:bg-rose-950/30">
            <p className="text-xs font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-400">Old address</p>
            <p className="mt-1 text-sm">{p.oldAddress ?? order?.address}</p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-4 py-3 dark:border-emerald-900 dark:bg-emerald-950/30">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">New address</p>
            <p className="mt-1 text-sm font-medium">{p.newAddress}</p>
          </div>
        </div>
      );
    case "send_replacement":
      return (
        <p className="text-base">
          Ship a new <span className="font-semibold">{p.item ?? order?.item}</span>
          {p.size && order?.size && p.size !== order.size ? (
            <>
              {" "}in size <span className="text-zinc-500 line-through">{order.size}</span> →{" "}
              <span className="font-semibold">{p.size}</span>
            </>
          ) : p.size ? (
            <> in size {p.size}</>
          ) : null}
          {order && <span className="text-sm text-zinc-500 dark:text-zinc-400"> (worth {formatINR(order.amount)})</span>}
        </p>
      );
    default:
      return null;
  }
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-zinc-500 dark:text-zinc-400">{label}</dt>
      <dd className="mt-0.5 font-medium">{children}</dd>
    </div>
  );
}
