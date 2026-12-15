// ALL approval logic lives in this file:
//   1. The policy: which actions are safe and which need a human.
//   2. requestApproval(): park a risky action and make the agent wait.
//   3. resolveApproval(): a human decides; the action runs (or not) and the ticket continues.
//
// The AI never decides whether something is risky. It only proposes actions;
// this policy is plain code and is applied to every proposal.
//
// Approvals show up on the dashboard's Approvals page and, when M91_SEND_LINK is set,
// ring the managers' phones through M91 (lib/m91.ts). A tap on the phone comes back
// through the poller (lib/m91-poller.ts) into resolveApproval(), like a dashboard click.

import { ACTORS, logActivity } from "./activity";
import { getDb, now, toAction } from "./db";
import { executeAction } from "./execute";
import { describeAction, formatINR, ACTION_LABELS } from "./format";
import { continueTicket } from "./agent";
import { closeApprovalAlert, isM91Configured, sendApprovalAlert } from "./m91";
import { getTicketDetail } from "./queries";
import type { Action, ActionParams, ActionType } from "./types";

// ---------------------------------------------------------------------------
// 1. Policy
// ---------------------------------------------------------------------------

export const POLICY = {
  /** Discounts up to this amount run automatically. */
  maxAutoDiscount: 200,
  /** Refunds at or above this amount need a manager. */
  refundApprovalThreshold: 500,
} as const;

export interface PolicyDecision {
  required: boolean;
  reason: string | null; // shown to the manager, e.g. "Refunds of ₹500 or more need approval"
}

/** Decides whether an action needs a human. Pure function, easy to test and to change. */
export function checkApprovalPolicy(type: ActionType, params: ActionParams): PolicyDecision {
  switch (type) {
    case "send_reply":
      return { required: false, reason: null };

    case "issue_discount":
      return (params.amount ?? 0) <= POLICY.maxAutoDiscount
        ? { required: false, reason: null }
        : { required: true, reason: `Discounts above ${formatINR(POLICY.maxAutoDiscount)} need approval` };

    case "issue_refund":
      return (params.amount ?? 0) < POLICY.refundApprovalThreshold
        ? { required: false, reason: null }
        : { required: true, reason: `Refunds of ${formatINR(POLICY.refundApprovalThreshold)} or more need approval` };

    case "send_replacement":
      return { required: true, reason: "Replacements ship new stock, so they always need approval" };

    case "change_address":
      return { required: true, reason: "Address changes are a common fraud pattern, so they always need approval" };

    case "cancel_order":
      return { required: true, reason: "Cancellations always need approval" };
  }
}

// ---------------------------------------------------------------------------
// 2. Request an approval
// ---------------------------------------------------------------------------

/**
 * Parks a risky action until a manager decides. The agent stops working on the
 * ticket until every pending approval on it has been resolved.
 */
export function requestApproval(action: Action): Action {
  const decision = checkApprovalPolicy(action.type, action.params);
  const reason = decision.reason ?? "Flagged for review";

  getDb()
    .prepare("UPDATE actions SET status = 'pending_approval', needs_approval = 1, approval_reason = ? WHERE id = ?")
    .run(reason, action.id);

  getDb()
    .prepare("UPDATE tickets SET status = 'waiting_approval', updated_at = ? WHERE id = ?")
    .run(now(), action.ticketId);

  logActivity({
    ticketId: action.ticketId,
    actionId: action.id,
    event: `Approval requested: ${ACTION_LABELS[action.type]}`,
    actor: ACTORS.policy,
    detail: `${describeAction(action)}. ${reason}.`,
  });

  // Extension point: notify the humans who can decide. M91 rings their phones.
  const parked: Action = { ...action, status: "pending_approval", needsApproval: true, approvalReason: reason };
  void notifyApprovers(parked);

  return parked;
}

/**
 * Rings the managers' phones through M91. Never throws and never blocks the agent:
 * if M91 is down the approval still waits on the dashboard, and the poller
 * sends the alert again later (lib/m91-poller.ts).
 */
