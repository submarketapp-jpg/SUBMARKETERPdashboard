// GET /api/frappe/assets — the asset inventory this app actually serves:
// the SQL files that build the schema, the generated metadata, and the
// hooks enumeration. No invented asset counts.
import { handler } from "@/lib/route";
import { promises as fs } from "fs";
import path from "path";

export const GET = handler(async () => {
  const root = process.cwd();
  const files = [
    "sql/unified-schema.sql",
    "sql/02_rls_and_rei_seed.sql",
    "sql/03_app_tables.sql",
    "sql/04_local_auth_shim.sql",
    "lib/hooks-data.json",
    "lib/doctypes-meta.ts",
    "lib/nav.ts",
  ];
  const out: { file: string; bytes: number | null; present: boolean }[] = [];
  for (const f of files) {
    try {
      const st = await fs.stat(path.join(root, f));
      out.push({ file: f, bytes: st.size, present: true });
    } catch {
      out.push({ file: f, bytes: null, present: false });
    }
  }
  return { assets: out };
});
