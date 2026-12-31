// Applies db/migrations/*.sql in order, once each. Usage: DATABASE_URL=... npm run db:migrate
import { readdir, readFile } from "node:fs/promises";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
const dir = new URL("../db/migrations/", import.meta.url);
await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
await sql`alter table schema_migrations enable row level security`;
for (const name of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
  if ((await sql`select 1 from schema_migrations where name = ${name}`).length) continue;
  const text = await readFile(new URL(name, dir), "utf8");
  await sql.begin(async (tx) => {
    await tx.unsafe(text);
    await tx`insert into schema_migrations (name) values (${name})`;
  });
  console.log("applied", name);
}
const network = process.env.NEXT_PUBLIC_SOLANA_NETWORK || "devnet";
await sql`insert into app_network (network) values (${network}) on conflict do nothing`;
const [{ network: stamped }] = await sql`select network from app_network`;
await sql.end();
if (stamped !== network) throw new Error(`This database belongs to ${stamped}, but the app is set to ${network}. Check DATABASE_URL.`);
console.log(`database ready for ${network}`);
