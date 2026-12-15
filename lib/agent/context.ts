// Everything the agent knows about a ticket when it makes a decision.

import { getDb, toCustomer, toOrder, toTicket } from "../db";
import type { Action, Customer, Order, Ticket } from "../types";

export interface TicketContext {
  ticket: Ticket;
  customer: Customer;
  order: Order | null;
  storeName: string;
}

/** What happened to the actions, used to write the final reply. */
export interface ActionOutcome {
  done: Action[]; // executed successfully
  declined: Action[]; // rejected by a manager or refused by the store
  originalReply: string;
}

export function storeName(): string {
  return process.env.STORE_NAME || "Kapas & Co.";
}

export function loadTicketContext(ticketId: string): TicketContext {
  const db = getDb();
  const ticketRow = db.prepare("SELECT * FROM tickets WHERE id = ?").get(ticketId);
  if (!ticketRow) throw new Error(`Ticket ${ticketId} not found`);
  const ticket = toTicket(ticketRow as Record<string, unknown>);
  const customer = toCustomer(
    db.prepare("SELECT * FROM customers WHERE id = ?").get(ticket.customerId) as Record<string, unknown>,
  );
  const orderRow = ticket.orderId ? db.prepare("SELECT * FROM orders WHERE id = ?").get(ticket.orderId) : null;
  return {
    ticket,
    customer,
    order: orderRow ? toOrder(orderRow as Record<string, unknown>) : null,
    storeName: storeName(),
  };
}

export const firstName = (c: Customer) => c.name.split(" ")[0];