export async function notifyApprovers(action: Action): Promise<void> {
  if (!isM91Configured()) return;
  // Make sure answers are being read, even on a server started before M91 was set up.
  // (instrumentation.ts starts it at boot; this covers the rest. Idempotent.)
  void import("./m91-poller").then((m) => m.startM91Poller());
  const detail = getTicketDetail(action.ticketId);
  if (!detail) return;
  try {
    const sent = await sendApprovalAlert({ action, ticket: detail.ticket, customer: detail.customer, order: detail.order });
    if (sent.deduplicated) return; // already ringing for this approval
    logActivity({
      ticketId: action.ticketId,
      actionId: action.id,
      event: sent.delivered > 0 ? `Phones rung: ${sent.delivered}` : "No phone could be rung",
      actor: ACTORS.m91,
      detail:
        sent.delivered > 0
          ? `Approve or Reject sent to the managers' phones${sent.unreachable ? `. Not reached: ${sent.unreachable}` : ""}.`
          : `Nobody in the M91 channel can receive alerts yet${sent.unreachable ? ` (${sent.unreachable})` : ""}. Decide on the Approvals page.`,
    });
  } catch (err) {
    logActivity({
      ticketId: action.ticketId,
      actionId: action.id,
      event: "Couldn't ring phones",
      actor: ACTORS.m91,
      detail: `${err instanceof Error ? err.message : String(err)}. Will retry; decide on the Approvals page meanwhile.`,
    });
  }
}

// ---------------------------------------------------------------------------
// 3. Resolve an approval
// ---------------------------------------------------------------------------

export type ApprovalDecision = "approve" | "reject";

export class ApprovalError extends Error {}

/**
 * A manager approves or rejects a waiting action.
 * Approved: the action runs on the store. Rejected: it never runs.
 * Either way the agent then picks the ticket back up (and, once nothing is left
 * waiting, writes and sends the final reply).
 */
export async function resolveApproval(
  actionId: string,
  decision: ApprovalDecision,
  decidedBy: string,
  note?: string,
): Promise<Action> {
  const db = getDb();
  const who = decidedBy.trim() || "Manager";

  // Claim the action atomically so a double click cannot run it twice.
  const newStatus = decision === "approve" ? "approved" : "rejected";
  const claimed = db
    .prepare(
      "UPDATE actions SET status = ?, decided_at = ?, decided_by = ? WHERE id = ? AND status = 'pending_approval'",
    )
    .run(newStatus, now(), who, actionId);
  if (claimed.changes === 0) {
    throw new ApprovalError("This approval was already decided or does not exist.");
  }

  let action = getActionOrThrow(actionId);
  const trimmedNote = note?.trim();

  logActivity({
    ticketId: action.ticketId,
    actionId,
    event: `${decision === "approve" ? "Approved" : "Rejected"}: ${ACTION_LABELS[action.type]}`,
    actor: who,
    detail: `${describeAction(action)}${trimmedNote ? `. Note: "${trimmedNote}"` : ""}`,
  });

  if (trimmedNote) {
    // Keep the manager's note so the agent can use it when writing the reply.
    db.prepare("UPDATE actions SET params = ? WHERE id = ?").run(
      JSON.stringify({ ...action.params, managerNote: trimmedNote }),
      actionId,
    );
  }

  // Decided (on the dashboard or a phone): stop every phone still ringing for it.
  void stopRinging(action);

  if (decision === "approve") action = executeAction(action);

  await continueTicket(action.ticketId);
  return getActionOrThrow(actionId);
}

async function stopRinging(action: Action): Promise<void> {
  if (!isM91Configured()) return;
  try {
    await closeApprovalAlert(action.id);
  } catch (err) {
    logActivity({
      ticketId: action.ticketId,
      actionId: action.id,
      event: "Couldn't close the phone alert",
      actor: ACTORS.m91,
      detail: `${err instanceof Error ? err.message : String(err)}. Close it in the M91 app.`,
    });
  }
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

function getActionOrThrow(actionId: string): Action {
  const row = getDb().prepare("SELECT * FROM actions WHERE id = ?").get(actionId);
  if (!row) throw new ApprovalError(`Action ${actionId} not found.`);
  return toAction(row as Record<string, unknown>);
}

/** Every action waiting for a human, oldest first (longest wait on top). */
export function listPendingApprovals(): Action[] {
  return (
    getDb().prepare("SELECT * FROM actions WHERE status = 'pending_approval' ORDER BY created_at ASC").all() as Record<
      string,
      unknown
    >[]
  ).map(toAction);
}

export function countPendingApprovals(): number {
  return (getDb().prepare("SELECT COUNT(*) AS n FROM actions WHERE status = 'pending_approval'").get() as { n: number })
    .n;
}
