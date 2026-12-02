"use client";
// Accounting screens — Chart of Accounts.html, Bank register.html,
// Connect Bank Accounts.html, rules engine.html / rules.html, reconcile.html,
// Accounting overview.html. Backed by /api/accounting/* (Account, GL Entry,
// Bank Account, Bank Transaction, Bank Transaction Rule, clearance_date).
import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, ChevronDown, ChevronRight, Download, Upload, Info, Plus, Trash2, ArrowUp, ArrowDown, Check, Landmark } from "lucide-react";
import { api, useApi, money, fmtDate, Loading, Empty, Menu, ErrorBox, Drawer, Modal, useToast, invalidate, today, Pill } from "@/components/ui";
import { LinkControl, CurrencyInput } from "@/components/desk/controls";
import { fakeField } from "./TxnForm";
import Dashboard from "./Dashboard";
import { docHref } from "@/nav";

type Row = Record<string, unknown>;
const enc = encodeURIComponent;
const ACCT_TYPE_LABEL: Record<string, string> = { Bank: "Bank", Cash: "Bank", "Credit Card": "Credit card", Receivable: "Accounts receivable (A/R)", Payable: "Accounts payable (A/P)", Stock: "Inventory", "Fixed Asset": "Fixed assets", Tax: "Other current liabilities", "Income Account": "Income", "Expense Account": "Expenses", "Cost of Goods Sold": "Cost of goods sold", Equity: "Equity", Depreciation: "Expenses" };
const ROOT_LABEL: Record<string, string> = { Asset: "Other current assets", Liability: "Other current liabilities", Equity: "Equity", Income: "Income", Expense: "Expenses" };
const typeLabel = (r: Row) => ACCT_TYPE_LABEL[String(r.account_type ?? "")] ?? ROOT_LABEL[String(r.root_type ?? "")] ?? "—";
const shortName = (n: string) => n.replace(/^\d+ - /, "").replace(/ - [A-Z0-9]+$/, "");
const csvDownload = (name: string, head: string[], rows: unknown[][]) => {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([[head.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n")], { type: "text/csv" }));
  a.download = `${name}.csv`; a.click();
};

// ---------- Accounting overview ----------
export function AccountingOverview() {
  return <Dashboard prefKey="accounting" title="Accounting" defaultWidgets={["funnel", "banks", "pl", "expenses", "cash", "invoices", "bills"]} defaultChips={["Invoice", "Record expense", "Bank deposit", "Write check", "Receive payment", "Pay bills", "Journal entry"]} />;
}

// ---------- Chart of accounts ----------
export function ChartOfAccounts() {
  const sp = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [type, setType] = useState(sp.get("type") ?? "");
  const [tree, setTree] = useState(false);
  const { data, error } = useApi<{ accounts: (Row & { balance: number })[] }>("/api/accounting/coa");
  const all = data?.accounts ?? [];
  const rows = useMemo(() => all.filter((r) => (tree || !r.is_group) && (!type || r.account_type === type || r.root_type === type) && (!q || `${r.account_name} ${r.account_number ?? ""}`.toLowerCase().includes(q.toLowerCase()))), [all, q, type, tree]);
  const depth = (r: Row) => { let d = 0, p = String(r.parent_account ?? ""); const by = new Map(all.map((a) => [String(a.name), a])); while (p && by.has(p) && d < 8) { d++; p = String(by.get(p)!.parent_account ?? ""); } return d; };
  const types = ["Asset", "Liability", "Equity", "Income", "Expense", "Bank", "Cash", "Credit Card", "Receivable", "Payable"];
  return (
    <div className="page wide">
      <div className="crumbs"><Link href="/app/accounting">Accounting</Link><span>/ Chart of accounts</span></div>
      <div className="page-head">
        <h1>Chart of accounts</h1>
        <div className="head-actions">
          <Link className="btn" href="/app/reports/trial-balance">Run report</Link>
          <Menu label={<>New account <ChevronDown size={15} /></>} className="btn primary" align="right">
            {(close) => <>
              <Link className="menu-item" href="/app/account/new" onClick={close}>New account</Link>
              <Link className="menu-item" href="/app/account/new?is_group=1" onClick={close}>New account group</Link>
              <Link className="menu-item" href="/app/bank-account/new" onClick={close}>Connect bank account</Link>
            </>}
          </Menu>
        </div>
      </div>
      <div className="list-toolbar">
        <div style={{ position: "relative", width: 280 }}><Search size={14} style={{ position: "absolute", left: 10, top: 11, color: "var(--muted)" }} /><input className="input" style={{ paddingLeft: 30 }} placeholder="Filter by name or number" aria-label="Filter accounts" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="select" style={{ width: 200 }} aria-label="Account type" value={type} onChange={(e) => setType(e.target.value)}><option value="">All</option>{types.map((t) => <option key={t}>{t}</option>)}</select>
        <label className="row-flex small" style={{ gap: 6 }}><input type="checkbox" checked={tree} onChange={(e) => setTree(e.target.checked)} /> Show groups</label>
        <span className="spacer" />
        <button className="icon-btn" aria-label="Export to CSV" onClick={() => csvDownload("Chart of accounts", ["Number", "Name", "Type", "Root", "Balance"], rows.map((r) => [r.account_number, r.account_name, typeLabel(r), r.root_type, (Number(r.balance) / 100).toFixed(2)]))}><Download size={17} /></button>
      </div>
      <ErrorBox error={error} />
      {!data ? <Loading rows={10} /> : (
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th style={{ width: 70 }}>Number</th><th>Name</th><th>Account type</th><th>Detail type</th><th className="r">Balance</th><th className="r">Action</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={String(r.name)} className={r.is_group ? "group-row" : "clickable"} onClick={() => !r.is_group && router.push(`/app/chart-of-accounts/register?account=${enc(String(r.name))}`)}>
                  <td className="muted">{String(r.account_number ?? "")}</td>
                  <td style={{ paddingLeft: tree ? 12 + depth(r) * 16 : undefined, fontWeight: r.is_group ? 700 : 400 }}>{String(r.account_name)}{r.disabled ? <span className="small muted"> (inactive)</span> : null}</td>
                  <td>{typeLabel(r)} {["Asset", "Liability", "Equity"].includes(String(r.root_type)) && <span className="tag-bal">BAL</span>}</td>
                  <td className="muted">{String(r.account_type ?? r.root_type ?? "")}</td>
                  <td className="r">{money(r.balance)}</td>
                  <td className="r" onClick={(e) => e.stopPropagation()}>
                    {!r.is_group && <Link href={`/app/chart-of-accounts/register?account=${enc(String(r.name))}`}>View register</Link>}
                    <Menu label={<ChevronDown size={15} />} className="icon-btn" align="right">
                      {(close) => <>
                        <Link className="menu-item" href={docHref("Account", String(r.name))} onClick={close}>Edit</Link>
                        <Link className="menu-item" href={`/app/reports/general-ledger?account=${enc(String(r.name))}`} onClick={close}>Run report</Link>
                        {["Bank", "Cash", "Credit Card"].includes(String(r.account_type)) && <Link className="menu-item" href={`/app/reconcile?account=${enc(String(r.name))}`} onClick={close}>Reconcile</Link>}
                      </>}
                    </Menu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="small muted" style={{ padding: "10px 14px", textAlign: "right" }}>{rows.length} accounts</div>
        </div>
      )}
    </div>
  );
}

// ---------- Account register ----------
export function Register() {
  const sp = useSearchParams();
  const router = useRouter();
  const account = sp.get("account") ?? "";
  const coa = useApi<{ accounts: Row[] }>("/api/accounting/coa");
  const { data, error } = useApi<{ account: Row; lines: Row[]; balance: number }>(account ? `/api/accounting/register?account=${enc(account)}` : null);
  const [q, setQ] = useState("");
  const isBank = ["Bank", "Cash", "Credit Card"].includes(String(data?.account?.account_type ?? ""));
  const lines = (data?.lines ?? []).filter((l) => !q || `${l.voucher_no} ${l.party ?? ""} ${l.remarks ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="page wide">
      <div className="crumbs"><Link href="/app/chart-of-accounts">Chart of accounts</Link><span>/ Register</span></div>
      <div className="page-head">
        <div>
          <h1>{isBank ? "Bank register" : "Account register"}</h1>
          <select className="select" style={{ marginTop: 8, minWidth: 320 }} aria-label="Account" value={account} onChange={(e) => router.replace(`/app/chart-of-accounts/register?account=${enc(e.target.value)}`)}>
            {!account && <option value="">Choose an account</option>}
            {(coa.data?.accounts ?? []).filter((a) => !a.is_group).map((a) => <option key={String(a.name)} value={String(a.name)}>{String(a.name)}</option>)}
          </select>
        </div>
        <div style={{ textAlign: "right" }}>
          <div className="small muted" style={{ textTransform: "uppercase", fontWeight: 600 }}>Ending balance</div>
          <div style={{ fontSize: 28, fontWeight: 600 }}>{money(data?.balance)}</div>
          <div className="row-flex" style={{ gap: 8, justifyContent: "flex-end", marginTop: 8 }}>
            {isBank && <Link className="btn sm" href={`/app/reconcile?account=${enc(account)}`}>Reconcile</Link>}
            <Menu label={<>Add transaction <ChevronDown size={14} /></>} className="btn primary sm" align="right">
              {(close) => [["Bank deposit", "/app/journal-entry/new?kind=deposit"], ["Check", "/app/purchase-invoice/new?kind=check"], ["Expense", "/app/purchase-invoice/new?kind=expense"], ["Receive payment", "/app/payment-entry/new?kind=receive"], ["Bill payment", "/app/pay-bills"], ["Transfer", "/app/journal-entry/new?kind=transfer"], ["Journal entry", "/app/journal-entry/new?kind=journal"]].map(([l, h]) => <Link key={l} className="menu-item" href={h} onClick={close}>{l}</Link>)}
            </Menu>
          </div>
        </div>
      </div>
      <div className="list-toolbar">
        <div style={{ position: "relative", width: 280 }}><Search size={14} style={{ position: "absolute", left: 10, top: 11, color: "var(--muted)" }} /><input className="input" style={{ paddingLeft: 30 }} placeholder="Find by no., payee or memo" aria-label="Search register" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <span className="spacer" />
        <button className="icon-btn" aria-label="Export to CSV" onClick={() => csvDownload("Register", ["Date", "Type", "No.", "Payee", "Memo", "Decrease", "Increase", "Cleared", "Balance"], lines.map((l) => [l.posting_date, l.voucher_type, l.voucher_no, l.party, l.remarks, Number(l.credit) / 100, Number(l.debit) / 100, l.cleared ? "R" : "", Number(l.balance) / 100]))}><Download size={17} /></button>
      </div>
      <ErrorBox error={error} />
      {!account ? <Empty title="Choose an account" text="Pick an account to see every posting against it." /> : !data ? <Loading rows={10} /> : lines.length === 0 ? <Empty title="No transactions yet" text="Posted transactions for this account appear here." /> : (
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>Date</th><th>Ref no.</th><th>Type</th><th>Payee</th><th>Memo</th><th className="r">{isBank ? "Payment" : "Decrease"}</th><th className="r">{isBank ? "Deposit" : "Increase"}</th><th style={{ width: 30 }} title="Cleared">✓</th><th className="r">Balance</th></tr></thead>
            <tbody>
              {lines.map((l) => (
                <tr key={String(l.name)} className="clickable" onClick={() => router.push(docHref(String(l.voucher_type), String(l.voucher_no)))}>
                  <td>{fmtDate(l.posting_date)}</td><td>{String(l.voucher_no)}</td><td>{String(l.voucher_type)}</td><td>{String(l.party ?? "")}</td><td className="small muted">{String(l.remarks ?? "")}</td>
                  <td className="r">{Number(l.credit) ? money(l.credit) : ""}</td><td className="r">{Number(l.debit) ? money(l.debit) : ""}</td>
                  <td>{l.cleared ? <b title="Reconciled">R</b> : ""}</td><td className="r">{money(l.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ---------- Banking (bank feed review) ----------
type BankData = { accounts: Row[]; account: string; tab: string; txns: (Row & { suggestion: Row | null })[]; matches: Record<string, Row[]>; rules: Row[] };
export function Banking() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const account = sp.get("account") ?? "";
  const tab = sp.get("tab") ?? "review";
  const { data, error, reload } = useApi<BankData>(`/api/accounting/banking?account=${enc(account)}&tab=${tab}`);
  const [upload, setUpload] = useState(false);
  const [cat, setCat] = useState<Record<string, { account?: string | null; party?: string | null }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const go = (p: Record<string, string>) => { const s = new URLSearchParams(sp.toString()); for (const [k, v] of Object.entries(p)) s.set(k, v); router.replace(`${pathname}?${s}`); };
  const act = async (body: Row, msg: string) => {
    setBusy(String(body.name)); setErr(null);
    try { await api("/api/accounting/banking", { method: "POST", json: body }); toast(msg); invalidate("/api/"); reload(); } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  if (!data) return <div className="page wide">{error ? <ErrorBox error={error} /> : <Loading rows={8} />}</div>;
  const cur = data.account;
  const hasFeed = data.accounts.some((a) => a.bank_account);
  return (
    <div className="page wide">
      <div className="tabs" role="tablist" style={{ marginBottom: 18 }}>
        <Link className="tab" href="/app/accounting" role="tab">Overview</Link>
        <span className="tab" role="tab" aria-selected="true">Banking</span>
        <Link className="tab" href="/app/bank-rules" role="tab">Rules</Link>
        <Link className="tab" href="/app/reconcile" role="tab">Reconcile</Link>
      </div>
      {!hasFeed && !data.txns.length ? (
        <div className="connect-hero">
          <div>
            <h1>Automate income and expense tracking</h1>
            <p className="muted">Bring bank and card transactions in, review them, and they post to your books.</p>
            <ol className="steps"><li>Connect a bank or credit card account</li><li>Review and add your transactions</li><li>See how your business is doing</li></ol>
            <div className="row-flex" style={{ gap: 10 }}><Link className="btn primary" href="/app/bank-account/new?is_company_account=1">Connect account</Link><button className="btn" onClick={() => setUpload(true)}><Upload size={15} /> Upload transactions</button></div>
            <p className="small muted" style={{ marginTop: 14 }}>Live bank feeds need a feed provider (for example Plaid) configured on the server. Until then, upload a CSV or QFX export from your bank.</p>
          </div>
        </div>
      ) : (
        <>
          <div className="page-head">
            <h1>Bank transactions</h1>
            <div className="head-actions">
              <Link className="btn" href={`/app/chart-of-accounts/register?account=${enc(cur)}`}>Go to register</Link>
              <Menu label={<>Link account <ChevronDown size={15} /></>} className="btn primary" align="right">
                {(close) => <><Link className="menu-item" href="/app/bank-account/new?is_company_account=1" onClick={close}>Connect account</Link><button className="menu-item" onClick={() => { close(); setUpload(true); }}>Upload from file</button></>}
              </Menu>
            </div>
          </div>
          <div className="bank-cards">
            {data.accounts.map((a) => (
              <button key={String(a.name)} className={`bank-card ${a.name === cur ? "active" : ""}`} aria-pressed={a.name === cur} onClick={() => go({ account: String(a.name) })}>
                <div className="row-flex" style={{ gap: 8 }}><Landmark size={16} /><b>{shortName(String(a.name))}</b></div>
                <div className="small muted" style={{ marginTop: 8 }}>Bank balance</div><div style={{ fontWeight: 700 }}>{money(a.bank_balance)}</div>
                <div className="small muted">In Submarket</div><div>{money(a.balance)}</div>
                {Number(a.for_review) > 0 && <div className="small" style={{ color: "var(--blue)", marginTop: 6, fontWeight: 600 }}>{String(a.for_review)} to review</div>}
              </button>
            ))}
          </div>
          <div className="tabs" role="tablist">
            {[["review", "For review"], ["categorized", "Categorized"], ["excluded", "Excluded"]].map(([k, l]) => <button key={k} role="tab" className="tab" aria-selected={tab === k} onClick={() => go({ tab: k })}>{l}</button>)}
          </div>
          <ErrorBox error={err} />
          {data.txns.length === 0 ? <Empty title={tab === "review" ? "You're all caught up" : "Nothing here"} text={tab === "review" ? "New bank transactions appear here for review." : ""} /> : (
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Date</th><th>Description</th><th style={{ width: 210 }}>Payee</th><th style={{ width: 260 }}>Category or match</th><th className="r">Spent</th><th className="r">Received</th><th className="r">Action</th></tr></thead>
                <tbody>
                  {data.txns.map((x) => {
                    const n = String(x.name);
                    const c = cat[n] ?? {};
                    const sug = x.suggestion;
                    const accountVal = c.account ?? (sug?.account as string) ?? (x.custom_fields as Row)?.category ?? null;
                    const partyVal = c.party ?? (sug?.party as string) ?? (x.party as string) ?? null;
                    const m = data.matches[n]?.[0];
                    const dep = Number(x.deposit || 0) > 0;
                    const voucher = (x.custom_fields as Row)?.voucher as Row | undefined;
                    return (
                      <tr key={n}>
                        <td>{fmtDate(x.date)}</td>
                        <td>{String(x.description ?? "")}{sug && tab === "review" && <div className="small" style={{ color: "var(--green)" }}>Rule: {String(sug.rule_name)}</div>}</td>
                        <td>{tab === "review" ? <LinkControl f={fakeField("party", dep ? "Customer" : "Supplier")} doctype={dep ? "Customer" : "Supplier"} value={partyVal} onChange={(v) => setCat({ ...cat, [n]: { ...c, party: v ? String(v) : null } })} placeholder={dep ? "Customer" : "Vendor"} /> : String(x.party ?? "")}</td>
                        <td>{tab === "review" ? (m && !c.account ? <div className="small"><b>1 match found</b><div className="muted">{String(m.voucher_type)} {String(m.voucher_no)} · {fmtDate(m.posting_date)}</div></div> : <LinkControl f={fakeField("account", "Account")} doctype="Account" linkFilters={{ is_group: "0" }} value={accountVal} onChange={(v) => setCat({ ...cat, [n]: { ...c, account: v ? String(v) : null } })} placeholder="Select category" />) : voucher ? <Link href={docHref(String(voucher.doctype), String(voucher.name))}>{String(voucher.doctype)} {String(voucher.name)}</Link> : <Pill s={String(x.status)} />}</td>
                        <td className="r">{Number(x.withdrawal) ? money(x.withdrawal) : ""}</td>
                        <td className="r">{Number(x.deposit) ? money(x.deposit) : ""}</td>
                        <td className="r">
                          {tab === "review" ? (
                            <div className="row-flex" style={{ gap: 6, justifyContent: "flex-end" }}>
                              {m && !c.account ? <button className="btn sm primary" disabled={busy === n} onClick={() => act({ action: "match", name: n, voucher_type: m.voucher_type, voucher_no: m.voucher_no }, "Matched")}>Match</button>
                                : <button className="btn sm primary" disabled={busy === n || !accountVal} onClick={() => act({ action: "categorize", name: n, account: accountVal, party: partyVal, party_type: dep ? "Customer" : "Supplier" }, "Added to your books")}>Add</button>}
                              <Menu label={<ChevronDown size={14} />} className="icon-btn" align="right">
                                {(close) => <>
                                  <button className="menu-item" onClick={() => { close(); act({ action: "exclude", name: n }, "Excluded"); }}>Exclude</button>
                                  <Link className="menu-item" href={`/app/bank-rules?new=1&desc=${enc(String(x.description ?? ""))}&type=${dep ? "Deposit" : "Withdrawal"}`} onClick={close}>Create rule from this</Link>
                                  <Link className="menu-item" href={dep ? `/app/payment-entry/new?kind=receive` : `/app/purchase-invoice/new?kind=expense`} onClick={close}>{dep ? "Record as payment" : "Record as expense"}</Link>
                                </>}
                              </Menu>
                            </div>
                          ) : <button className="btn sm" disabled={busy === n} onClick={() => act({ action: "undo", name: n }, "Moved back to review")}>Undo</button>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {upload && <UploadTxns accounts={data.accounts.map((a) => String(a.name))} initial={cur} onClose={() => setUpload(false)} onDone={(acct) => { setUpload(false); go({ account: acct, tab: "review" }); reload(); }} />}
    </div>
  );
}

function parseCsv(text: string): string[][] {
  const out: string[][] = []; let row: string[] = []; let cell = ""; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true; else if (ch === ",") { row.push(cell); cell = ""; } else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); out.push(row); row = []; cell = ""; } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out.filter((r) => r.some((c) => c.trim()));
}
function toIso(s: string) {
  const t = s.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`; }
  const d = new Date(t); return isNaN(+d) ? "" : d.toISOString().slice(0, 10);
}
const cents = (s: string) => Math.round(parseFloat(String(s).replace(/[$,\s]/g, "").replace(/^\((.*)\)$/, "-$1")) * 100) || 0;

function UploadTxns({ accounts, initial, onClose, onDone }: { accounts: string[]; initial: string; onClose: () => void; onDone: (acct: string) => void }) {
  const [acct, setAcct] = useState(initial || accounts[0] || "");
  const [grid, setGrid] = useState<string[][]>([]);
  const [map, setMap] = useState({ date: 0, desc: 1, amount: 2, debit: -1, credit: -1 });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const head = grid[0] ?? [];
  const body = grid.slice(1);
  const onFile = async (f: File) => {
    const g = parseCsv(await f.text());
    setGrid(g);
    const h = (g[0] ?? []).map((x) => x.toLowerCase());
    const find = (...ks: string[]) => h.findIndex((x) => ks.some((k) => x.includes(k)));
    setMap({ date: Math.max(find("date"), 0), desc: Math.max(find("description", "payee", "memo", "name"), 1), amount: find("amount"), debit: find("debit", "withdrawal", "spent"), credit: find("credit", "deposit", "received") });
  };
  const rows = body.map((r) => ({ date: toIso(r[map.date] ?? ""), description: r[map.desc] ?? "", amount: map.amount >= 0 ? cents(r[map.amount] ?? "") : cents(r[map.credit] ?? "0") - Math.abs(cents(r[map.debit] ?? "0")) })).filter((r) => r.date && r.amount);
  const submit = async () => {
    setBusy(true); setErr(null);
    try { const r = await api<{ created: number }>("/api/accounting/banking", { method: "POST", json: { action: "import", account: acct, rows } }); toast(`${r.created} transactions imported`); onDone(acct); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const sel = (k: keyof typeof map, label: string, optional = false) => (
    <div><label className="label">{label}</label><select className="select" value={map[k]} onChange={(e) => setMap({ ...map, [k]: Number(e.target.value) })}>{optional && <option value={-1}>—</option>}{head.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}</select></div>
  );
  return (
    <Modal title="Upload bank transactions" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><span className="spacer" /><button className="btn primary" disabled={!rows.length || !acct || busy} onClick={submit}>{busy ? "Importing…" : `Import ${rows.length} transactions`}</button></>}>
      <ErrorBox error={err} />
      <label className="label" htmlFor="up-acct">Bank account</label>
      <select id="up-acct" className="select" value={acct} onChange={(e) => setAcct(e.target.value)}>{accounts.map((a) => <option key={a}>{a}</option>)}</select>
      <div className="dropzone" style={{ marginTop: 14 }} onClick={() => file.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}>
        <Upload size={20} /><div><b>Drag and drop or select a CSV file</b></div><div className="small muted">Columns: date, description, amount (or separate debit/credit)</div>
        <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      </div>
      {head.length > 0 && <>
        <div className="grid c3" style={{ marginTop: 14 }}>{sel("date", "Date")}{sel("desc", "Description")}{sel("amount", "Amount (+/-)", true)}{map.amount < 0 && sel("debit", "Money out", true)}{map.amount < 0 && sel("credit", "Money in", true)}</div>
        <div className="small muted" style={{ marginTop: 10 }}>Preview ({rows.length} rows)</div>
        <table className="tbl" style={{ marginTop: 6 }}><tbody>{rows.slice(0, 5).map((r, i) => <tr key={i}><td>{r.date}</td><td>{r.description}</td><td className="r">{money(r.amount)}</td></tr>)}</tbody></table>
      </>}
    </Modal>
  );
}

// ---------- Bank rules ----------
export function BankRules() {
  const sp = useSearchParams();
  const toast = useToast();
  const { data, error, reload } = useApi<{ rows: Row[] }>("/api/doc/bank-transaction-rule?limit=200&sort=priority&dir=asc");
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<string | "new" | null>(sp.get("new") ? "new" : null);
  const rows = (data?.rows ?? []).filter((r) => !q || String(r.rule_name ?? "").toLowerCase().includes(q.toLowerCase()));
  const move = async (i: number, d: number) => {
    const a = rows[i], b = rows[i + d];
    if (!a || !b) return;
    await Promise.all([api(`/api/doc/bank-transaction-rule/${enc(String(a.name))}`, { method: "PATCH", json: { priority: b.priority ?? i + d + 1 } }), api(`/api/doc/bank-transaction-rule/${enc(String(b.name))}`, { method: "PATCH", json: { priority: a.priority ?? i + 1 } })]);
    reload();
  };
  return (
    <div className="page wide">
      <div className="tabs" role="tablist" style={{ marginBottom: 18 }}>
        <Link className="tab" href="/app/accounting">Overview</Link><Link className="tab" href="/app/banking">Banking</Link><span className="tab" aria-selected="true">Rules</span><Link className="tab" href="/app/reconcile">Reconcile</Link>
      </div>
      <div className="page-head"><h1>Rules</h1><div className="head-actions"><button className="btn primary" onClick={() => setEdit("new")}><Plus size={15} /> New rule</button></div></div>
      <div className="alert info"><Info size={16} /><div><b>You can only apply one rule per transaction.</b> Reorder rules to change priority — the highest-priority match is suggested first on the Banking page.</div></div>
      <div className="list-toolbar"><div style={{ position: "relative", width: 300 }}><Search size={14} style={{ position: "absolute", left: 10, top: 11, color: "var(--muted)" }} /><input className="input" style={{ paddingLeft: 30 }} placeholder="Search by rule name" aria-label="Search rules" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
      <ErrorBox error={error} />
      {!data ? <Loading rows={5} /> : rows.length === 0 ? <Empty title="No rules yet" text="Rules categorize bank transactions automatically." /> : (
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th style={{ width: 60 }}>No.</th><th>Rule name</th><th>Applies to</th><th>Settings</th><th>Classify as</th><th className="r">Actions</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={String(r.name)}>
                <td><div className="row-flex" style={{ gap: 2 }}>{i + 1}<button className="icon-btn" aria-label="Move up" onClick={() => move(i, -1)}><ArrowUp size={13} /></button><button className="icon-btn" aria-label="Move down" onClick={() => move(i, 1)}><ArrowDown size={13} /></button></div></td>
                <td><b>{String(r.rule_name)}</b><div className="small muted">{String(r.rule_description ?? "")}</div></td>
                <td>{String(r.transaction_type ?? "Any")}{r.min_amount || r.max_amount ? <span className="small muted"> · {money(r.min_amount ?? 0)}–{r.max_amount ? money(r.max_amount) : "any"}</span> : null}</td>
                <td>{r.account ? <>Set category to &ldquo;{shortName(String(r.account))}&rdquo;</> : "—"}{r.party ? <>, payee &ldquo;{String(r.party)}&rdquo;</> : null}</td>
                <td>{String(r.classify_as ?? "")}</td>
                <td className="r"><button className="btn sm" onClick={() => setEdit(String(r.name))}>Edit</button>
                  <Menu label={<ChevronDown size={14} />} className="icon-btn" align="right">{(close) => <button className="menu-item" onClick={async () => { close(); if (!confirm("Delete this rule?")) return; await api(`/api/doc/bank-transaction-rule/${enc(String(r.name))}`, { method: "DELETE" }); toast("Rule deleted"); reload(); }}>Delete</button>}</Menu>
                </td>
              </tr>))}
            </tbody>
          </table>
        </div>
      )}
      {edit && <RuleDrawer name={edit === "new" ? null : edit} seed={{ desc: sp.get("desc") ?? "", type: sp.get("type") ?? "Any" }} count={rows.length} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); toast("Rule saved"); }} />}
    </div>
  );
}

