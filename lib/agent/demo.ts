// Demo mode: simple built-in rules that stand in for the LLM when no API key is set.
// They cover the common ticket types well enough to show the whole approval flow.

import { formatINR } from "../format";
import type { ActionOutcome, TicketContext } from "./context";
import { firstName } from "./context";
import { DISCOUNT_PLACEHOLDER, type RawPlan } from "./prompt";

type RawAction = RawPlan["actions"][number];

const act = (type: string, rationale: string, extra: Partial<RawAction> = {}): RawAction => ({
  type,
  rationale,
  amount: null,
  new_address: null,
  size: null,
  ...extra,
});

const has = (text: string, ...words: string[]) => words.some((w) => text.includes(w));

/** Shouting, threats to post publicly, repeated problems: be extra careful and generous. */
function isAngry(raw: string): boolean {
  const capsWords = raw.match(/\b[A-Z]{4,}\b/g)?.length ?? 0;
  const t = raw.toLowerCase();
  return capsWords >= 2 || has(t, "unacceptable", "third time", "worst", "post about", "ridiculous", "!!");
}

const SIZES = ["XS", "S", "M", "L", "XL", "XXL"];

function requestedSize(raw: string, current: string | null): string | null {
  const m = raw.match(/\b(?:for|to|in)\s+(?:an?\s+|size\s+)?(XXL|XL|XS|S|M|L)\b/);
  if (m) return m[1];
  const i = current ? SIZES.indexOf(current) : -1;
  if (i === -1) return null;
  return /too (tight|small)/i.test(raw) ? (SIZES[i + 1] ?? null) : /too (loose|big|large)/i.test(raw) ? (SIZES[i - 1] ?? null) : null;
}

/** Finds an Indian address in the message: text after a colon or "to", ending at a 6-digit PIN code. */
function extractAddress(raw: string): string | null {
  const m = raw.match(/(?::|\bto\b)\s*([^:]{10,200}?\b\d{6})\b/);
  return m ? m[1].trim() : null;
}

