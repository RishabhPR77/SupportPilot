"use client";

import { useTransition } from "react";
import { resetDemo, runAgent, runAgentOnAllNew } from "@/app/actions";
import { buttonClass } from "./ui";

const Spark = () => (
  <svg viewBox="0 0 20 20" fill="currentColor" className="size-4" aria-hidden>
    <path d="M10 1a.75.75 0 0 1 .7.48l1.6 4.22 4.22 1.6a.75.75 0 0 1 0 1.4l-4.22 1.6-1.6 4.22a.75.75 0 0 1-1.4 0l-1.6-4.22-4.22-1.6a.75.75 0 0 1 0-1.4l4.22-1.6 1.6-4.22A.75.75 0 0 1 10 1Z" />
  </svg>
);

export function RunAgentButton({ ticketId }: { ticketId: string }) {
  const [pending, start] = useTransition();
  return (
    <button className={buttonClass("primary")} disabled={pending} onClick={() => start(() => runAgent(ticketId))}>
      <Spark />
      {pending ? "Starting…" : "Run AI agent"}
    </button>
  );
}

export function RunAllButton({ count }: { count: number }) {
  const [pending, start] = useTransition();
  if (count === 0) return null;
  return (
    <button className={buttonClass("secondary")} disabled={pending} onClick={() => start(() => runAgentOnAllNew())}>
      <Spark />
      {pending ? "Starting…" : `Run AI on ${count} new ticket${count === 1 ? "" : "s"}`}
    </button>
  );
}

export function ResetDemoButton() {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (confirm("Reset all tickets, orders and the activity log to the demo data?")) start(() => resetDemo());
      }}
      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
    >
      <svg viewBox="0 0 20 20" fill="currentColor" className="size-4" aria-hidden>
        <path
          fillRule="evenodd"
          d="M15.31 11.42a5.5 5.5 0 0 1-9.2 2.47l-.66-.66h2.3a.75.75 0 0 0 0-1.5H4.2a.75.75 0 0 0-.75.75v3.55a.75.75 0 0 0 1.5 0v-1.94l.47.47a7 7 0 0 0 11.71-3.14.75.75 0 1 0-1.45-.39ZM4.69 8.58a5.5 5.5 0 0 1 9.2-2.47l.66.66h-2.3a.75.75 0 0 0 0 1.5h3.55a.75.75 0 0 0 .75-.75V3.97a.75.75 0 0 0-1.5 0v1.94l-.47-.47A7 7 0 0 0 2.87 8.58a.75.75 0 1 0 1.45.39l.37-.39Z"
          clipRule="evenodd"
        />
      </svg>
      {pending ? "Resetting…" : "Reset demo data"}
    </button>
  );
}
