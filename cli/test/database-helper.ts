// Test helper: a brand-new database on the server SUPABASE_DB_URL points at, dropped
// afterwards. Run only against a throwaway Postgres, never a live publication's.
import postgres from "postgres";

export const DB_URL = process.env.SUPABASE_DB_URL;
export const RUN = Boolean(DB_URL);

export type Db = ReturnType<typeof postgres>;

export async function withDatabase(fn: (sql: Db, open: () => Db, url: string) => Promise<void>): Promise<void> {
  const name = `semi_test_${process.pid}_${Math.random().toString(36).slice(2, 8)}`;
  const admin = postgres(DB_URL!, { max: 1, prepare: false });
  const url = new URL(DB_URL!);
  url.pathname = `/${name}`;
  const clients: Db[] = [];
  const open = () => {
    const c = postgres(url.toString(), { max: 1, prepare: false });
    clients.push(c);
    return c;
  };
  try {
    await admin.unsafe(`create database ${name}`);
    const sql = open();
    // Supabase provides the storage schema; plain Postgres doesn't.
    await sql.unsafe("create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[])");
    await fn(sql, open, url.toString());
  } finally {
    await Promise.all(clients.map((c) => c.end()));
    await admin.unsafe(`drop database if exists ${name} with (force)`);
    await admin.end();
  }
}
