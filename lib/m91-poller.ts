// Brings answers from the managers' phones back into the app.
//
// SupportPilot usually runs on a laptop or a private server, so M91 cannot call it back.
// Instead, every few seconds this reads each waiting approval's alert and, once
// somebody tapped Approve or Reject, calls resolveApproval() exactly like the
// dashboard does. The waiting approvals live in SQLite and the open alerts live on
// M91, so a restart loses nothing: the next tick picks up where it left off.

import { ACTORS, logActivity } from "./activity";
import { ApprovalError, listPendingApprovals, notifyApprovers, resolveApproval, type ApprovalDecision } from "./approvals";
import { APPROVE_LABEL, isM91Configured, M91Error, readApprovalAlert, REJECT_LABEL } from "./m91";
import type { Action } from "./types";

const DEFAULT_INTERVAL_SECONDS = 5;
const RESEND_EVERY_MS = 60_000; // re-ring an approval M91 has no alert for at most once a minute

const state = globalThis as unknown as {
  __m91Poller?: { timer: NodeJS.Timeout; running: boolean };
  __m91LastResend?: Map<string, number>;
};
const lastResend = (state.__m91LastResend ??= new Map<string, number>());

/** Starts polling once per server process. Does nothing without M91_SEND_LINK. */
export function startM91Poller(): void {
  if (state.__m91Poller || !isM91Configured()) return;
  const seconds = Number(process.env.M91_POLL_SECONDS) || DEFAULT_INTERVAL_SECONDS;
  const poller = { running: false, timer: undefined as unknown as NodeJS.Timeout };
  poller.timer = setInterval(() => void tick(), seconds * 1000);
  poller.timer.unref?.();
  state.__m91Poller = poller;
  void tick();
}

/** One pass over every waiting approval. Exported for tests. */
export async function pollM91Once(): Promise<void> {
  for (const action of listPendingApprovals()) {
    try {
      await checkApproval(action);
    } catch (err) {
      // Network trouble: try again next tick. Anything else is worth a trace.
      if (err instanceof M91Error && err.status === null) return;
      console.error(`[m91] ${action.id}: ${err instanceof Error ? err.message : err}`);
    }
  }
}

async function tick(): Promise<void> {
  const poller = state.__m91Poller;
  if (!poller || poller.running) return; // never overlap two passes
  poller.running = true;
  try {
    await pollM91Once();
  } finally {
    poller.running = false;
  }
}

async function checkApproval(action: Action): Promise<void> {
  const alert = await readApprovalAlert(action.id);

  // M91 has no alert for it: it was raised while M91 was unreachable, or before
  // the link was set. Ring now (and not more than once a minute).
  if (!alert) {
    const last = lastResend.get(action.id) ?? 0;
    if (Date.now() - last < RESEND_EVERY_MS) return;
    lastResend.set(action.id, Date.now());
    await notifyApprovers(action);
    return;
  }

  // Nobody has taken it yet: keep waiting. Until then nothing runs, which is the safe outcome.
  if (!alert.decision) return;

  const decision = toDecision(alert.decision.label);
  if (!decision) {
    logActivity({
      ticketId: action.ticketId,
      actionId: action.id,
      event: "Unknown answer from a phone",
      actor: ACTORS.m91,
      detail: `"${alert.decision.label}" is not Approve or Reject. Decide on the Approvals page.`,
    });
    return;
  }

  const who = `${alert.decidedBy ?? "Manager"} (M91 phone)`;
  try {
    await resolveApproval(action.id, decision, who, alert.note ?? undefined);
  } catch (err) {
    // Someone decided on the dashboard a moment earlier: theirs stands.
    if (!(err instanceof ApprovalError)) throw err;
  }
}

function toDecision(label: string): ApprovalDecision | null {
  if (label === APPROVE_LABEL) return "approve";
  if (label === REJECT_LABEL) return "reject";
  return null;
}
