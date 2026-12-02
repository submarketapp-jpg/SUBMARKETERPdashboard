// GET /api/doc/[doctype]/[name]/connections — the related-record counts
// Desk shows as pills on a form (app_doclink: JSON links[] + dashboard
// transactions). Each pill links to the target list filtered by the link
// field, so the count and the click-through always agree.
import { handler } from "@/lib/route";
import { getLinks, knownDocType, getFields, LAYOUT_TYPES } from "@/lib/meta";
import { qid } from "@/lib/doc";
import { resolveDocType } from "@/lib/meta";

export const GET = handler(async (client, tenantId, _req, params) => {
  const doctype = (resolveDocType(decodeURIComponent(params.doctype)) ?? decodeURIComponent(params.doctype));
  const name = decodeURIComponent(params.name);
  if (!knownDocType(doctype)) throw new Error(`Unknown DocType: ${doctype}`);
  const links = await getLinks(tenantId, doctype);
  const out: { link_doctype: string; link_group: string; link_fieldname: string; source: string; count: number | null; reason?: string }[] = [];
  for (const li of links) {
    const target = knownDocType(li.link_doctype);
    if (!target) {
      out.push({ ...li, count: null, reason: `Target DocType ${li.link_doctype} is not in the registry` });
      continue;
    }
    if (target.is_virtual) {
      out.push({ ...li, count: null, reason: `${li.link_doctype} is virtual — its rows are computed by its controller` });
      continue;
    }
    const tfields = await getFields(tenantId, li.link_doctype);
    const tf = tfields.find((f) => f.fieldname === li.link_fieldname);
    // Rule A — the link is a scalar field on the target document.
    if (tf && !LAYOUT_TYPES.has(tf.fieldtype)) {
      const { rows } = await client.query(
        `select count(*)::int as c from ${qid(target.table)} where tenant_id = $1 and ${qid(li.link_fieldname)} = $2`,
        [tenantId, name]
      );
      out.push({ ...li, count: rows[0].c as number });
      continue;
    }
    // Rule B — the link lives on a child table of the target (Payment Entry
    // Reference has reference_name + reference_doctype; Journal Entry
    // Account has reference_name + reference_type; Dunning's Overdue
    // Payment rows carry sales_invoice). Count distinct parent documents.
    let counted: number | null = null;
    const internal = li.link_group === "Internal" || li.link_group === "Internal & External";
    const tryRuleB = async (): Promise<number | null> => {
      for (const f of tfields) {
        if (f.fieldtype !== "Table" || !f.options) continue;
        const child = knownDocType(f.options);
        if (!child || child.is_virtual) continue;
        const cfields = await getFields(tenantId, f.options);
        const cf = cfields.find((x) => x.fieldname === li.link_fieldname);
        if (!cf || LAYOUT_TYPES.has(cf.fieldtype)) continue;
        const disc = cfields.find((x) => (x.fieldtype === "Link" && x.options === "DocType") || x.fieldname === "reference_type");
        const { rows } = await client.query(
          `select count(distinct parent)::int as c from ${qid(child.table)}
            where tenant_id = $1 and parenttype = $2 and ${qid(li.link_fieldname)} = $3
            ${disc ? `and ${qid(disc.fieldname)} = $4` : ""}`,
          disc ? [tenantId, li.link_doctype, name, doctype] : [tenantId, li.link_doctype, name]
        );
        return rows[0].c as number;
      }
      return null;
    };
    // Rule C — internal links: the SOURCE document's own child rows
    // reference the target (Sales Invoice Item has sales_order /
    // delivery_note). Count distinct linked values on this document.
    // Fallback C': the dashboard's link_fieldname is a default that does
    // not exist anywhere (Sales Order under Reference claims
    // fieldname "sales_invoice"); the real link is a Link field on the
    // source's child rows pointing AT the target DocType (Sales Invoice
    // Item.sales_order -> Sales Order) — count distinct values of that.
    const tryRuleC = async (): Promise<number | null> => {
      const sfields = await getFields(tenantId, doctype);
      for (const f of sfields) {
        if (f.fieldtype !== "Table" || !f.options) continue;
        const child = knownDocType(f.options);
        if (!child || child.is_virtual) continue;
        const cfields = await getFields(tenantId, f.options);
        const cf = cfields.find((x) => x.fieldname === li.link_fieldname);
        if (cf && !LAYOUT_TYPES.has(cf.fieldtype)) {
          const { rows } = await client.query(
            `select count(distinct ${qid(li.link_fieldname)})::int as c from ${qid(child.table)}
              where tenant_id = $1 and parent = $2 and parenttype = $3 and ${qid(li.link_fieldname)} is not null`,
            [tenantId, name, doctype]
          );
          return rows[0].c as number;
        }
        const back = cfields.find((x) => x.fieldtype === "Link" && x.options === li.link_doctype);
        if (back) {
          const { rows } = await client.query(
            `select count(distinct ${qid(back.fieldname)})::int as c from ${qid(child.table)}
              where tenant_id = $1 and parent = $2 and parenttype = $3 and ${qid(back.fieldname)} is not null`,
            [tenantId, name, doctype]
          );
          return rows[0].c as number;
        }
      }
      return null;
    };
    if (internal) counted = (await tryRuleC()) ?? (await tryRuleB());
    else counted = (await tryRuleB()) ?? (await tryRuleC());
    if (counted !== null) out.push({ ...li, count: counted });
    else out.push({ ...li, count: null, reason: `No field ${li.link_fieldname} on ${li.link_doctype} or its child tables` });
  }
  return { doctype, name, connections: out };
});
