// Resets the database to the demo data. Run with: npm run seed

import fs from "node:fs";

// Load env files the same way Next.js does (only DATABASE_PATH matters here).
for (const file of [".env.local", ".env"]) {
  if (fs.existsSync(file)) process.loadEnvFile(file);
}

async function main() {
  const { getDb, databasePath } = await import("../lib/db");
  const { seedDatabase } = await import("../lib/seed");

  // getDb() creates the schema (and seeds an empty database); seed again to reset an existing one.
  const db = getDb();
  seedDatabase(db);

  const count = (table: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  console.log(`Seeded ${databasePath()}`);
  console.log(`  ${count("customers")} customers, ${count("orders")} orders, ${count("tickets")} tickets`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