function RuleDrawer({ name, seed, count, onClose, onSaved }: { name: string | null; seed: { desc: string; type: string }; count: number; onClose: () => void; onSaved: () => void }) {
  const me = useApi<{ companies: { name: string }[] }>("/api/me");
  const [doc, setDoc] = useState<Row>({ rule_name: "", transaction_type: seed.type || "Any", classify_as: "Bank Entry", priority: count + 1, bank_entry_type: "Single Account" });
  const [conds, setConds] = useState<{ check: string; value: string }[]>(seed.desc ? [{ check: "Contains", value: seed.desc }] : [{ check: "Contains", value: "" }]);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!name) return;
    api<{ doc: Row; children: Record<string, Row[]> }>(`/api/doc/bank-transaction-rule/${enc(name)}`).then((r) => { setDoc(r.doc); setConds((r.children.description_rules ?? []).map((c) => ({ check: String(c.check), value: String(c.value) }))); }).catch((e) => setErr(e.message));
  }, [name]);
  const set = (k: string, v: unknown) => setDoc((d) => ({ ...d, [k]: v }));
  const save = async () => {
    setErr(null);
    if (!String(doc.rule_name ?? "").trim()) return setErr("Give the rule a name.");
    if (!conds.some((c) => c.value.trim())) return setErr("Add at least one description condition.");
    if (!doc.account) return setErr("Choose the category account to assign.");
    const body = { ...doc, company: doc.company ?? me.data?.companies?.[0]?.name, description_rules: conds.filter((c) => c.value.trim()) };
    try { if (name) await api(`/api/doc/bank-transaction-rule/${enc(name)}`, { method: "PATCH", json: body }); else await api(`/api/doc/bank-transaction-rule`, { method: "POST", json: body }); onSaved(); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <Drawer title={name ? "Edit rule" : "Create rule"} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><span className="spacer" /><button className="btn primary" onClick={save}>Save</button></>}>
      <ErrorBox error={err} />
      <label className="label" htmlFor="r-name">Rule name *</label><input id="r-name" className="input" value={String(doc.rule_name ?? "")} onChange={(e) => set("rule_name", e.target.value)} />
      <div className="grid c2" style={{ marginTop: 12 }}>
        <div><label className="label" htmlFor="r-type">Apply to transactions that are</label><select id="r-type" className="select" value={String(doc.transaction_type ?? "Any")} onChange={(e) => set("transaction_type", e.target.value)}><option>Any</option><option>Withdrawal</option><option>Deposit</option></select></div>
        <div><label className="label" htmlFor="r-cls">Book as</label><select id="r-cls" className="select" value={String(doc.classify_as ?? "Bank Entry")} onChange={(e) => set("classify_as", e.target.value)}><option>Bank Entry</option><option>Payment Entry</option><option>Transfer</option></select></div>
      </div>
      <h4 className="card-title" style={{ margin: "18px 0 8px" }}>When the description</h4>
      {conds.map((c, i) => (
        <div key={i} className="row-flex" style={{ gap: 6, marginBottom: 6 }}>
          <select className="select" style={{ width: 140 }} aria-label="Condition" value={c.check} onChange={(e) => setConds(conds.map((x, j) => j === i ? { ...x, check: e.target.value } : x))}><option>Contains</option><option>Starts With</option><option>Ends With</option><option>Regex</option></select>
          <input className="input" aria-label="Value" value={c.value} onChange={(e) => setConds(conds.map((x, j) => j === i ? { ...x, value: e.target.value } : x))} />
          <button className="icon-btn" aria-label="Remove condition" onClick={() => setConds(conds.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
        </div>
      ))}
      <button className="btn sm ghost" onClick={() => setConds([...conds, { check: "Contains", value: "" }])}><Plus size={13} /> Add a condition</button>
      <div className="grid c2" style={{ marginTop: 12 }}>
        <div><label className="label">Amount at least</label><CurrencyInput value={doc.min_amount ?? null} onChange={(c) => set("min_amount", c)} /></div>
        <div><label className="label">Amount at most</label><CurrencyInput value={doc.max_amount ?? null} onChange={(c) => set("max_amount", c)} /></div>
      </div>
      <h4 className="card-title" style={{ margin: "18px 0 8px" }}>Then assign</h4>
      <label className="label">Category *</label>
      <LinkControl f={fakeField("account", "Account")} doctype="Account" linkFilters={{ is_group: "0" }} value={doc.account} onChange={(v) => set("account", v)} placeholder="Select category" />
      <div className="grid c2" style={{ marginTop: 12 }}>
        <div><label className="label">Payee type</label><select className="select" value={String(doc.party_type ?? "")} onChange={(e) => { set("party_type", e.target.value || null); set("party", null); }}><option value="">None</option><option>Supplier</option><option>Customer</option></select></div>
        <div><label className="label">Payee</label>{doc.party_type ? <LinkControl f={fakeField("party", String(doc.party_type))} doctype={String(doc.party_type)} value={doc.party} onChange={(v) => set("party", v)} /> : <input className="input" disabled placeholder="—" />}</div>
      </div>
      <label className="label" style={{ marginTop: 12 }}>Memo</label><textarea className="textarea" rows={2} value={String(doc.rule_description ?? "")} onChange={(e) => set("rule_description", e.target.value)} />
    </Drawer>
  );
}

// ---------- Reconcile ----------
export function Reconcile() {
  const sp = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const account = sp.get("account") ?? "";
  const [ending, setEnding] = useState<number | null>(null);
  const [date, setDate] = useState(today());
  const [started, setStarted] = useState(false);
  const [svc, setSvc] = useState<{ date: string; amount: number | null; account: string | null }>({ date: today(), amount: null, account: null });
  const [intr, setIntr] = useState<{ date: string; amount: number | null; account: string | null }>({ date: today(), amount: null, account: null });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [err, setErr] = useState<string | null>(null);
  const list = useApi<{ accounts: Row[] }>("/api/accounting/reconcile");
  const { data, reload } = useApi<{ beginning: number; open: Row[]; last: Row | null }>(account ? `/api/accounting/reconcile?account=${enc(account)}&ending=${date}` : null);
  const key = (r: Row) => `${r.voucher_type}|${r.voucher_no}`;
  const clearedNow = (data?.open ?? []).filter((r) => picked.has(key(r))).reduce((s, r) => s + Number(r.debit) - Number(r.credit), 0);
  const cleared = (data?.beginning ?? 0) + clearedNow;
  const diff = (ending ?? 0) - cleared;

  const start = async () => {
    setErr(null);
    if (!account) return setErr("Choose an account.");
    if (ending === null) return setErr("Enter the statement ending balance.");
    try {
      // Service charge / interest are booked as Journal Entries first so they can be cleared.
      for (const [x, sign] of [[svc, -1], [intr, 1]] as const) {
        if (!x.amount) continue;
        if (!x.account) return setErr(sign < 0 ? "Choose an expense account for the service charge." : "Choose an income account for interest earned.");
        await api("/api/doc/journal-entry", { method: "POST", json: { voucher_type: "Bank Entry", posting_date: x.date, user_remark: sign < 0 ? "Service charge" : "Interest earned", _submit: 1,
          accounts: sign < 0 ? [{ account: x.account, debit_in_account_currency: x.amount, credit_in_account_currency: 0 }, { account, debit_in_account_currency: 0, credit_in_account_currency: x.amount }] : [{ account, debit_in_account_currency: x.amount, credit_in_account_currency: 0 }, { account: x.account, debit_in_account_currency: 0, credit_in_account_currency: x.amount }] } });
      }
      setStarted(true); reload();
    } catch (e) { setErr((e as Error).message); }
  };
  const finish = async () => {
    if (diff !== 0 && !confirm(`The difference is ${money(diff)}. Finish anyway?`)) return;
    const rows = (data?.open ?? []).filter((r) => picked.has(key(r))).map((r) => ({ voucher_type: r.voucher_type, voucher_no: r.voucher_no }));
    try { await api("/api/accounting/reconcile", { method: "POST", json: { account, statement_date: date, ending_balance: ending, cleared: rows } }); toast(`Reconciled ${rows.length} transactions`); invalidate("/api/"); setStarted(false); setPicked(new Set()); reload(); } catch (e) { setErr((e as Error).message); }
  };

  return (
    <div className="page wide">
      <div className="tabs" role="tablist" style={{ marginBottom: 18 }}>
        <Link className="tab" href="/app/accounting">Overview</Link><Link className="tab" href="/app/banking">Banking</Link><Link className="tab" href="/app/bank-rules">Rules</Link><span className="tab" aria-selected="true">Reconcile</span>
      </div>
      <div className="crumbs"><Link href="/app/accounting">Accounting</Link><span>/ Reconcile</span></div>
      <div className="page-head"><h1>Reconcile</h1><div className="head-actions"><Link className="btn ghost" href="/app/chart-of-accounts">Chart of accounts</Link>{account && <Link className="btn ghost" href={`/app/chart-of-accounts/register?account=${enc(account)}`}>Register</Link>}</div></div>
      <ErrorBox error={err} />
      {!started ? (
        <div style={{ maxWidth: 720 }}>
          <h3 className="section-q">Which account do you want to reconcile?</h3>
          <label className="label" htmlFor="rc-acct">Account</label>
          <select id="rc-acct" className="select" style={{ maxWidth: 340 }} value={account} onChange={(e) => router.replace(`/app/reconcile?account=${enc(e.target.value)}`)}>
            <option value="">Choose an account</option>{(list.data?.accounts ?? []).map((a) => <option key={String(a.name)} value={String(a.name)}>{String(a.name)}</option>)}
          </select>
          {data?.last && <div className="small muted" style={{ marginTop: 6 }}>Last statement ending date {fmtDate((data.last as Row).statement_date)}</div>}
          <h3 className="section-q">Add the following information</h3>
          <div className="grid c3" style={{ alignItems: "end" }}>
            <div><div className="label">Beginning balance</div><div style={{ padding: "8px 0", fontWeight: 600 }}>{money(data?.beginning ?? 0)}</div></div>
            <div><label className="label" htmlFor="rc-end">Statement ending balance *</label><CurrencyInput id="rc-end" value={ending} onChange={setEnding} placeholder="0.00" /></div>
            <div><label className="label" htmlFor="rc-date">Statement ending date *</label><input id="rc-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          </div>
          <h3 className="section-q">Enter the service charge or interest earned, if necessary</h3>
          {[["Service charge", "Expense account", svc, setSvc], ["Interest earned", "Income account", intr, setIntr]].map(([l, al, v, setV]) => {
            const val = v as typeof svc; const sv = setV as typeof setSvc;
            return (
              <div key={String(l)} className="grid c3" style={{ marginBottom: 10 }}>
                <div><label className="label">Date</label><input type="date" className="input" value={val.date} onChange={(e) => sv({ ...val, date: e.target.value })} /></div>
                <div><label className="label">{String(l)}</label><CurrencyInput value={val.amount} onChange={(c) => sv({ ...val, amount: c })} placeholder="0.00" /></div>
                <div><label className="label">{String(al)}</label><LinkControl f={fakeField("account", "Account")} doctype="Account" linkFilters={{ is_group: "0" }} value={val.account} onChange={(x) => sv({ ...val, account: x ? String(x) : null })} placeholder="Account" /></div>
              </div>
            );
          })}
          <button className="btn primary" style={{ marginTop: 10 }} onClick={start}>Start reconciling</button>
        </div>
      ) : (
        <>
          <div className="recon-bar">
            <div><div className="v">{money(ending)}</div><div className="l">Statement ending balance</div></div>
            <div><div className="v">{money(cleared)}</div><div className="l">Cleared balance</div></div>
            <div><div className="v" style={{ color: diff === 0 ? "var(--green)" : "var(--red)" }}>{money(diff)}</div><div className="l">Difference</div></div>
            <span className="spacer" />
            <button className="btn" onClick={() => setStarted(false)}>Edit info</button>
            <button className="btn primary" onClick={finish}>{diff === 0 ? <><Check size={15} /> Finish now</> : "Finish now"}</button>
          </div>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Date</th><th>Type</th><th>Ref no.</th><th>Payee</th><th>Memo</th><th className="r">Payment</th><th className="r">Deposit</th><th style={{ width: 40 }}><input type="checkbox" aria-label="Clear all" checked={!!data?.open.length && picked.size === data.open.length} onChange={(e) => setPicked(e.target.checked ? new Set((data?.open ?? []).map(key)) : new Set())} /></th></tr></thead>
              <tbody>{(data?.open ?? []).map((r) => (
                <tr key={key(r) + String(r.posting_date)} className="clickable" onClick={() => { const s = new Set(picked); if (s.has(key(r))) s.delete(key(r)); else s.add(key(r)); setPicked(s); }}>
                  <td>{fmtDate(r.posting_date)}</td><td>{String(r.voucher_type)}</td><td>{String(r.voucher_no)}</td><td>{String(r.party ?? "")}</td><td className="small muted">{String(r.remarks ?? "")}</td>
                  <td className="r">{Number(r.credit) ? money(r.credit) : ""}</td><td className="r">{Number(r.debit) ? money(r.debit) : ""}</td>
                  <td><input type="checkbox" aria-label={`Clear ${r.voucher_no}`} checked={picked.has(key(r))} readOnly /></td>
                </tr>))}
              </tbody>
            </table>
            {data && data.open.length === 0 && <Empty title="Nothing to reconcile" text="Every transaction up to this date is already cleared." />}
          </div>
        </>
      )}
    </div>
  );
}
