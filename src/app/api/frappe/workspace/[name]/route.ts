// GET /api/frappe/workspace/[name] — one Desk workspace resolved from
// app_desk_workspace (+ its links), rendered-ready: Shortcuts carry a
// live count (or "new document" semantics), Link rows grouped by their
// Card Break, and every DocType link carries the live tenant count from
// its own table. Virtual DocTypes report count null — a fact, not an
// error. Non-DocType links (Reports, Pages, dashboards) carry their
// link_type so the UI can tag what has no screen behind it here yet.
import { handler } from "@/lib/route";
import { knownDocType } from "@/lib/meta";
import { qid } from "@/lib/doc";

type RawLink = {
  idx: number;
  type: string;
  label: string;
  link_to: string;
  link_type: string;
  is_query_report: boolean;
  hidden: boolean;
};

export const GET = handler(async (client, tenantId, _req, params) => {
  const name = decodeURIComponent(params.name);
  const { rows: wsRows } = await client.query(
    `select name, label, coalesce(module,'') as module, coalesce(app,'') as app,
            coalesce(icon,'') as icon, coalesce(parent_page,'') as parent_page
       from app_desk_workspace
      where name = $1 and (tenant_id is null or tenant_id = $2)
      order by (tenant_id is null) limit 1`,
    [name, tenantId]
  );
  if (wsRows.length === 0) throw new Error(`Workspace not found: ${name}`);
  const ws = wsRows[0] as { name: string; label: string; module: string; app: string; icon: string; parent_page: string };

  const { rows: linkRows } = await client.query(
    `select idx, coalesce(type,'Link') as type, coalesce(label,'') as label,
            coalesce(link_to,'') as link_to, coalesce(link_type,'') as link_type,
            coalesce(is_query_report,false) as is_query_report,
            coalesce(hidden,false) as hidden
       from app_desk_workspace_link
      where workspace = $1 and (tenant_id is null or tenant_id = $2)
      order by idx`,
    [name, tenantId]
  );
  const links = (linkRows as RawLink[]).filter((l) => !l.hidden);

  // Live counts for every distinct DocType this workspace links to — one
  // count query per doctype, tenant-scoped, from the doctype's own table.
  const doctypeCount = new Map<string, number | null>();
  for (const l of links) {
    if (l.link_type !== "DocType" || !l.link_to || doctypeCount.has(l.link_to)) continue;
    const info = knownDocType(l.link_to);
    if (!info || info.is_virtual) {
      doctypeCount.set(l.link_to, null);
      continue;
    }
    const { rows } = await client.query(
      `select count(*)::int as c from ${qid(info.table)} where tenant_id = $1`,
      [tenantId]
    );
    doctypeCount.set(l.link_to, (rows[0] as { c: number }).c);
  }

  // Shortcuts (Desk renders them first, as tiles): a DocType shortcut is a
  // "New <DocType>" affordance unless the label says otherwise.
  const shortcuts = links
    .filter((l) => l.type === "Shortcut")
    .map((l) => {
      const isNew = l.link_type === "DocType" && /^new /i.test(l.label);
      return {
        idx: l.idx,
        label: l.label,
        link_to: l.link_to,
        link_type: l.link_type,
        is_new: isNew,
        count: l.link_type === "DocType" ? doctypeCount.get(l.link_to) ?? null : null,
      };
    });

  // Cards: a Card Break starts a card; following Links live inside it.
  const cards: { label: string; links: { idx: number; type: string; label: string; link_to: string; link_type: string; is_query_report: boolean; count: number | null }[] }[] = [];
  for (const l of links) {
    if (l.type === "Card Break") {
      cards.push({ label: l.label, links: [] });
      continue;
    }
    if (l.type !== "Link") continue;
    if (cards.length === 0) cards.push({ label: "", links: [] });
    cards[cards.length - 1].links.push({
      idx: l.idx,
      type: l.type,
      label: l.label || l.link_to,
      link_to: l.link_to,
      link_type: l.link_type,
      is_query_report: l.is_query_report,
      count: l.link_type === "DocType" ? doctypeCount.get(l.link_to) ?? null : null,
    });
  }

  const counts = Object.fromEntries(doctypeCount.entries());

  return {
    workspace: ws,
    shortcuts,
    cards: cards.filter((c) => c.links.length > 0 || c.label),
    counts,
  };
});
