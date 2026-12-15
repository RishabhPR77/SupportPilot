// M91: rings the store managers' phones when an action needs approval, and reads
// their answer back. https://m91-api.msg91.com/llms.txt
//
// Everything goes through one send link (M91_SEND_LINK). The token is inside the URL,
// so the link is a secret: it lives in .env.local, is never logged, and never leaves
// the server. With no link set, every function here does nothing and the dashboard
// Approvals page keeps working on its own.

import { formatINR } from "./format";
import type { Action, Customer, Order, Ticket } from "./types";

/** Approve and Reject, in this order. Reject asks for a note, which the AI uses in its reply. */
export const APPROVE_LABEL = "Approve";
export const REJECT_LABEL = "Reject";

export type Severity = "MEDIUM" | "HIGH";

export interface ApprovalAlertContext {
  action: Action;
  ticket: Ticket;
  customer: Customer;
  order: Order | null;
}

export interface SendResult {
  delivered: number;
  deduplicated: boolean;
  unreachable: string | null; // why some people were not rung, in plain words
}

export interface AlertState {
  status: string;
  decision: { label: string; at?: string } | null;
  decidedBy: string | null;
  note: string | null;
}

/** Thrown for any M91 failure. The message never contains the send link. */
export class M91Error extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
    readonly code: string | null = null,
  ) {
    super(message);
  }
}

function sendLink(): string | null {
  const raw = process.env.M91_SEND_LINK?.trim();
  if (!raw) return null;
  // A link copied with ?title=… on it would raise an alert on a plain GET: always strip the query.
  return raw.split("?")[0].replace(/\/+$/, "");
}

export function isM91Configured(): boolean {
  return sendLink() !== null;
}

/** When each approval was last sent, so the poller never re-sends one that is still on its way. */
const sentAt = ((globalThis as unknown as { __m91SentAt?: Map<string, number> }).__m91SentAt ??= new Map());

export function lastSentAt(actionId: string): number {
  return sentAt.get(actionId) ?? 0;
}

/** One alert per approval. It names this exact action, so it is never reused. */
export const approvalCustomId = (actionId: string) => `approval-${actionId}`;

// ---------------------------------------------------------------------------
// What the alert says
// ---------------------------------------------------------------------------

/** Policy from CLAUDE.md: refunds of ₹2,000 or more and address changes are urgent. Never CRITICAL. */
export function approvalSeverity(action: Pick<Action, "type" | "params">): Severity {
  if (action.type === "change_address") return "HIGH";
  if (action.type === "issue_refund" && (action.params.amount ?? 0) >= 2000) return "HIGH";
  return "MEDIUM";
}

/** The title is read on a locked screen and aloud on the escalation call: key fact first. */
export function approvalTitle({ action, customer, order }: ApprovalAlertContext): string {
  const p = action.params;
  const who = customer.name;
  const orderRef = order ? ` (${order.id})` : "";
  switch (action.type) {
    case "issue_refund":
      return `Approve ${formatINR(p.amount ?? 0)} refund to ${who}${orderRef}?`;
    case "send_replacement":
      return `Approve replacement ${p.item ?? order?.item ?? "item"}${p.size ? ` in size ${p.size}` : ""} for ${who}?`;
    case "change_address":
      return `Approve delivery address change for ${who}${orderRef}?`;
    case "cancel_order":
      return `Approve cancelling ${who}'s order${orderRef}, ${formatINR(order?.amount ?? p.amount ?? 0)} refund?`;
    case "issue_discount":
      return `Approve ${formatINR(p.amount ?? 0)} discount code for ${who}?`;
    case "send_reply":
      return `Approve reply to ${who}?`;
  }
}

/** Everything the manager needs to decide without opening the dashboard. */
export function approvalDescription({ action, ticket, order }: ApprovalAlertContext): string {
  const p = action.params;
  const lines: string[] = [];
  if (action.type === "change_address") {
    lines.push(`Old: ${p.oldAddress ?? order?.address ?? "unknown"}`);
    lines.push(`New: ${p.newAddress ?? "missing"}`);
  }
  if (order) {
    lines.push(`Order ${order.id}: ${order.item}${order.size ? `, size ${order.size}` : ""}, ${formatINR(order.amount)}, ${order.status}`);
  }
  lines.push(`Ticket ${ticket.id}: "${ticket.subject}"`);
  lines.push(`AI says: ${action.rationale}`);
  if (action.approvalReason) lines.push(`Why it needs you: ${action.approvalReason}`);
  lines.push("Reject asks for a note; the AI uses it to write the customer a polite alternative.");
  return lines.join("\n").slice(0, 2000);
}