export function demoPlan(ctx: TicketContext): RawPlan {
  const { ticket, customer, order, storeName } = ctx;
  const raw = `${ticket.subject}\n${ticket.message}`;
  const t = raw.toLowerCase();
  const name = firstName(customer);
  const sign = `\n\nWarm regards,\n${storeName} Support`;
  const angry = isAngry(raw);
  const orderRef = order ? ` ${order.id}` : "";

  // 1. Cancellation
  if (order && has(t, "cancel")) {
    if (order.status !== "placed") {
      return {
        intent: "Cancel order",
        reasoning: `${name} wants to cancel ${order.id}, but it has already ${order.status === "delivered" ? "been delivered" : "shipped"}, so cancelling is not possible. I'll explain and point to our free 15-day return instead.`,
        reply: `Hi ${name},\n\nThanks for reaching out. Order${orderRef} has already ${order.status === "delivered" ? "been delivered" : "left our warehouse"}, so we can't cancel it any more. The good news: returns are free within 15 days of delivery. Just reply to this email once it arrives and we'll arrange a pickup and a full refund.${sign}`,
        actions: [],
      };
    }
    return {
      intent: "Cancel order",
      reasoning: `${name} asked to cancel ${order.id} (${order.item}, ${formatINR(order.amount)}). It hasn't shipped yet, so we can cancel and refund it in full.`,
      reply: `Hi ${name},\n\nNo problem at all. We've cancelled order${orderRef} (${order.item}) and the full ${formatINR(order.amount)} will be refunded to your original payment method within 5 to 7 business days.${sign}`,
      actions: [act("cancel_order", "Order has not shipped yet and the customer asked to cancel.")],
    };
  }

  // 2. Address change
  if (order && has(t, "address", "moved", "deliver to", "deliver my")) {
    const newAddress = extractAddress(ticket.message);
    if (!newAddress) {
      return {
        intent: "Change address",
        reasoning: `${name} wants to change the delivery address but I couldn't find a complete new address (with PIN code) in the message. I'll ask for it.`,
        reply: `Hi ${name},\n\nHappy to help with that. Could you reply with the full new address, including the PIN code, for order${orderRef}? Once we have it we'll update the delivery right away.${sign}`,
        actions: [],
      };
    }
    return {
      intent: "Change address",
      reasoning: `${name} asked to send ${order.id} to a new address. The order is "${order.status}". Address changes are a common fraud pattern, so a manager will verify it before it's applied.`,
      reply: `Hi ${name},\n\nThanks for letting us know about your move! We've updated the delivery address for order${orderRef} to:\n${newAddress}\n\nYour ${order.item} is still on track and you'll get a fresh tracking link once it ships.${sign}`,
      actions: [act("change_address", "Customer asked to deliver to a new address.", { new_address: newAddress })],
    };
  }

  // 3. Wrong size / exchange
  if (order && has(t, "size", "exchange", "too tight", "too small", "too big", "too loose", "doesn't fit", "does not fit")) {
    const size = requestedSize(raw, order.size);
    return {
      intent: "Wrong size",
      reasoning: `${name} needs ${order.item} in ${size ? `size ${size}` : "a different size"} instead of ${order.size ?? "the size they got"}. It's within the 15-day exchange window, unworn with tags, so a free exchange fits our policy.`,
      reply: `Hi ${name},\n\nHappy to sort that out! We're sending you a fresh ${order.item} in size ${size ?? "your preferred size"} today, free of charge. Our courier will pick up the ${order.size ?? "original"} when they drop off the new one, so there's nothing for you to arrange.${sign}`,
      actions: [act("send_replacement", "Free size exchange within the return window.", { size })],
    };
  }

  // 4. Damaged item
  if (order && has(t, "damaged", "broken", "cracked", "defective", "torn", "shattered")) {
    return {
      intent: "Damaged item",
      reasoning: `${order.item} from ${order.id} arrived damaged, likely in transit since the box was crushed. Policy says we replace damaged items without asking for a return. The customer needs it soon, so I'll ship a replacement right away.`,
      reply: `Hi ${name},\n\nI'm so sorry your ${order.item} arrived damaged. We're sending a brand-new one as a replacement, dispatched within 24 hours${has(t, "gift", "weekend", "urgent", "quickly") ? " and marked as priority so it reaches you in time" : ""}. No need to send the broken pieces back; please just dispose of them safely.${sign}`,
      actions: [act("send_replacement", "Item arrived damaged; policy is to replace without a return.")],
    };
  }

  // 5. Refund request
  if (order && has(t, "refund", "money back")) {
    return {
      intent: "Refund request",
      reasoning: `${name} wants a full refund for ${order.item} (${formatINR(order.amount)}) because the quality didn't match the listing. It's within 15 days of delivery, so a refund fits our policy.`,
      reply: `Hi ${name},\n\nThank you for the honest feedback, and I'm sorry the ${order.item} didn't live up to your expectations. We've processed a full refund of ${formatINR(order.amount)} to your original payment method; it should show up within 5 to 7 business days. I've also passed your comments on to our product team.${sign}`,
      actions: [act("issue_refund", "Quality complaint within the return window.", { amount: order.amount })],
    };
  }

  // 6. Late delivery (angry customers get more)
  if (order && has(t, "late", "where is", "not arrived", "hasn't arrived", "not here", "tracking", "delay")) {
    if (angry) {
      const fee = raw.match(/₹\s?(\d{2,4})/);
      const shippingFee = fee && has(t, "express", "shipping") ? Number(fee[1]) : null;
      const actions = [act("issue_discount", "Goodwill gesture for a repeat bad experience.", { amount: 200 })];
      if (shippingFee) actions.unshift(act("issue_refund", "Express shipping was paid for but not delivered.", { amount: shippingFee }));
      return {
        intent: "Angry: late delivery",
        reasoning: `${name} is very upset about the delay on ${order.id}${has(t, "third time", "again") ? " and says it keeps happening" : ""}. They've been a customer since ${customer.since.slice(0, 4)}, so keeping them matters. I'll apologise sincerely${shippingFee ? `, refund the ${formatINR(shippingFee)} express fee they paid for` : ""} and add a ₹200 goodwill code.`,
        reply: `Hi ${name},\n\nYou're right, and I'm truly sorry. This is not the experience you deserve, and you shouldn't have had to chase us. I've personally checked order${orderRef}: your ${order.item} is with the courier and I've flagged it for priority delivery.${shippingFee ? ` We've refunded the ${formatINR(shippingFee)} express shipping fee,` : ""} and here is a ₹200 code for your next order: ${DISCOUNT_PLACEHOLDER}\n\nIf anything else goes wrong, reply here and it comes straight to me.${sign}`,
        actions,
      };
    }
    return {
      intent: "Late delivery",
      reasoning: `${order.id} is past its expected delivery date and tracking has stalled. It's a courier delay, not lost yet. I'll apologise, explain, and add a small ₹150 goodwill code.`,
      reply: `Hi ${name},\n\nSorry for the wait on order${orderRef}. Your ${order.item} is delayed at the courier's hub; we've raised a priority request and expect it to reach you within 2 days. As a thank-you for your patience, here's ₹150 off your next order: ${DISCOUNT_PLACEHOLDER}${sign}`,
      actions: [act("issue_discount", "Small goodwill gesture for a courier delay.", { amount: 150 })],
    };
  }

  // 7. General question: answer from the store policy, no actions.
  const answers: string[] = [];
  if (has(t, "ship to", "international", "abroad", "sri lanka", "outside india"))
    answers.push("Right now we only ship within India, but international shipping is on our roadmap for next year.");
  if (has(t, "pre-washed", "prewashed", "shrink"))
    answers.push("Our cotton kurtas are pre-washed, so you can expect less than 2% shrinkage.");
  if (has(t, "return", "exchange policy"))
    answers.push("Returns and exchanges are free within 15 days of delivery for unused items with tags.");
  if (answers.length === 0)
    answers.push("A member of our team will follow up with a detailed answer within one business day.");

  return {
    intent: angry ? "Upset customer" : "General question",
    reasoning: `${name} has a general question${order ? ` about ${order.id}` : ""} that we can answer from store policy. No store actions are needed.`,
    reply: `Hi ${name},\n\nThanks for getting in touch! ${answers.join(" ")}\n\nLet us know if there's anything else we can help with.${sign}`,
    actions: [],
  };
}

