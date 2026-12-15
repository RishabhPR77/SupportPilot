"use server";

// Server actions called by the UI. They stay thin: the real logic lives in lib/.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { ACTORS, logActivity } from "@/lib/activity";
import { processTicket } from "@/lib/agent";
import { ApprovalError, resolveApproval, type ApprovalDecision } from "@/lib/approvals";
import { getDb, now } from "@/lib/db";
import { seedDatabase } from "@/lib/seed";
import type { OrderStatus } from "@/lib/types";

function refreshAll() {
  revalidatePath("/", "layout");
}

/**
 * Starts the agent without making the user wait for the LLM.
 * processTicket() claims the ticket synchronously (so the UI shows "AI working" at once),
 * and after() keeps the server alive until the rest finishes.
 */
function startAgent(ticketId: string) {
  const run = processTicket(ticketId);
  after(() => run);
}

export async function runAgent(ticketId: string) {
  startAgent(ticketId);
  refreshAll();
}

export async function runAgentOnAllNew() {
  const ids = getDb().prepare("SELECT id FROM tickets WHERE status = 'new' ORDER BY created_at").all() as {
    id: string;
  }[];
  for (const { id } of ids) startAgent(id);
  refreshAll();
}

export async function decideApproval(
  actionId: string,
  decision: ApprovalDecision,
  decidedBy: string,
  note?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await resolveApproval(actionId, decision, decidedBy, note);
    return { ok: true };
  } catch (err) {
    if (err instanceof ApprovalError) return { ok: false, error: err.message };
    throw err;
  } finally {
    refreshAll();
  }
}

const CATALOG = [
  ["Hand-Block Printed Kurta", "M", 1399],
  ["Terracotta Planter Set", null, 899],
  ["Linen Table Runner", null, 749],
  ["Chikankari Cotton Top", "S", 1599],
  ["Copper Water Bottle", null, 649],
  ["Indigo Quilted Throw", null, 2799],
] as const;

function nextTicketId(): string {
  const row = getDb().prepare("SELECT id FROM tickets ORDER BY CAST(SUBSTR(id, 3) AS INTEGER) DESC LIMIT 1").get() as
    | { id: string }
    | undefined;
  return `T-${row ? Number(row.id.slice(2)) + 1 : 1001}`;
}

/** Creates a fresh demo order so test tickets do not depend on the seeded orders' state. */
function createDemoOrder(customerId: string, status: OrderStatus): string {
  const db = getDb();
  const [item, size, amount] = CATALOG[Math.floor(Math.random() * CATALOG.length)];
  const count = (db.prepare("SELECT COUNT(*) AS n FROM orders").get() as { n: number }).n;
  const id = `SP-${3001 + count}`;
  const address = (db.prepare("SELECT address FROM orders WHERE customer_id = ? LIMIT 1").get(customerId) as
    | { address: string }
    | undefined)?.address ?? "221 MG Road, Bengaluru 560001";
  const day = 86_400_000;
  const placedDaysAgo = status === "placed" ? 0 : status === "shipped" ? 5 : 8;
  const etaOffset = status === "placed" ? 5 : status === "shipped" ? -1 : -3;
  db.prepare(
    `INSERT INTO orders (id, customer_id, item, size, amount, status, address, placed_at, eta)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    customerId,
    item,
    size,
    amount,
    status,
    address,
    new Date(Date.now() - placedDaysAgo * day).toISOString(),
    new Date(Date.now() + etaOffset * day).toISOString(),
  );
  return id;
}

export async function createTestTicket(formData: FormData) {
  const customerId = String(formData.get("customerId") || "");
  const orderChoice = String(formData.get("orderId") || "");
  const subject = String(formData.get("subject") || "").trim().slice(0, 120);
  const message = String(formData.get("message") || "").trim().slice(0, 4000);
  const channel = String(formData.get("channel") || "email");
  const autoRun = formData.get("autoRun") === "on";
  const newOrderStatus = String(formData.get("newOrderStatus") || "delivered") as OrderStatus;

  if (!customerId || !subject || !message) throw new Error("Customer, subject and message are required.");

  const orderId =
    orderChoice === "__new__" ? createDemoOrder(customerId, newOrderStatus) : orderChoice === "" ? null : orderChoice;

  const id = nextTicketId();
  const at = now();
  getDb()
    .prepare(
      `INSERT INTO tickets (id, customer_id, order_id, subject, message, channel, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'new', ?, ?)`,
    )
    .run(id, customerId, orderId, subject, message, channel, at, at);
  logActivity({ ticketId: id, event: "Ticket received", actor: ACTORS.customer, detail: `"${subject}" via ${channel} (test ticket)` });

  if (autoRun) startAgent(id);
  refreshAll();
  redirect(`/tickets/${id}`);
}

export async function resetDemo() {
  seedDatabase(getDb());
  refreshAll();
  redirect("/tickets");
}