export function approvalPayload(ctx: ApprovalAlertContext) {
  return {
    title: approvalTitle(ctx).slice(0, 2000),
    description: approvalDescription(ctx),
    severity: approvalSeverity(ctx.action),
    customId: approvalCustomId(ctx.action.id),
    responseOptions: [
      { label: APPROVE_LABEL, effect: "SHARED" },
      { label: REJECT_LABEL, effect: "SHARED", required: ["note"] },
    ],
    // Only Approve or Reject can decide an approval, so no free-text answers.
    other: false,
  };
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

interface Envelope<T> {
  success: boolean;
  data?: T;
  error?: { code?: string; message?: string };
}

async function call<T>(path: string, init?: RequestInit): Promise<{ status: number; body: Envelope<T> }> {
  const link = sendLink();
  if (!link) throw new M91Error("M91 is not configured (M91_SEND_LINK is empty).");
  let res: Response;
  try {
    res = await fetch(`${link}${path}`, { ...init, signal: AbortSignal.timeout(15_000) });
  } catch (err) {
    // Network failures can echo the URL; report only the kind of failure.
    throw new M91Error(`Could not reach M91 (${err instanceof Error ? err.name : "network error"}).`);
  }
  const body = (await res.json().catch(() => ({ success: false }))) as Envelope<T>;
  return { status: res.status, body };
}

function failure(status: number, body: Envelope<unknown>): M91Error {
  const code = body.error?.code ?? null;
  return new M91Error(`M91 answered ${status}${code ? ` ${code}` : ""}: ${body.error?.message ?? "unknown error"}`, status, code);
}

const post = (path: string, payload: unknown) =>
  call<Record<string, unknown>>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

// ---------------------------------------------------------------------------
// The three calls the app makes
// ---------------------------------------------------------------------------

/** Rings every phone in the channel. A repeat for the same approval rings nobody. */
export async function sendApprovalAlert(ctx: ApprovalAlertContext): Promise<SendResult> {
  sentAt.set(ctx.action.id, Date.now());
  const { status, body } = await post("", approvalPayload(ctx));
  if (!body.success || !body.data) throw failure(status, body);
  const d = body.data as {
    delivered?: number;
    deduplicated?: boolean;
    unregistered?: string[];
    noDevice?: number;
    pending?: number;
    muted?: number;
    mutedForEveryone?: boolean;
  };

  const reasons: string[] = [];
  if (d.mutedForEveryone) reasons.push("the channel is muted for everyone");
  if (d.unregistered?.length) reasons.push(`${d.unregistered.length} invited without the M91 app`);
  if (d.pending) reasons.push(`${d.pending} haven't accepted the invite`);
  if (d.noDevice) reasons.push(`${d.noDevice} have no phone signed in`);
  if (d.muted) reasons.push(`${d.muted} muted alerts`);

  return { delivered: d.delivered ?? 0, deduplicated: Boolean(d.deduplicated), unreachable: reasons.join(", ") || null };
}

/** Reads the alert back. Returns null if M91 has no alert for this approval. */
export async function readApprovalAlert(actionId: string): Promise<AlertState | null> {
  const { status, body } = await call<{
    status: string;
    decision: { label: string; at?: string; by?: string } | null;
    responses?: { label: string; effect: string; note: string | null; name?: string; by?: string }[];
  }>(`/alerts/${encodeURIComponent(approvalCustomId(actionId))}`);
  if (status === 404) return null;
  if (!body.success || !body.data) throw failure(status, body);

  const { decision, responses = [] } = body.data;
  // The response that set the decision carries who answered and their note.
  const deciding = decision
    ? responses.find((r) => r.effect === "SHARED" && r.label === decision.label) ?? null
    : null;
  return {
    status: body.data.status,
    decision: decision ? { label: decision.label, at: decision.at } : null,
    decidedBy: deciding?.name ?? null,
    note: deciding?.note ?? null,
  };
}

/** Stops every phone. Nothing to close (404) or already closed (403) both count as done. */
export async function closeApprovalAlert(actionId: string): Promise<void> {
  const { status, body } = await post("/close", { customId: approvalCustomId(actionId) });
  if (body.success || status === 404 || status === 403) return;
  throw failure(status, body);
}
