// Read-only queries used by the pages.

import { getDb, toAction, toActivity, toCustomer, toOrder, toTicket } from "./db";
import type { Action, ActivityEntry, Customer, Order, Ticket, TicketStatus } from "./types";

type Row = Record<string, unknown>;

export interface TicketListItem extends Ticket {
  customerName: string;
  orderItem: string | null;
  pendingApprovals: number;
}

export function listTickets(status?: TicketStatus): TicketListItem[] {
  const rows = getDb()
    .prepare(
      `SELECT t.*, c.name AS customer_name, o.item AS order_item,
         (SELECT COUNT(*) FROM actions a WHERE a.ticket_id = t.id AND a.status = 'pending_approval') AS pending
       FROM tickets t
       JOIN customers c ON c.id = t.customer_id
       LEFT JOIN orders o ON o.id = t.order_id
       ${status ? "WHERE t.status = ?" : ""}
       ORDER BY t.created_at DESC`,
    )
    .all(...(status ? [status] : [])) as Row[];
  return rows.map((r) => ({
    ...toTicket(r),
    customerName: r.customer_name as string,
    orderItem: (r.order_item as string) ?? null,
    pendingApprovals: r.pending as number,
  }));
}

export function ticketCounts(): Record<TicketStatus, number> {
  const counts: Record<TicketStatus, number> = { new: 0, ai_working: 0, waiting_approval: 0, resolved: 0 };
  const rows = getDb().prepare("SELECT status, COUNT(*) AS n FROM tickets GROUP BY status").all() as {
    status: TicketStatus;
    n: number;
  }[];
  for (const r of rows) counts[r.status] = r.n;
  return counts;
}

export interface TicketDetail {
  ticket: Ticket;
  customer: Customer;
  order: Order | null;
  actions: Action[];
  activity: ActivityEntry[];
}

export function getTicketDetail(id: string): TicketDetail | null {
  const db = getDb();
  const t = db.prepare("SELECT * FROM tickets WHERE id = ?").get(id) as Row | undefined;
  if (!t) return null;
  const ticket = toTicket(t);
  const order = ticket.orderId ? (db.prepare("SELECT * FROM orders WHERE id = ?").get(ticket.orderId) as Row) : null;
  return {
    ticket,
    customer: toCustomer(db.prepare("SELECT * FROM customers WHERE id = ?").get(ticket.customerId) as Row),
    order: order ? toOrder(order) : null,
    actions: (db.prepare("SELECT * FROM actions WHERE ticket_id = ? ORDER BY created_at").all(id) as Row[]).map(toAction),
    activity: (db.prepare("SELECT * FROM activity WHERE ticket_id = ? ORDER BY id").all(id) as Row[]).map(toActivity),
  };
}

export interface ApprovalItem {
  action: Action;
  ticket: Ticket;
  customer: Customer;
  order: Order | null;
}

function toApprovalItems(actions: Action[]): ApprovalItem[] {
  return actions.map((action) => {
    const detail = getTicketDetail(action.ticketId)!;
    return { action, ticket: detail.ticket, customer: detail.customer, order: detail.order };
  });
}

export function listApprovalItems(): ApprovalItem[] {
  const rows = getDb()
    .prepare("SELECT * FROM actions WHERE status = 'pending_approval' ORDER BY created_at ASC")
    .all() as Row[];
  return toApprovalItems(rows.map(toAction));
}

export function listRecentDecisions(limit = 8): ApprovalItem[] {
  const rows = getDb()
    .prepare("SELECT * FROM actions WHERE needs_approval = 1 AND decided_at IS NOT NULL ORDER BY decided_at DESC LIMIT ?")
    .all(limit) as Row[];
  return toApprovalItems(rows.map(toAction));
}

export interface ActivityListItem extends ActivityEntry {
  ticketSubject: string | null;
}

export function listActivity(opts: { actor?: string; limit?: number } = {}): ActivityListItem[] {
  const rows = getDb()
    .prepare(
      `SELECT a.*, t.subject AS ticket_subject FROM activity a
       LEFT JOIN tickets t ON t.id = a.ticket_id
       ${opts.actor ? "WHERE a.actor = ?" : ""}
       ORDER BY a.id DESC LIMIT ?`,
    )
    .all(...(opts.actor ? [opts.actor] : []), opts.limit ?? 300) as Row[];
  return rows.map((r) => ({ ...toActivity(r), ticketSubject: (r.ticket_subject as string) ?? null }));
}

export function listActors(): string[] {
  return (getDb().prepare("SELECT DISTINCT actor FROM activity ORDER BY actor").all() as { actor: string }[]).map(
    (r) => r.actor,
  );
}

export interface CustomerOption {
  id: string;
  name: string;
  orders: { id: string; item: string; status: string; amount: number }[];
}

/** For the "New test ticket" form. */
export function listCustomerOptions(): CustomerOption[] {
  const db = getDb();
  const customers = db.prepare("SELECT id, name FROM customers ORDER BY name").all() as { id: string; name: string }[];
  const orders = db.prepare("SELECT id, customer_id, item, status, amount FROM orders ORDER BY placed_at DESC").all() as {
    id: string;
    customer_id: string;
    item: string;
    status: string;
    amount: number;
  }[];
  return customers.map((c) => ({
    ...c,
    orders: orders
      .filter((o) => o.customer_id === c.id)
      .map(({ id, item, status, amount }) => ({ id, item, status, amount })),
  }));
}
