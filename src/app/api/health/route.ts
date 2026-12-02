// GET /api/health — liveness + DB reachability, no tenant needed.
import { publicHandler } from "@/lib/route";
import { pool } from "@/lib/db";

export const GET = publicHandler(async () => {
  const started = Date.now();
  await pool.query("select 1");
  return {
    ok: true,
    db_ms: Date.now() - started,
    time: new Date().toISOString(),
  };
});
