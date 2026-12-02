// GET /api/frappe/doctype/[name] — one DocType's source record: controller
// hooks + whitelisted methods + the hooks.py doc_events that target it,
// plus its runtime metadata (fields, autoname, flags).
import { handler } from "@/lib/route";
import { getFields, knownDocType } from "@/lib/meta";
import hooksData from "@/lib/hooks-data.json";

export const GET = handler(async (client, tenantId, _req, params) => {
  const name = decodeURIComponent(params.name);
  const info = knownDocType(name);
  if (!info) throw new Error(`Unknown DocType: ${name}`);
  const rec = (hooksData as { doctypes: Record<string, unknown>; apps: Record<string, { doc_events: Record<string, unknown> }> }).doctypes[name] ?? {
    controller: null,
    hooks: {},
    methods: [],
  };
  const docEvents: Record<string, unknown> = {};
  for (const [app, h] of Object.entries((hooksData as { apps: Record<string, { doc_events: Record<string, unknown> }> }).apps)) {
    if (h.doc_events?.[name]) docEvents[app] = h.doc_events[name];
  }
  return {
    doctype: name,
    table: info.table,
    module: info.module,
    autoname: info.autoname,
    is_submittable: info.is_submittable,
    is_virtual: info.is_virtual,
    fields: await getFields(tenantId, name),
    source: rec,
    doc_events: docEvents,
  };
});
