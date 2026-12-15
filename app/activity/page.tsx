import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { ActorBadge } from "@/components/StatusBadge";
import { Card, EmptyState, PageHeader, cn } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { listActivity, listActors } from "@/lib/queries";

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ actor?: string }> }) {
  const { actor } = await searchParams;
  const actors = listActors();
  const entries = listActivity({ actor: actor && actors.includes(actor) ? actor : undefined });

  return (
    <>
      <AutoRefresh active intervalMs={5000} />
      <PageHeader title="Activity log" description="Every action, who or what decided it, and when." />

      <div className="mb-4 flex flex-wrap gap-1.5">
        <FilterChip href="/activity" active={!actor} label="Everyone" />
        {actors.map((a) => (
          <FilterChip key={a} href={`/activity?actor=${encodeURIComponent(a)}`} active={actor === a} label={a} />
        ))}
      </div>

      {entries.length === 0 ? (
        <EmptyState title="Nothing logged yet" />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-100 bg-zinc-50/60 text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
                <tr>
                  <th className="px-5 py-3 font-medium">When</th>
                  <th className="px-5 py-3 font-medium">Event</th>
                  <th className="px-5 py-3 font-medium">Decided by</th>
                  <th className="px-5 py-3 font-medium">Ticket</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {entries.map((e) => (
                  <tr key={e.id} className="align-top">
                    <td className="px-5 py-3 whitespace-nowrap text-zinc-500 tabular-nums dark:text-zinc-400" suppressHydrationWarning>
                      {formatDateTime(e.createdAt)}
                    </td>
                    <td className="px-5 py-3">
                      <p className="font-medium">{e.event}</p>
                      {e.detail && <p className="mt-0.5 max-w-xl text-xs text-zinc-500 dark:text-zinc-400">{e.detail}</p>}
                    </td>
                    <td className="px-5 py-3">
                      <ActorBadge actor={e.actor} />
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      {e.ticketId && (
                        <Link href={`/tickets/${e.ticketId}`} className="font-mono text-xs text-indigo-600 hover:underline dark:text-indigo-400" title={e.ticketSubject ?? ""}>
                          {e.ticketId}
                        </Link>
                      )}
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

function FilterChip({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
        active
          ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
          : "border-zinc-200 text-zinc-600 hover:border-zinc-300 dark:border-zinc-700 dark:text-zinc-300",
      )}
    >
      {label}
    </Link>
  );
}
