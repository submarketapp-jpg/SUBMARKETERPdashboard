// /api/onboarding — the hand-off from the marketing onboarding to the portal.
// POST { roles, primary, first, last, paths: { [role]: { answers, done } } }
//   stores the answers on the membership, sets the persona that picks the
//   shell (homeowner = buyer/seller canvas, investor = the ERP), and turns a
//   seller's submitted property into a real Item (item_type = property) so
//   the dashboard opens on it.
// GET returns { persona, onboarding, onboarded_at }.
// PATCH { persona } switches shells (Settings → Upgrade).
import { handler, readJson } from "@/lib/route";
import { insertDoc } from "@/lib/doc";
import { search } from "@/lib/pelias";

type Path = { answers?: Record<string, unknown>; done?: boolean; step?: number };

const PROP_TYPE: Record<string, string> = {
  "Single family": "single_family", "Zero lot line / townhouse": "townhouse", Condominium: "condo", "Townhome / PUD": "townhouse",
  "Duplex (incl. single family with apartment)": "duplex", "Manufactured / mobile": "mobile_manufactured", Other: "other",
};

const HOMEOWNER_SELLERS = new Set(["Homeowner", "Estate or probate representative", "Lease-purchase or option seller"]);

function personaFor(roles: string[], primary: string, paths: Record<string, Path>): "homeowner" | "investor" {
  const erp = ["investor", "lender", "broker", "operator", "scout"];
  if (erp.includes(primary) || roles.some((r) => erp.includes(r))) return "investor";
  const sellerType = String(paths.seller?.answers?.sellerType ?? "");
  if (primary === "seller" && sellerType && !HOMEOWNER_SELLERS.has(sellerType)) return "investor";
  return "homeowner";
}

export const GET = handler(async (c, t, _req, _p, user) => {
  const { rows } = await c.query(`select persona, onboarding, onboarded_at from app_member where user_id=$1 and tenant_id=$2`, [user.id, t]);
  return rows[0] ?? { persona: "investor", onboarding: {}, onboarded_at: null };
});

export const PATCH = handler(async (c, t, req, _p, user) => {
  const b = await readJson(req);
  const persona = b.persona === "homeowner" ? "homeowner" : "investor";
  await c.query(`update app_member set persona=$3 where user_id=$1 and tenant_id=$2`, [user.id, t, persona]);
  return { persona };
});

export const POST = handler(async (c, t, req, _p, user) => {
  const b = await readJson(req);
  const roles = (Array.isArray(b.roles) ? b.roles : []).map(String);
  const primary = String(b.primary ?? roles[0] ?? "buyer");
  const paths = (b.paths && typeof b.paths === "object" ? b.paths : {}) as Record<string, Path>;
  const persona = personaFor(roles, primary, paths);
  const onboarding = { roles, primary, first: b.first ?? "", last: b.last ?? "", paths, received_at: new Date().toISOString() };
  const { rows: prev } = await c.query(`select onboarded_at, onboarding from app_member where user_id=$1 and tenant_id=$2`, [user.id, t]);
  await c.query(
    `update app_member set persona = case when onboarded_at is null then $3 else persona end, onboarding=$4::jsonb,
            onboarded_at = coalesce(onboarded_at, now()), full_name = coalesce(nullif($5,''), full_name)
      where user_id=$1 and tenant_id=$2`,
    [user.id, t, persona, JSON.stringify(onboarding), [b.first, b.last].filter(Boolean).join(" ")]
  );
  // Seller: the submitted property becomes the homeowner's first record.
  let property: string | null = null;
  const s = paths.seller?.answers;
  const already = (prev[0]?.onboarding as { property?: string } | undefined)?.property;
  if (s && s.address && !already) {
    const addr = String(s.address);
    const [street, city, stZip] = addr.split(",").map((x) => x.trim());
    const [state, zip] = (stZip ?? "").split(/\s+/);
    try {
      const dollars = (v: unknown) => (v === undefined || v === null || v === "" ? null : Math.round(Number(String(v).replace(/[$,\s]/g, "")) * 100) || null);
      const int = (v: unknown) => (v === undefined || v === null || v === "" ? null : Number(v));
      const doc = await insertDoc(c, t, "Item", {
        item_code: `PROP-${Date.now().toString(36).toUpperCase()}`, item_name: street || addr, item_type: "property", item_group: "Properties", stock_uom: "Nos", is_stock_item: 0,
        address: street || addr, city: city ?? null, state: state ?? null, zip: zip ?? null,
        property_type: PROP_TYPE[String(s.propType ?? "")] ?? "single_family", beds: int(s.beds), baths: int(s.baths), year_built: int(s.yearBuilt),
        list_price_cents: dollars(s.expect), mortgage_balance_cents: dollars(s.payoff), owner_name: [b.first, b.last].filter(Boolean).join(" ") || null,
        property_status: "off_market", description: `Submitted during onboarding (${String(s.sellerType ?? "seller")}).`,
      }, { owner: user.email });
      property = String(doc.name);
      try {
        const [hit] = await search(addr);
        if (hit) await c.query(`update item set latitude=$3, longitude=$4, county=coalesce(county,$5), zip=coalesce(zip,$6), city=coalesce(city,$7), state=coalesce(state,$8), geocode_source=$9 where tenant_id=$1 and name=$2`, [t, property, hit.lat, hit.lon, hit.county ?? null, hit.postalcode ?? null, hit.city ?? null, hit.state ?? null, hit.source ?? "pelias"]);
      } catch { /* geocoding can be retried from the map */ }
      await c.query(`update app_member set onboarding = onboarding || jsonb_build_object('property', $3::text) where user_id=$1 and tenant_id=$2`, [user.id, t, property]);
    } catch (e) {
      // A property that fails validation must not block the hand-off.
      await c.query(`update app_member set onboarding = onboarding || jsonb_build_object('property_error', $3::text) where user_id=$1 and tenant_id=$2`, [user.id, t, e instanceof Error ? e.message : String(e)]);
    }
  }
  return { persona, property: property ?? already ?? null, next: "/app" };
});
