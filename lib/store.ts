// The mock online store. These functions are the only place that changes orders,
// so they double-check the store's own rules even after a manager approved an action.

import { getDb, now, toOrder } from "./db";
import { formatINR } from "./format";
import type { Action, Order } from "./types";

/** Thrown when the store refuses an action (e.g. cancelling an order that already shipped). */
export class StoreError extends Error {}

function getOrderOrThrow(orderId: string | null): Order {
  if (!orderId) throw new StoreError("This ticket has no order attached.");
  const row = getDb().prepare("SELECT * FROM orders WHERE id = ?").get(orderId);
  if (!row) throw new StoreError(`Order ${orderId} does not exist.`);
  return toOrder(row as Record<string, unknown>);
}

function updateOrder(orderId: string, fields: Partial<Pick<Order, "status" | "address">>) {
  const db = getDb();
  if (fields.status) db.prepare("UPDATE orders SET status = ? WHERE id = ?").run(fields.status, orderId);
  if (fields.address) db.prepare("UPDATE orders SET address = ? WHERE id = ?").run(fields.address, orderId);
}

function randomCode(prefix: string): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return `${prefix}-${s}`;
}

/** Total already refunded on an order, so we never refund more than was paid. */
function refundedSoFar(orderId: string): number {
  const rows = getDb()
    .prepare(
      `SELECT a.params FROM actions a JOIN tickets t ON t.id = a.ticket_id
       WHERE t.order_id = ? AND a.type = 'issue_refund' AND a.status = 'executed'`,
    )
    .all(orderId) as { params: string }[];
  return rows.reduce((sum, r) => sum + (JSON.parse(r.params).amount ?? 0), 0);
}

/**
 * Runs one action against the store and returns a short human-readable result.
 * Throws StoreError if the store's rules do not allow it.
 */
export function executeStoreAction(action: Action, ctx: { customerId: string; orderId: string | null }): string {
  const p = action.params;

  switch (action.type) {
    case "send_reply": {
      getDb()
        .prepare("UPDATE tickets SET sent_reply = ?, updated_at = ? WHERE id = ?")
        .run(p.message ?? "", now(), action.ticketId);
      return "Reply emailed to the customer.";
    }

    case "issue_discount": {
      const amount = Math.round(p.amount ?? 0);
      if (amount <= 0) throw new StoreError("Discount amount must be positive.");
      const code = randomCode("SORRY");
      getDb()
        .prepare("INSERT INTO discount_codes (code, customer_id, amount, created_at) VALUES (?, ?, ?, ?)")
        .run(code, ctx.customerId, amount, now());
      return `Created discount code ${code} worth ${formatINR(amount)}.`;
    }

    case "issue_refund": {
      const order = getOrderOrThrow(ctx.orderId);
      const amount = Math.round(p.amount ?? 0);
      if (amount <= 0) throw new StoreError("Refund amount must be positive.");
      if (order.status === "cancelled") throw new StoreError("Order was cancelled and already refunded.");
      const remaining = order.amount - refundedSoFar(order.id);
      if (amount > remaining) {
        throw new StoreError(`Refund of ${formatINR(amount)} is more than the ${formatINR(remaining)} left on the order.`);
      }
      if (amount === remaining) updateOrder(order.id, { status: "refunded" });
      return `Refunded ${formatINR(amount)} on order ${order.id} to the original payment method.`;
    }

    case "send_replacement": {
      const order = getOrderOrThrow(ctx.orderId);
      if (order.status === "cancelled" || order.status === "refunded") {
        throw new StoreError(`Order ${order.id} is ${order.status}; cannot send a replacement.`);
      }
      const shipment = `${order.id}-R`;
      const size = p.size ? `, size ${p.size}` : "";
      return `Replacement shipment ${shipment} created (${p.item ?? order.item}${size}), dispatching within 24 hours.`;
    }

    case "change_address": {
      const order = getOrderOrThrow(ctx.orderId);
      if (order.status !== "placed") {
        throw new StoreError(`Order ${order.id} is already ${order.status}; the address can no longer be changed.`);
      }
      if (!p.newAddress?.trim()) throw new StoreError("No new address given.");
      updateOrder(order.id, { address: p.newAddress.trim() });
      return `Delivery address for ${order.id} updated.`;
    }

    case "cancel_order": {
      const order = getOrderOrThrow(ctx.orderId);
      if (order.status !== "placed") {
        throw new StoreError(`Order ${order.id} is already ${order.status}; it can no longer be cancelled.`);
      }
      updateOrder(order.id, { status: "cancelled" });
      return `Order ${order.id} cancelled; ${formatINR(order.amount)} will be refunded in 5 to 7 days.`;
    }
  }
}
