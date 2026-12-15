// Turns whatever the model returned into a safe, well-formed plan.
// The model can be wrong or manipulated, so we never trust its output blindly:
// unknown actions are dropped, amounts are clamped, and order-bound actions need an order.

import type { AgentPlan, ProposedAction } from "../types";
import type { TicketContext } from "./context";
import { ACTION_TYPES, PlanSchema } from "./prompt";

const MAX_ACTIONS = 4;

export function sanitizePlan(raw: unknown, ctx: TicketContext): AgentPlan {
  const parsed = PlanSchema.parse(raw);
  const { order } = ctx;
  const seen = new Set<string>();
  const actions: ProposedAction[] = [];

  for (const a of parsed.actions) {
    const type = a.type as ProposedAction["type"];
    if (!ACTION_TYPES.includes(type) || seen.has(type)) continue;
    const rationale = a.rationale.trim() || "Proposed by the agent.";

    if (type === "issue_discount") {
      const amount = Math.round(a.amount ?? 0);
      if (amount > 0) actions.push({ type, params: { amount }, rationale });
    } else if (!order) {
      continue; // refunds, replacements, address changes and cancellations all need an order
    } else if (type === "issue_refund") {
      const amount = Math.min(Math.round(a.amount ?? order.amount), order.amount);
      if (amount > 0) actions.push({ type, params: { amount }, rationale });
    } else if (type === "send_replacement") {
      actions.push({ type, params: { item: order.item, size: a.size?.trim() || order.size || undefined }, rationale });
    } else if (type === "change_address") {
      const newAddress = a.new_address?.trim();
      if (newAddress) actions.push({ type, params: { newAddress, oldAddress: order.address }, rationale });
    } else if (type === "cancel_order") {
      actions.push({ type, params: { amount: order.amount }, rationale });
    }

    seen.add(type);
    if (actions.length >= MAX_ACTIONS) break;
  }

  return {
    intent: parsed.intent.trim().slice(0, 60),
    reasoning: parsed.reasoning.trim(),
    reply: parsed.reply.trim(),
    actions,
  };
}
