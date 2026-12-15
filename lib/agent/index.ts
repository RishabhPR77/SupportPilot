// The agent workflow for a ticket:
//
//   new ──► AI working ──► plan (LLM or demo rules)
//                            │
//                            ├─ safe actions ──────► run now
//                            └─ risky actions ─────► requestApproval()  ──► Waiting for approval
//                                                                              │ resolveApproval()
//   resolved ◄── send final reply ◄── continueTicket() ◄──────────────────────┘
//
// If every action went through, the drafted reply is sent. If something was rejected
// (or the store refused it), the agent writes a new, polite reply with an alternative.

import { ACTORS, logActivity } from "../activity";
import { checkApprovalPolicy, requestApproval } from "../approvals";
import { getDb, now, toAction } from "../db";
import { executeAction } from "../execute";
import { ACTION_LABELS, describeAction } from "../format";
import type { Action, AgentPlan, ProposedAction } from "../types";
import { getAiConfig } from "./config";
import { loadTicketContext, type ActionOutcome, type TicketContext } from "./context";
import { demoAlternativeReply, demoPlan } from "./demo";
import { callLlm } from "./llm";
import {
  alternativeReplySystemPrompt,
  alternativeReplyUserPrompt,
  DISCOUNT_PLACEHOLDER,
  extractJson,
  PLAN_JSON_SCHEMA,
  planSystemPrompt,
  ticketUserPrompt,
} from "./prompt";
import { sanitizePlan } from "./sanitize";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Step 1: read the ticket and make a plan
// ---------------------------------------------------------------------------

/** Runs the agent on a New ticket. Safe to call twice: only the first call does work. */
export async function processTicket(ticketId: string): Promise<void> {
  const db = getDb();
  const claimed = db
    .prepare("UPDATE tickets SET status = 'ai_working', updated_at = ? WHERE id = ? AND status = 'new'")
    .run(now(), ticketId);
  if (claimed.changes === 0) return;

  logActivity({ ticketId, event: "AI started working", actor: ACTORS.agent, detail: getAiConfig().label });

  try {
    const ctx = loadTicketContext(ticketId);
    const { plan, source } = await makePlan(ctx);

    db.prepare(
      "UPDATE tickets SET intent = ?, reasoning = ?, proposed_reply = ?, ai_source = ?, updated_at = ? WHERE id = ?",
    ).run(plan.intent, plan.reasoning, plan.reply, source, now(), ticketId);

    logActivity({
      ticketId,
      event: `Plan ready: ${plan.intent}`,
      actor: ACTORS.agent,
      detail: plan.actions.length
        ? `Proposed: ${plan.actions.map((a) => ACTION_LABELS[a.type]).join(", ")}`
        : "No store actions needed, reply only",
    });

    for (const proposed of plan.actions) submitAction(ticketId, proposed);
    await continueTicket(ticketId, { fromProcessing: true });
  } catch (err) {
    // If nothing ran yet, put the ticket back so someone can retry. Either way, leave a trace in the log.
    if (getActions(ticketId).length === 0) {
      db.prepare("UPDATE tickets SET status = 'new', updated_at = ? WHERE id = ?").run(now(), ticketId);
    }
    logActivity({ ticketId, event: "AI failed", actor: ACTORS.agent, detail: errorMessage(err) });
  }
}

/** Uses the configured LLM; falls back to the demo rules if it is missing or fails. */
async function makePlan(ctx: TicketContext): Promise<{ plan: AgentPlan; source: string }> {
  const config = getAiConfig();

  if (config.provider !== "demo") {
    try {
      const text = await callLlm(config, {
        system: planSystemPrompt(ctx.storeName),
        user: ticketUserPrompt(ctx),
        jsonSchema: PLAN_JSON_SCHEMA as unknown as Record<string, unknown>,
      });
      return { plan: sanitizePlan(extractJson(text), ctx), source: config.label };
    } catch (err) {
      logActivity({
        ticketId: ctx.ticket.id,
        event: "LLM call failed, using demo rules",
        actor: ACTORS.agent,
        detail: errorMessage(err),
      });
    }
  }

  await sleep(1200); // let the "AI working" state be visible in demos
  return { plan: sanitizePlan(demoPlan(ctx), ctx), source: "Demo mode (built-in rules)" };
}

