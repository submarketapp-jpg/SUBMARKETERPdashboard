// lib/client.ts — browser-side helpers: typed fetch against this app's own
// /api routes (x-workspace header on every call) + money formatting.
// All money in the system is integer cents; the UI divides by 100.
export async function api<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...opts,
    headers: {
      "content-type": "application/json",
      "x-workspace": "submarket",
      ...(opts.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export function money(cents: unknown): string {
  const n = Number(cents ?? 0);
  if (!Number.isFinite(n)) return "$0.00";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n / 100);
}

export function num(n: unknown): string {
  return new Intl.NumberFormat("en-US").format(Number(n ?? 0));
}

export function docStatusBadge(docstatus: number): { label: string; cls: string } {
  if (docstatus === 1) return { label: "Submitted", cls: "submitted" };
  if (docstatus === 2) return { label: "Cancelled", cls: "cancelled" };
  return { label: "Draft", cls: "draft" };
}

export function displayValue(fieldtype: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (fieldtype === "Currency") return money(value);
  if (fieldtype === "Check") return value ? "Yes" : "No";
  if (fieldtype === "Date" || fieldtype === "Datetime") return String(value).slice(0, 10);
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

// evalCondition — the sandboxed evaluator for Frappe `depends_on`,
// `mandatory_depends_on`, `read_only_depends_on` and app_docaction
// `condition_expr`. No Function/eval: a small recursive-descent parser
// over literals, doc.field refs, comparisons and && / || / ! / in.
// A bare fieldname means "truthy" (Frappe's own depends_on shorthand:
// depends_on "customer" shows the field when customer is set).
// Returns true when the expression is empty or unparseable-but-truthy is
// ambiguous — unparseable expressions are treated as TRUE so a bad
// expression never hides a field the user must fill in; the expression
// itself is shown in the form's behavior note.
export function evalCondition(expr: string | null | undefined, doc: Record<string, unknown>): boolean {
  if (expr === null || expr === undefined) return true;
  let s = String(expr).trim();
  if (s === "") return true;
  if (s.startsWith("eval:")) s = s.slice(5).trim();
  // Bare fieldname or doc.fieldname -> truthiness of that field.
  if (/^(doc\.)?[A-Za-z_][A-Za-z0-9_]*$/.test(s)) {
    const name = s.replace(/^doc\./, "");
    return truthy(doc[name]);
  }
  try {
    const toks = tokenize(s);
    let i = 0;
    const peek = () => toks[i];
    const next = () => toks[i++];
    const parseExpr = (): unknown => parseOr();
    const parseOr = (): unknown => {
      let v = parseAnd();
      while (peek()?.type === "op" && peek()?.value === "||") { next(); v = truthy(v) || truthy(parseAnd()); }
      return v;
    };
    const parseAnd = (): unknown => {
      let v = parseNot();
      while (peek()?.type === "op" && peek()?.value === "&&") { next(); v = truthy(v) && truthy(parseNot()); }
      return v;
    };
    const parseNot = (): unknown => {
      if (peek()?.type === "op" && peek()?.value === "!") { next(); return !truthy(parseNot()); }
      return parseCmp();
    };
    const parseCmp = (): unknown => {
      let v = parseTerm();
      for (;;) {
        const t = peek();
        if (!t || t.type !== "op" || !["==", "!=", "===", "!==", ">", "<", ">=", "<=", "in", "not in"].includes(t.value)) return v;
        next();
        const r = parseTerm();
        if (t.value === "==" || t.value === "===") v = looseEq(v, r);
        else if (t.value === "!=" || t.value === "!==") v = !looseEq(v, r);
        else if (t.value === ">") v = numCmp(v, r) > 0;
        else if (t.value === "<") v = numCmp(v, r) < 0;
        else if (t.value === ">=") v = numCmp(v, r) >= 0;
        else if (t.value === "<=") v = numCmp(v, r) <= 0;
        else if (t.value === "in") v = Array.isArray(r) ? r.includes(v as never) : String(r).includes(String(v));
        else if (t.value === "not in") v = Array.isArray(r) ? !r.includes(v as never) : !String(r).includes(String(v));
      }
    };
    const parseTerm = (): unknown => {
      const t = next();
      if (!t) throw new Error("unexpected end");
      if (t.type === "num") return Number(t.value);
      if (t.type === "str") return t.value;
      if (t.type === "bool") return t.value === "true";
      if (t.type === "null") return null;
      if (t.type === "field") {
        const name = t.value.replace(/^doc\./, "");
        return doc[name];
      }
      if (t.type === "lparen") {
        const v = parseExpr();
        if (next()?.type !== "rparen") throw new Error("missing )");
        return v;
      }
      if (t.type === "lbrack") {
        const arr: unknown[] = [];
        while (peek()?.type !== "rbrack") {
          arr.push(parseExpr());
          if (peek()?.type === "comma") next();
          else break;
        }
        if (next()?.type !== "rbrack") throw new Error("missing ]");
        return arr;
      }
      throw new Error(`unexpected ${t.type}`);
    };
    const result = parseExpr();
    if (i < toks.length) throw new Error("trailing tokens");
    return truthy(result);
  } catch {
    return true;
  }
}

function truthy(v: unknown): boolean {
  if (v === null || v === undefined || v === "" || v === false) return false;
  if (typeof v === "number") return v !== 0;
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

function looseEq(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  return String(a) === String(b);
}

function numCmp(a: unknown, b: unknown): number {
  const x = Number(a);
  const y = Number(b);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return String(a).localeCompare(String(b));
  return x - y;
}

type Tok = { type: string; value: string };

function tokenize(s: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "(") { toks.push({ type: "lparen", value: c }); i++; continue; }
    if (c === ")") { toks.push({ type: "rparen", value: c }); i++; continue; }
    if (c === "[") { toks.push({ type: "lbrack", value: c }); i++; continue; }
    if (c === "]") { toks.push({ type: "rbrack", value: c }); i++; continue; }
    if (c === ",") { toks.push({ type: "comma", value: c }); i++; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1;
      let out = "";
      while (j < s.length && s[j] !== c) {
        if (s[j] === "\\" && j + 1 < s.length) { out += s[j + 1]; j += 2; continue; }
        out += s[j]; j++;
      }
      toks.push({ type: "str", value: out });
      i = j + 1;
      continue;
    }
    const op3 = s.slice(i, i + 3);
    if (op3 === "===" || op3 === "!==") { toks.push({ type: "op", value: op3 }); i += 3; continue; }
    const op2 = s.slice(i, i + 2);
    if (["==", "!=", ">=", "<=", "&&", "||"].includes(op2)) { toks.push({ type: "op", value: op2 }); i += 2; continue; }
    if (["not in"].includes(s.slice(i, i + 6)) && /\s/.test(s[i + 3] ?? "")) { toks.push({ type: "op", value: "not in" }); i += 6; continue; }
    if (["in"].includes(s.slice(i, i + 2)) && !/[A-Za-z0-9_]/.test(s[i + 2] ?? "")) { toks.push({ type: "op", value: "in" }); i += 2; continue; }
    if ([">", "<", "!"].includes(c)) { toks.push({ type: "op", value: c }); i++; continue; }
    const m = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(s.slice(i));
    if (m) {
      const w = m[0];
      if (w === "true" || w === "false") toks.push({ type: "bool", value: w });
      else if (w === "null" || w === "None") toks.push({ type: "null", value: w });
      else if (w === "and") toks.push({ type: "op", value: "&&" });
      else if (w === "or") toks.push({ type: "op", value: "||" });
      else if (w === "not") toks.push({ type: "op", value: "!" });
      else toks.push({ type: "field", value: w });
      i += w.length;
      continue;
    }
    const n = /^-?\d+(\.\d+)?/.exec(s.slice(i));
    if (n) { toks.push({ type: "num", value: n[0] }); i += n[0].length; continue; }
    throw new Error(`cannot tokenize at ${i}`);
  }
  return toks;
}
