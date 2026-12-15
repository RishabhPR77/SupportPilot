"use client";

// Approve / Reject controls. The manager's name is remembered in localStorage
// and recorded with every decision in the activity log.

import { useEffect, useState, useTransition } from "react";
import { decideApproval } from "@/app/actions";
import { buttonClass } from "./ui";

const NAME_KEY = "supportpilot:manager";
const DEFAULT_NAME = "Store manager";

function readName() {
  if (typeof window === "undefined") return DEFAULT_NAME;
  return localStorage.getItem(NAME_KEY) || DEFAULT_NAME;
}

export function ManagerName() {
  const [name, setName] = useState(DEFAULT_NAME);
  useEffect(() => setName(readName()), []);
  return (
    <label className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
      Deciding as
      <input
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          localStorage.setItem(NAME_KEY, e.target.value);
        }}
        className="w-40 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-sm font-medium text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
      />
    </label>
  );
}

export function ApprovalButtons({ actionId, size = "md" }: { actionId: string; size?: "sm" | "md" }) {
  const [pending, start] = useTransition();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const pad = size === "sm" ? "px-3 py-1.5" : "";

  function decide(decision: "approve" | "reject") {
    setError(null);
    start(async () => {
      const res = await decideApproval(actionId, decision, readName(), decision === "reject" ? note : undefined);
      if (!res.ok) setError(res.error);
    });
  }

  if (rejecting) {
    return (
      <div className="w-full space-y-2">
        <textarea
          autoFocus
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          placeholder="Optional: why? The AI uses this to write a better reply."
          className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-rose-400 dark:border-zinc-700 dark:bg-zinc-950"
        />
        <div className="flex gap-2">
          <button className={buttonClass("reject", pad)} disabled={pending} onClick={() => decide("reject")}>
            {pending ? "Rejecting…" : "Confirm reject"}
          </button>
          <button className={buttonClass("ghost", pad)} disabled={pending} onClick={() => setRejecting(false)}>
            Cancel
          </button>
        </div>
        {error && <p className="text-sm text-rose-600">{error}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <button className={buttonClass("approve", pad)} disabled={pending} onClick={() => decide("approve")}>
          <svg viewBox="0 0 20 20" fill="currentColor" className="size-4" aria-hidden>
            <path fillRule="evenodd" d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.58l7.3-7.3a1 1 0 0 1 1.4 0Z" clipRule="evenodd" />
          </svg>
          {pending ? "Working…" : "Approve"}
        </button>
        <button className={buttonClass("reject", pad)} disabled={pending} onClick={() => setRejecting(true)}>
          Reject
        </button>
      </div>
      {error && <p className="text-sm text-rose-600">{error}</p>}
    </div>
  );
}
