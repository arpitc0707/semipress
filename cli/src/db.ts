import postgres from "postgres";
import { createClient } from "@supabase/supabase-js";
import { requireEnv } from "./env.js";

let sqlClient: ReturnType<typeof postgres> | null = null;
export function getSql() {
  if (!sqlClient) {
    // Supabase's connection string routes through PgBouncer/Supavisor in
    // transaction-pooling mode, which doesn't keep a server-side prepared
    // statement alive across queries the way `postgres` defaults to
    // expecting — causing intermittent "prepared statement does not exist"
    // errors. Disabling prepared statements avoids that.
    sqlClient = postgres(requireEnv("SUPABASE_DB_URL"), { max: 1, prepare: false });
  }
  return sqlClient;
}

// Only closes a connection that was actually opened, so callers can close
// unconditionally in a finally block without masking an earlier error by
// lazily constructing (and failing to construct) a client that was never
// needed in the first place.
export async function closeSql() {
  if (sqlClient) {
    await sqlClient.end();
    sqlClient = null;
  }
}

let storageClient: ReturnType<typeof createClient> | null = null;
export function getStorageClient() {
  if (!storageClient) {
    storageClient = createClient(
      requireEnv("SUPABASE_URL"),
      requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    );
  }
  return storageClient;
}
