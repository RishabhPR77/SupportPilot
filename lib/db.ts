// SQLite connection, schema and row mappers.
// Uses better-sqlite3 (synchronous, fast, zero config). The database file lives in data/.

import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import type { Action, ActivityEntry, Customer, Order, Ticket } from "./types";
import { seedDatabase } from "./seed";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  since TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  item TEXT NOT NULL,
  size TEXT,
  amount INTEGER NOT NULL,
  status TEXT NOT NULL,
  address TEXT NOT NULL,
  placed_at TEXT NOT NULL,
  eta TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  order_id TEXT REFERENCES orders(id),
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'email',
  status TEXT NOT NULL DEFAULT 'new',
  intent TEXT,
  reasoning TEXT,
  proposed_reply TEXT,
  sent_reply TEXT,
  ai_source TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS actions (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES tickets(id),
  type TEXT NOT NULL,
  params TEXT NOT NULL DEFAULT '{}',
  rationale TEXT NOT NULL DEFAULT '',
  needs_approval INTEGER NOT NULL DEFAULT 0,
  approval_reason TEXT,
  status TEXT NOT NULL,
  result TEXT,
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by TEXT
);

CREATE TABLE IF NOT EXISTS discount_codes (
  code TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  amount INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id TEXT,
  action_id TEXT,
  event TEXT NOT NULL,
  actor TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_actions_ticket ON actions(ticket_id);
CREATE INDEX IF NOT EXISTS idx_actions_status ON actions(status);
CREATE INDEX IF NOT EXISTS idx_activity_created ON activity(created_at);
`;

export function databasePath(): string {
  if (process.env.DATABASE_PATH) {
    return path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.DATABASE_PATH);
  }
  // Hosts like Embarko provide DATA_DIR: a folder that survives redeploys.
  if (process.env.DATA_DIR) return path.join(process.env.DATA_DIR, "supportpilot.db");
  // turbopackIgnore: the database is runtime data, not something to bundle or trace.
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), "data/supportpilot.db");
}

/** Opens the database, creates tables, and seeds demo data on first run. */
function openDatabase(): Database.Database {
  const file = databasePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);

  const { n } = db.prepare("SELECT COUNT(*) AS n FROM customers").get() as { n: number };
  if (n === 0) seedDatabase(db);
  return db;
}

// Reuse one connection across hot reloads in development.
const globalForDb = globalThis as unknown as { __supportpilotDb?: Database.Database };

export function getDb(): Database.Database {
  if (!globalForDb.__supportpilotDb) globalForDb.__supportpilotDb = openDatabase();
  return globalForDb.__supportpilotDb;
}

export const now = () => new Date().toISOString();

// ---------- Row mappers (snake_case rows -> typed objects) ----------

type Row = Record<string, unknown>;

export const toCustomer = (r: Row): Customer => ({
  id: r.id as string,
  name: r.name as string,
  email: r.email as string,
  phone: r.phone as string,
  since: r.since as string,
});

export const toOrder = (r: Row): Order => ({
  id: r.id as string,
  customerId: r.customer_id as string,
  item: r.item as string,
  size: (r.size as string) ?? null,
  amount: r.amount as number,
  status: r.status as Order["status"],
  address: r.address as string,
  placedAt: r.placed_at as string,
  eta: r.eta as string,
});

export const toTicket = (r: Row): Ticket => ({
  id: r.id as string,
  customerId: r.customer_id as string,
  orderId: (r.order_id as string) ?? null,
  subject: r.subject as string,
  message: r.message as string,
  channel: r.channel as string,
  status: r.status as Ticket["status"],
  intent: (r.intent as string) ?? null,
  reasoning: (r.reasoning as string) ?? null,
  proposedReply: (r.proposed_reply as string) ?? null,
  sentReply: (r.sent_reply as string) ?? null,
  aiSource: (r.ai_source as string) ?? null,
  createdAt: r.created_at as string,
  updatedAt: r.updated_at as string,
});

export const toAction = (r: Row): Action => ({
  id: r.id as string,
  ticketId: r.ticket_id as string,
  type: r.type as Action["type"],
  params: JSON.parse((r.params as string) || "{}"),
  rationale: r.rationale as string,
  needsApproval: Boolean(r.needs_approval),
  approvalReason: (r.approval_reason as string) ?? null,
  status: r.status as Action["status"],
  result: (r.result as string) ?? null,
  createdAt: r.created_at as string,
  decidedAt: (r.decided_at as string) ?? null,
  decidedBy: (r.decided_by as string) ?? null,
});

export const toActivity = (r: Row): ActivityEntry => ({
  id: r.id as number,
  ticketId: (r.ticket_id as string) ?? null,
  actionId: (r.action_id as string) ?? null,
  event: r.event as string,
  actor: r.actor as string,
  detail: r.detail as string,
  createdAt: r.created_at as string,
});
