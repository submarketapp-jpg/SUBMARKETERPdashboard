"use client";
// Buy → My offers: every offer this workspace made on Submarket listings, with
// the counter / revise / accept / withdraw loop (app_offer, shared with the
// seller's Offers screen).
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { HandCoins, Map as MapIcon } from "lucide-react";
import { useApi, money0, ErrorBox, Loading, Empty, Pill, fmtDate, ago } from "@/components/ui";
import { OfferDrawer, offerBucket } from "@/components/screens/HomeSale";
import { pretty } from "@/components/property";

type Offer = Parameters<typeof OfferDrawer>[0]["o"];
const TABS: [string, string][] = [["open", "Waiting on seller"], ["countered", "Countered — your move"], ["accepted", "Accepted"], ["closed", "Declined & withdrawn"]];

export default function BuyerOffers() {
  const params = useSearchParams();
  const d = useApi<{ offers: Offer[]; contingencies: Record<string, string> }>("/api/offers?side=buyer");
  const all = d.data?.offers ?? [];
  const [tab, setTab] = useState("open");
  const [sel, setSel] = useState<string | null>(params.get("o"));
  useEffect(() => {
    const o = all.find((x) => x.id === params.get("o"));
    if (o) { setTab(offerBucket(o)); setSel(o.id); }
    else if (all.length && !all.some((x) => offerBucket(x) === "open") && all.some((x) => offerBucket(x) === "countered")) setTab("countered");
  }, [all.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = all.filter((o) => offerBucket(o) === tab);
  const cur = all.find((o) => o.id === sel) ?? null;
  return (
    <div className="page">
      <header className="hs-head">
        <div><div className="small muted">Buy</div><h1 className="h-page" style={{ margin: 0 }}>My offers</h1></div>
        <Link className="btn primary" href="/app/map?listed=1"><MapIcon size={15} /> Find homes for sale</Link>
      </header>
      <section className="card" style={{ padding: 0 }}>
        <div className="seg-tabs" role="tablist">
          {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l} <span className="muted">{all.filter((o) => offerBucket(o) === k).length}</span></button>)}
        </div>
        <ErrorBox error={d.error} />
        {d.loading && !d.data ? <Loading /> : rows.length === 0 ? (
          <Empty icon={<HandCoins size={26} />} title="No offers here" text="Open any listed home on the map and choose Make an offer." action={<Link className="btn" href="/app/map?listed=1">Browse the map</Link>} />
        ) : (
          <table className="tbl">
            <thead><tr><th>Property</th><th className="r">Your offer</th><th className="r">Counter</th><th>Financing</th><th>Close by</th><th>Status</th><th>Updated</th></tr></thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id} className="clickable" tabIndex={0} onClick={() => setSel(o.id)} onKeyDown={(e) => e.key === "Enter" && setSel(o.id)}>
                  <td style={{ fontWeight: 500 }}>{o.item_label ?? o.item_name}</td>
                  <td className="r"><b>{money0(o.amount_cents)}</b></td>
                  <td className="r">{o.counter_cents ? money0(o.counter_cents) : "—"}</td>
                  <td>{pretty(o.financing)}</td>
                  <td>{fmtDate(o.counter_close_date ?? o.close_date)}</td>
                  <td><Pill s={o.status}>{pretty(o.status)}</Pill></td>
                  <td className="small muted">{ago(o.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {cur && <OfferDrawer o={cur} side="buyer" labels={d.data?.contingencies ?? {}} onClose={() => setSel(null)} onChange={d.reload} />}
    </div>
  );
}
