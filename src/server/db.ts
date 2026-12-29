import postgres from "postgres";
import { NotConfigured } from "./env";

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new NotConfigured("DATABASE_URL");
  // prepare:false keeps this compatible with Supabase's transaction pooler.
  return postgres(url, { max: 5, prepare: false, idle_timeout: 20, types: { bigint: postgres.BigInt } });
}

type Db = ReturnType<typeof connect>;
const store = globalThis as unknown as { __everkeepDb?: Db };

export const db = (): Db => (store.__everkeepDb ??= connect());
export type Tx = Parameters<Parameters<Db["begin"]>[1]>[0];
