// Shared types for the whole app. Database rows are mapped to these shapes in lib/db.ts.

export type TicketStatus = "new" | "ai_working" | "waiting_approval" | "resolved";

export type OrderStatus = "placed" | "shipped" | "delivered" | "cancelled" | "refunded";

/** Everything the agent can do on the mock store. */
export type ActionType =
  | "send_reply"
  | "issue_discount"
  | "issue_refund"
  | "send_replacement"
  | "change_address"
  | "cancel_order";

export type ActionStatus =
  | "proposed" // just created by the agent, not yet checked against the approval policy
  | "pending_approval" // waiting for a manager
  | "approved" // a manager approved it, about to run
  | "rejected" // a manager rejected it, it will never run
  | "executed" // ran successfully on the store
  | "failed"; // tried to run, but the store refused (e.g. order already shipped)

/** Parameters an action can carry. Only the fields relevant to its type are set. */
export interface ActionParams {
  amount?: number; // ₹, for refunds and discounts
  newAddress?: string; // for address changes
  oldAddress?: string; // captured when the action is proposed, so approvers see both
  size?: string; // for replacements in a different size
  item?: string; // for replacements
  message?: string; // for replies
  managerNote?: string; // optional note a manager left when deciding
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  since: string;
}

export interface Order {
  id: string;
  customerId: string;
  item: string;
  size: string | null;
  amount: number;
  status: OrderStatus;
  address: string;
  placedAt: string;
  eta: string;
}

export interface Ticket {
  id: string;
  customerId: string;
  orderId: string | null;
  subject: string;
  message: string;
  channel: string;
  status: TicketStatus;
  intent: string | null;
  reasoning: string | null;
  proposedReply: string | null;
  sentReply: string | null;
  aiSource: string | null; // which brain handled it: "demo", "anthropic:<model>", "openai:<model>"
  createdAt: string;
  updatedAt: string;
}

export interface Action {
  id: string;
  ticketId: string;
  type: ActionType;
  params: ActionParams;
  rationale: string; // why the agent wants to do this, in plain words
  needsApproval: boolean;
  approvalReason: string | null; // which policy rule required approval
  status: ActionStatus;
  result: string | null; // what happened on the store
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
}

export interface ActivityEntry {
  id: number;
  ticketId: string | null;
  actionId: string | null;
  event: string;
  actor: string; // "AI agent", "Policy", "Store", or a manager's name
  detail: string;
  createdAt: string;
}

/** What the agent (LLM or demo rules) decides for a ticket. */
export interface AgentPlan {
  intent: string;
  reasoning: string;
  reply: string;
  actions: ProposedAction[];
}

export interface ProposedAction {
  type: Exclude<ActionType, "send_reply">;
  params: ActionParams;
  rationale: string;
}