/** Saves a proposed action, then either runs it (safe) or asks for approval (risky). */
function submitAction(ticketId: string, proposed: ProposedAction): void {
  const db = getDb();
  const id = `A-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  db.prepare(
    "INSERT INTO actions (id, ticket_id, type, params, rationale, status, created_at) VALUES (?, ?, ?, ?, ?, 'proposed', ?)",
  ).run(id, ticketId, proposed.type, JSON.stringify(proposed.params), proposed.rationale, now());
  const action = getAction(id);

  if (checkApprovalPolicy(action.type, action.params).required) {
    requestApproval(action);
  } else {
    logActivity({
      ticketId,
      actionId: id,
      event: `Auto-approved: ${ACTION_LABELS[action.type]}`,
      actor: ACTORS.policy,
      detail: `${describeAction(action)}. Within safe limits.`,
    });
    executeAction(action);
  }
}

// ---------------------------------------------------------------------------
// Step 2: continue once nothing is waiting, then reply
// ---------------------------------------------------------------------------

/**
 * Called after planning and after every approval decision.
 * Waits while approvals are pending; otherwise writes and sends the final reply.
 */
export async function continueTicket(ticketId: string, opts: { fromProcessing?: boolean } = {}): Promise<void> {
  const db = getDb();
  const actions = getActions(ticketId);

  if (actions.some((a) => a.status === "pending_approval")) {
    db.prepare("UPDATE tickets SET status = 'waiting_approval', updated_at = ? WHERE id = ?").run(now(), ticketId);
    return;
  }

  // Claim the ticket so two approvals finishing at once cannot both send a reply.
  if (!opts.fromProcessing) {
    const claimed = db
      .prepare("UPDATE tickets SET status = 'ai_working', updated_at = ? WHERE id = ? AND status = 'waiting_approval'")
      .run(now(), ticketId);
    if (claimed.changes === 0) return;
    logActivity({ ticketId, event: "AI resumed after approval", actor: ACTORS.agent });
  }

  const ctx = loadTicketContext(ticketId);
  const outcome: ActionOutcome = {
    done: actions.filter((a) => a.status === "executed"),
    declined: actions.filter((a) => a.status === "rejected" || a.status === "failed"),
    originalReply: ctx.ticket.proposedReply ?? "",
  };

  let reply = outcome.declined.length ? await writeAlternativeReply(ctx, outcome) : outcome.originalReply;
  reply = fillDiscountCode(reply, outcome.done);

  sendReply(ticketId, reply, outcome.declined.length > 0);
}

async function writeAlternativeReply(ctx: TicketContext, outcome: ActionOutcome): Promise<string> {
  const config = getAiConfig();
  if (config.provider !== "demo") {
    try {
      return (
        await callLlm(config, {
          system: alternativeReplySystemPrompt(ctx.storeName),
          user: alternativeReplyUserPrompt(ctx, outcome),
        })
      ).trim();
    } catch (err) {
      logActivity({
        ticketId: ctx.ticket.id,
        event: "LLM call failed, using demo rules",
        actor: ACTORS.agent,
        detail: errorMessage(err),
      });
    }
  }
  await sleep(600);
  return demoAlternativeReply(ctx, outcome);
}

/** Swaps the placeholder for the real code the store generated (or removes it). */
function fillDiscountCode(reply: string, done: Action[]): string {
  if (!reply.includes(DISCOUNT_PLACEHOLDER)) return reply;
  const discount = done.find((a) => a.type === "issue_discount");
  const code = discount?.result?.match(/[A-Z]+-[A-Z0-9]{6}/)?.[0];
  return code ? reply.replaceAll(DISCOUNT_PLACEHOLDER, code) : reply.replaceAll(DISCOUNT_PLACEHOLDER, "").trim();
}

/** The reply is itself a (safe) action, so it shows up in the action list and the log. */
function sendReply(ticketId: string, message: string, rewritten: boolean): void {
  const db = getDb();
  const id = `A-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  db.prepare(
    "INSERT INTO actions (id, ticket_id, type, params, rationale, status, created_at) VALUES (?, ?, 'send_reply', ?, ?, 'proposed', ?)",
  ).run(
    id,
    ticketId,
    JSON.stringify({ message }),
    rewritten
      ? "Rewritten after a rejection, offering an alternative."
      : "Every proposed action went through, so the drafted reply is sent.",
    now(),
  );
  executeAction(getAction(id));

  db.prepare("UPDATE tickets SET status = 'resolved', updated_at = ? WHERE id = ?").run(now(), ticketId);
  logActivity({ ticketId, event: "Ticket resolved", actor: ACTORS.agent });
}

// ---------------------------------------------------------------------------

function getAction(id: string): Action {
  return toAction(getDb().prepare("SELECT * FROM actions WHERE id = ?").get(id) as Record<string, unknown>);
}

function getActions(ticketId: string): Action[] {
  return (
    getDb().prepare("SELECT * FROM actions WHERE ticket_id = ? ORDER BY created_at").all(ticketId) as Record<
      string,
      unknown
    >[]
  ).map(toAction);
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
