import Link from "next/link";
import { notFound } from "next/navigation";
import { RunAgentButton } from "@/components/AgentButtons";
import { ApprovalButtons } from "@/components/ApprovalButtons";
import { AutoRefresh } from "@/components/AutoRefresh";
import { ActionStatusBadge, ActorBadge, SafetyBadge, TicketStatusBadge } from "@/components/StatusBadge";
import { TimeAgo, WaitingTime } from "@/components/TimeAgo";
import { Card, CardHeader, KeyValue } from "@/components/ui";
import { ACTION_LABELS, describeAction, formatDateTime, formatINR } from "@/lib/format";
import { getTicketDetail } from "@/lib/queries";
import type { Action } from "@/lib/types";

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = getTicketDetail(id);
  if (!detail) notFound();
  const { ticket, customer, order, actions, activity } = detail;

  const storeActions = actions.filter((a) => a.type !== "send_reply");
  const replyAction = actions.find((a) => a.type === "send_reply");
  // The agent rewrites its draft only when something was rejected or refused.
  const rewritten = Boolean(ticket.sentReply) && storeActions.some((a) => a.status === "rejected" || a.status === "failed");

  return (
    <>
      <AutoRefresh active={ticket.status === "ai_working"} />

      <div className="mb-6">
        <Link href="/tickets" className="text-sm text-zinc-500 hover:text-indigo-600 dark:text-zinc-400">
          ← All tickets
        </Link>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{ticket.subject}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
              <span className="font-mono">{ticket.id}</span>
              <span>·</span>
              <TicketStatusBadge status={ticket.status} />
              <span>·</span>
              <span>
                via {ticket.channel}, <TimeAgo iso={ticket.createdAt} />
              </span>
            </div>
          </div>
          {ticket.status === "new" && <RunAgentButton ticketId={ticket.id} />}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Customer message */}
          <Card>
            <CardHeader title={`Message from ${customer.name}`} icon={<span aria-hidden>✉️</span>} />
            <p className="px-5 py-4 text-[15px] leading-relaxed whitespace-pre-line">{ticket.message}</p>
          </Card>

          {/* AI reasoning */}
          <Card>
            <CardHeader
              title="AI reasoning"
              icon={<span aria-hidden>🧠</span>}
              right={
                ticket.intent && (
                  <span className="rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                    {ticket.intent}
                  </span>
                )
              }
            />
            <div className="px-5 py-4">
              {ticket.status === "ai_working" && !ticket.reasoning ? (
                <p className="sp-pulse text-sm text-violet-600 dark:text-violet-400">The agent is reading the ticket…</p>
              ) : ticket.reasoning ? (
                <>
                  <p className="text-[15px] leading-relaxed">{ticket.reasoning}</p>
                  {ticket.aiSource && <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">Decided by {ticket.aiSource}</p>}
                </>
              ) : (
                <p className="text-sm text-zinc-500 dark:text-zinc-400">The AI hasn't looked at this ticket yet.</p>
              )}
            </div>
          </Card>

          {/* Actions */}
          <Card>
            <CardHeader title="Actions" icon={<span aria-hidden>⚡</span>} />
            {storeActions.length === 0 && !replyAction ? (
              <p className="px-5 py-4 text-sm text-zinc-500 dark:text-zinc-400">
                {ticket.reasoning ? "No store actions needed. Reply only." : "No actions yet."}
              </p>
            ) : (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {storeActions.map((a) => (
                  <ActionRow key={a.id} action={a} />
                ))}
                {ticket.reasoning && storeActions.length === 0 && (
                  <li className="px-5 py-3 text-sm text-zinc-500 dark:text-zinc-400">No store actions needed.</li>
                )}
                {replyAction && <ActionRow action={replyAction} />}
              </ul>
            )}
          </Card>

          {/* Reply */}
          {(ticket.sentReply || ticket.proposedReply) && (
            <Card>
              <CardHeader
                title={ticket.sentReply ? "Reply sent to customer" : "Proposed reply"}
                icon={<span aria-hidden>💬</span>}
                right={
                  ticket.sentReply ? (
                    <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      {rewritten ? "Rewritten after a rejection" : "Sent"}
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-amber-600 dark:text-amber-400">Held until approvals are decided</span>
                  )
                }
              />
              <p className="px-5 py-4 text-[15px] leading-relaxed whitespace-pre-line">{ticket.sentReply ?? ticket.proposedReply}</p>
              {rewritten && (
                <details className="border-t border-zinc-100 px-5 py-3 text-sm dark:border-zinc-800">
                  <summary className="cursor-pointer text-zinc-500 dark:text-zinc-400">Show the original draft</summary>
                  <p className="mt-2 whitespace-pre-line text-zinc-500 line-through decoration-zinc-300 dark:text-zinc-400 dark:decoration-zinc-600">
                    {ticket.proposedReply}
                  </p>
                </details>
              )}
            </Card>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          <Card>
            <CardHeader title="Customer" />
            <dl className="px-5 py-3">
              <KeyValue label="Name">{customer.name}</KeyValue>
              <KeyValue label="Email">
                <span className="break-all">{customer.email}</span>
              </KeyValue>
              <KeyValue label="Phone">{customer.phone}</KeyValue>
              <KeyValue label="Customer since">{customer.since.slice(0, 4)}</KeyValue>
            </dl>
          </Card>

          <Card>
            <CardHeader title="Order" />
            {order ? (
              <dl className="px-5 py-3">
                <KeyValue label="Order">
                  <span className="font-mono">{order.id}</span>
                </KeyValue>
                <KeyValue label="Item">{order.item}</KeyValue>
                {order.size && <KeyValue label="Size">{order.size}</KeyValue>}
                <KeyValue label="Total">{formatINR(order.amount)}</KeyValue>
                <KeyValue label="Status">
                  <span className="capitalize">{order.status}</span>
                </KeyValue>
                <KeyValue label="Expected">{formatDateTime(order.eta).split(",")[0]}</KeyValue>
                <div className="pt-2 text-sm">
                  <p className="text-zinc-500 dark:text-zinc-400">Delivery address</p>
                  <p className="mt-0.5 font-medium">{order.address}</p>
                </div>
              </dl>
            ) : (
              <p className="px-5 py-4 text-sm text-zinc-500 dark:text-zinc-400">No order linked.</p>
            )}
          </Card>

          <Card>
            <CardHeader title="Timeline" />
            <ol className="space-y-3 px-5 py-4">
              {activity.map((e) => (
                <li key={e.id} className="relative border-l-2 border-zinc-200 pl-3 dark:border-zinc-700">
                  <p className="text-sm font-medium">{e.event}</p>
                  {e.detail && <p className="text-xs text-zinc-500 dark:text-zinc-400">{e.detail}</p>}
                  <div className="mt-1 flex items-center gap-2 text-xs text-zinc-400">
                    <ActorBadge actor={e.actor} />
                    <TimeAgo iso={e.createdAt} />
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}

function ActionRow({ action: a }: { action: Action }) {
  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{ACTION_LABELS[a.type]}</span>
            <SafetyBadge needsApproval={a.needsApproval} />
            <ActionStatusBadge status={a.status} />
          </div>
          <p className="mt-1 text-sm">{describeAction(a)}</p>
          {a.type === "change_address" && a.params.oldAddress && (
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">Was: {a.params.oldAddress}</p>
          )}
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Why: {a.rationale}</p>
          {a.approvalReason && <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">⚠ {a.approvalReason}</p>}
          {a.decidedBy && (
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              {a.status === "rejected" ? "Rejected" : "Approved"} by {a.decidedBy}, <TimeAgo iso={a.decidedAt!} />
              {a.params.managerNote && <> · “{a.params.managerNote}”</>}
            </p>
          )}
          {a.result && (
            <p className={`mt-1 text-xs ${a.status === "failed" ? "text-rose-600" : "text-emerald-700 dark:text-emerald-400"}`}>
              → {a.result}
            </p>
          )}
        </div>
        {a.status === "pending_approval" && (
          <div className="flex flex-col items-end gap-2">
            <WaitingTime since={a.createdAt} />
            <ApprovalButtons actionId={a.id} size="sm" />
          </div>
        )}
      </div>
    </li>
  );
}
