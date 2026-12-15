import Link from "next/link";
import { RunAllButton } from "@/components/AgentButtons";
import { AutoRefresh } from "@/components/AutoRefresh";
import { NewTicketButton } from "@/components/NewTicketButton";
import { TICKET_STATUS_LABELS, TicketStatusBadge } from "@/components/StatusBadge";
import { TimeAgo } from "@/components/TimeAgo";
import { Card, EmptyState, PageHeader, cn } from "@/components/ui";
import { listCustomerOptions, listTickets, ticketCounts } from "@/lib/queries";
import type { TicketStatus } from "@/lib/types";

const STATUSES: TicketStatus[] = ["new", "ai_working", "waiting_approval", "resolved"];

const STAT_STYLES: Record<TicketStatus, string> = {
  new: "text-sky-600 dark:text-sky-400",
  ai_working: "text-violet-600 dark:text-violet-400",
  waiting_approval: "text-amber-600 dark:text-amber-400",
  resolved: "text-emerald-600 dark:text-emerald-400",
};

export default async function TicketsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status: statusParam } = await searchParams;
  const filter = STATUSES.includes(statusParam as TicketStatus) ? (statusParam as TicketStatus) : undefined;

  const tickets = listTickets(filter);
  const counts = ticketCounts();

  return (
    <>
      <AutoRefresh active={counts.ai_working > 0} />
      <PageHeader
        title="Tickets"
        description="Incoming customer messages and what the AI agent is doing about them."
        actions={
          <>
            <RunAllButton count={counts.new} />
            <NewTicketButton customers={listCustomerOptions()} />
          </>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {STATUSES.map((s) => (
          <Link
            key={s}
            href={filter === s ? "/tickets" : `/tickets?status=${s}`}
            className={cn(
              "rounded-xl border bg-white px-4 py-3 shadow-sm transition-colors hover:border-indigo-300 dark:bg-zinc-900 dark:hover:border-indigo-700",
              filter === s ? "border-indigo-500 ring-1 ring-indigo-500" : "border-zinc-200 dark:border-zinc-800",
            )}
          >
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{TICKET_STATUS_LABELS[s]}</p>
            <p className={cn("mt-1 text-2xl font-semibold tabular-nums", STAT_STYLES[s])}>{counts[s]}</p>
          </Link>
        ))}
      </div>

      {tickets.length === 0 ? (
        <EmptyState title={filter ? `No tickets are "${TICKET_STATUS_LABELS[filter]}"` : "No tickets yet"}>
          {filter ? <Link href="/tickets" className="text-indigo-600 hover:underline">Show all tickets</Link> : "Create a test ticket to get started."}
        </EmptyState>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-100 bg-zinc-50/60 text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
                <tr>
                  <th className="px-5 py-3 font-medium">Ticket</th>
                  <th className="px-5 py-3 font-medium">Customer</th>
                  <th className="px-5 py-3 font-medium">Order</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {tickets.map((t) => (
                  <tr key={t.id} className="group relative hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="px-5 py-3.5">
                      <Link href={`/tickets/${t.id}`} className="after:absolute after:inset-0">
                        <span className="font-medium group-hover:text-indigo-600 dark:group-hover:text-indigo-400">{t.subject}</span>
                      </Link>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                        <span className="font-mono">{t.id}</span>
                        {t.intent && (
                          <span className="rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">{t.intent}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">{t.customerName}</td>
                    <td className="px-5 py-3.5">
                      {t.orderId ? (
                        <>
                          <span className="font-mono text-xs">{t.orderId}</span>
                          <div className="max-w-48 truncate text-xs text-zinc-500 dark:text-zinc-400">{t.orderItem}</div>
                        </>
                      ) : (
                        <span className="text-zinc-400">None</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <TicketStatusBadge status={t.status} />
                      {t.pendingApprovals > 1 && (
                        <span className="ml-1.5 text-xs text-amber-600">×{t.pendingApprovals}</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap text-zinc-500 dark:text-zinc-400">
                      <TimeAgo iso={t.createdAt} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