const REQUEST_NOUNS: Record<string, string> = {
  issue_refund: "refund",
  send_replacement: "replacement",
  change_address: "address change",
  cancel_order: "cancellation",
  issue_discount: "discount",
};

/** Alternatives offered when a risky action is rejected or refused. */
const ALTERNATIVES: Record<string, string> = {
  issue_refund:
    "we aren't able to process that refund right now. Instead, we can arrange a free return pickup, and once it reaches us a teammate will review it and get back to you within 2 business days",
  send_replacement:
    "we aren't able to send a replacement straight away. Could you reply with a couple of photos? As soon as we have them we'll sort out the best option for you, whether that's a replacement or a refund",
  change_address:
    "for your security we can't change a delivery address over email. Please call us from your registered phone number between 9am and 8pm and we'll update it in a minute",
  cancel_order:
    "we can't cancel the order at this stage. Once it arrives you can return it for free within 15 days for a full refund; just reply here and we'll arrange the pickup",
  issue_discount: "we aren't able to issue that discount code",
};

export function demoAlternativeReply(ctx: TicketContext, outcome: ActionOutcome): string {
  const name = firstName(ctx.customer);
  const lines: string[] = [];
  for (const a of outcome.declined) {
    const alt = ALTERNATIVES[a.type] ?? "we couldn't complete that step";
    lines.push(`About your ${REQUEST_NOUNS[a.type]}: ${alt}.`);
  }
  const done = outcome.done.filter((a) => a.type !== "send_reply" && a.result).map((a) => `- ${a.result}`);
  const doneText = done.length ? `\n\nHere's what we've done for you:\n${done.join("\n")}` : "";

  return `Hi ${name},\n\nThank you for your patience while we looked into this. ${lines.join(" ")}${doneText}\n\nWe're sorry we couldn't do more right away, and we really appreciate you shopping with us.\n\nWarm regards,\n${ctx.storeName} Support`;
}
