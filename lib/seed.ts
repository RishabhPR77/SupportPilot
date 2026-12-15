// Demo data: customers, orders and 8 realistic support tickets.
// Timestamps are relative to "now" so waiting times look realistic after every reseed.

import type Database from "better-sqlite3";

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const daysFromNow = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

const customers = [
  ["C-101", "Ananya Sharma", "ananya.sharma@example.com", "+91 98200 11223", "2023-04-12"],
  ["C-102", "Rohan Mehta", "rohan.mehta@example.com", "+91 98110 22334", "2024-01-08"],
  ["C-103", "Priya Nair", "priya.nair@example.com", "+91 99450 33445", "2022-11-30"],
  ["C-104", "Vikram Singh", "vikram.singh@example.com", "+91 98730 44556", "2024-06-19"],
  ["C-105", "Karan Malhotra", "karan.malhotra@example.com", "+91 98990 55667", "2021-09-03"],
  ["C-106", "Meera Iyer", "meera.iyer@example.com", "+91 94440 66778", "2025-02-14"],
  ["C-107", "Arjun Reddy", "arjun.reddy@example.com", "+91 90000 77889", "2025-07-21"],
  ["C-108", "Sneha Kapoor", "sneha.kapoor@example.com", "+91 98670 88990", "2023-12-01"],
] as const;

// [id, customer, item, size, amount ₹, status, address, placed (days ago), eta (days from now)]
const orders = [
  ["SP-2041", "C-101", "Ceramic Dinner Set (12 pc)", null, 2499, "delivered", "14 Carter Road, Bandra West, Mumbai 400050", -9, -2],
  ["SP-2042", "C-102", "Linen Kurta, Indigo", "L", 1299, "shipped", "B-22 Greater Kailash I, New Delhi 110048", -8, -3],
  ["SP-2043", "C-103", "Cotton Wrap Dress", "M", 1899, "delivered", "7 Lavelle Road, Bengaluru 560001", -10, -3],
  ["SP-2044", "C-104", "Bamboo Bedsheet Set (King)", null, 1749, "delivered", "45 Sector 17, Chandigarh 160017", -14, -6],
  ["SP-2045", "C-105", "Handwoven Jute Rug (5x7 ft)", null, 3200, "shipped", "9 Park Street, Kolkata 700016", -7, -2],
  ["SP-2046", "C-106", "Brass Table Lamp", null, 2150, "placed", "12 TTK Road, Alwarpet, Chennai 600018", -1, 4],
  ["SP-2047", "C-107", "Organic Cotton Towels (Set of 4)", null, 899, "placed", "3-6-112 Himayatnagar, Hyderabad 500029", 0, 5],
  ["SP-2048", "C-108", "Block-Print Cushion Covers (Set of 2)", null, 649, "delivered", "21 FC Road, Pune 411004", -20, -15],
] as const;

// [id, customer, order, subject, message, channel, minutes ago]
const tickets = [
  [
    "T-1001", "C-101", "SP-2041", "Dinner set arrived broken",
    "Hi, my dinner set was delivered yesterday but two of the plates and one bowl are cracked. The box looked crushed on one corner. I've attached photos. This was meant to be a housewarming gift for this weekend, can you help quickly?",
    "email", 42,
  ],
  [
    "T-1002", "C-102", "SP-2042", "Where is my kurta?",
    "My order SP-2042 was supposed to arrive 3 days ago and the tracking hasn't updated since it left the warehouse. I needed it for a function on Saturday. Can you tell me what's going on?",
    "email", 35,
  ],
  [
    "T-1003", "C-103", "SP-2043", "Wrong size, need an exchange",
    "Hello! I love the wrap dress but the M is too tight around the shoulders. Could I exchange it for an L please? I haven't worn it and the tags are still on.",
    "chat", 28,
  ],
  [
    "T-1004", "C-104", "SP-2044", "Refund request",
    "I bought the bamboo bedsheet set two weeks ago. The material feels much thinner than the product photos suggested and it pills after one wash. I'd like a full refund please.",
    "email", 22,
  ],
  [
    "T-1005", "C-105", "SP-2045", "THIRD late order. Unacceptable.",
    "This is the THIRD time an order from you has been late. I paid ₹149 extra for express shipping and the rug is STILL not here. Nobody replies to my emails. Honestly I'm about to post about this everywhere. Sort it out.",
    "email", 15,
  ],
  [
    "T-1006", "C-106", "SP-2046", "Please change my delivery address",
    "Hi, I just moved. Can you please deliver my lamp order to my new address instead: Flat 5B, Sea Breeze Apartments, 18 Besant Nagar 2nd Avenue, Chennai 600090. Thanks!",
    "chat", 9,
  ],
  [
    "T-1007", "C-107", "SP-2047", "Cancel my order",
    "I placed an order for towels this morning by mistake, I meant to order the bath mats. Please cancel order SP-2047.",
    "email", 5,
  ],
  [
    "T-1008", "C-108", null, "Question about shipping and fabrics",
    "Hi there! Do you ship to Sri Lanka? Also, are your cotton kurtas pre-washed, or should I expect them to shrink a bit?",
    "chat", 2,
  ],
] as const;

/** Wipes every table and inserts fresh demo data. */
export function seedDatabase(db: Database.Database): void {
  const run = db.transaction(() => {
    for (const table of ["activity", "discount_codes", "actions", "tickets", "orders", "customers"]) {
      db.prepare(`DELETE FROM ${table}`).run();
    }

    const insertCustomer = db.prepare(
      "INSERT INTO customers (id, name, email, phone, since) VALUES (?, ?, ?, ?, ?)",
    );
    for (const c of customers) insertCustomer.run(...c);

    const insertOrder = db.prepare(
      `INSERT INTO orders (id, customer_id, item, size, amount, status, address, placed_at, eta)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const [id, cust, item, size, amount, status, address, placed, eta] of orders) {
      insertOrder.run(id, cust, item, size, amount, status, address, daysFromNow(placed), daysFromNow(eta));
    }

    const insertTicket = db.prepare(
      `INSERT INTO tickets (id, customer_id, order_id, subject, message, channel, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'new', ?, ?)`,
    );
    const insertActivity = db.prepare(
      "INSERT INTO activity (ticket_id, event, actor, detail, created_at) VALUES (?, 'Ticket received', 'Customer', ?, ?)",
    );
    for (const [id, cust, order, subject, message, channel, ago] of tickets) {
      const at = minutesAgo(ago);
      insertTicket.run(id, cust, order, subject, message, channel, at, at);
      insertActivity.run(id, `"${subject}" via ${channel}`, at);
    }
  });
  run();
}
