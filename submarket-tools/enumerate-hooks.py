#!/usr/bin/env python3
"""Enumerate Frappe hooks + controller methods from the 8 source repos.
Re-clones sparse (blob:none) if the clones are gone, then parses:
  - <app>/hooks.py            (doc_events, scheduler_events, fixtures, ...)
  - <app>/**/doctype/*/*.py  (validate/on_submit/on_cancel/before_save/after_insert/
                               on_update/on_trash + @frappe.whitelist() methods)
  - <app>/**/workspace/*.json + <app>/**/page/* (sidebar/workspace definitions)
Output: lib/hooks-data.json — per DocType, the hooks that actually exist in
source with file + line, plus whitelisted methods the UI may call.
A DocType with no controller hooks gets an explicit empty record — "no hooks
found in source" is a fact, not a gap claim.
"""
import ast, json, os, re, subprocess, sys

# Tolerant doc_events evaluator (build_behavior.py): tuple keys,
# tuple(...) calls, module constants like CHILD_ROW_MOVE_GATE.
# The literal_eval here silently dropped ALL of erpnext + lms doc_events.
sys.path.insert(0, os.path.expanduser("~/workspace/frappe-schema"))
from build_behavior import parse_hooks_py as _tolerant_doc_events

REPOS = {
    "erpnext": "https://github.com/frappe/erpnext",
    "frappe": "https://github.com/frappe/frappe",
    "hrms": "https://github.com/frappe/hrms",
    "lms": "https://github.com/frappe/lms",
    "insights": "https://github.com/frappe/insights",
    "helpdesk": "https://github.com/frappe/helpdesk",
    "lending": "https://github.com/frappe/lending",
    "crm": "https://github.com/frappe/crm",
}
BASE = os.path.expanduser("~/workspace/frappe-repos")
OUT = os.path.expanduser("~/workspace/submarket-ops/lib/hooks-data.json")
DOCTYPES = {d["name"] for d in json.load(open(os.path.expanduser("~/workspace/frappe-schema/doctypes.json")))}

def run(cmd, cwd=None):
    r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if r.returncode != 0:
        print("FAILED:", " ".join(cmd), r.stderr[:500])
    return r

def clone_all():
    os.makedirs(BASE, exist_ok=True)
    for app, url in REPOS.items():
        dest = os.path.join(BASE, app)
        if os.path.isdir(os.path.join(dest, ".git")):
            print(app, "exists, fetching")
            run(["git", "-C", dest, "fetch", "--depth", "1", "origin", "develop"])
        else:
            print("cloning", app)
            run(["git", "clone", "--filter=blob:none", "--no-checkout", "--depth", "1",
                 "--branch", "develop", url, dest])
        # Sparse patterns are (re)applied for EVERY repo on every run.
        # The first pass applied them only to the last repo in the dict
        # (crm) because the set/checkout sat outside the loop.
        # '**' matches across directories, so nested module paths are covered.
        run(["git", "-C", dest, "sparse-checkout", "set", "--no-cone",
             "**/hooks.py", "**/doctype/*/*.py", "**/doctype/*/*.js",
             "**/workspace/**/*.json", "**/page/**"])
        run(["git", "-C", dest, "checkout", "develop"])

EVENTS = {"validate", "before_save", "after_insert", "on_update", "on_submit",
          "on_cancel", "on_trash", "before_submit", "before_cancel",
          "before_insert", "after_save", "onload"}

def parse_controller(path, doctype):
    """Return {event: line} + [whitelisted methods] for one controller .py.
    Only the DocType's own controller file is parsed — test files, mapper.py
    and utils in the same directory are NOT the controller and their
    methods are not lifecycle hooks."""
    try:
        tree = ast.parse(open(path).read())
    except Exception:
        return {}, []
    hooks, methods = {}, []
    for node in ast.walk(tree):
        if isinstance(node, ast.FunctionDef):
            if node.name in EVENTS:
                hooks[node.name] = node.lineno
            for dec in node.decorator_list:
                s = ast.unparse(dec) if hasattr(ast, "unparse") else ""
                if "whitelist" in s:
                    methods.append({"method": node.name, "line": node.lineno})
    return hooks, methods

def pick_controller(files):
    """The controller file for a doctype directory: <slug>.py when it exists,
    else the non-test .py file with the most lifecycle hooks. Returns the
    path or None."""
    cands = [f for f in files if f.endswith(".py") and not os.path.basename(f).startswith("test_")]
    if not cands:
        return None
    slug = os.path.basename(os.path.dirname(cands[0]))
    for f in cands:
        if os.path.basename(f) == f"{slug}.py":
            return f
    best, best_n = None, -1
    for f in cands:
        h, _ = parse_controller(f, slug)
        if len(h) > best_n:
            best, best_n = f, len(h)
    return best

def parse_hooks_py(path, app):
    """Return doc_events {doctype: {event: ...}} + scheduler + other top-level hooks."""
    out = {"doc_events": _tolerant_doc_events(path), "scheduler": [], "other": []}
    try:
        tree = ast.parse(open(path).read())
    except Exception:
        return out
    for node in tree.body:
        if not isinstance(node, ast.Assign):
            continue
        name = getattr(node.targets[0], "id", "")
        try:
            val = ast.literal_eval(node.value)
        except Exception:
            continue
        if name == "scheduler_events":
            out["scheduler"] = val if isinstance(val, dict) else []
        elif name != "doc_events" and isinstance(val, (list, dict)):
            out["other"].append(name)
    return out

def sanitize(obj):
    """JSON keys must be strings; some hooks.py files key doc_events by a
    tuple of doctypes. Flatten those to 'A+B' so the dump never dies."""
    if isinstance(obj, dict):
        out = {}
        for k, v in obj.items():
            if isinstance(k, tuple):
                k = "+".join(str(x) for x in k)
            elif not isinstance(k, str):
                k = str(k)
            out[k] = sanitize(v)
        return out
    if isinstance(obj, list):
        return [sanitize(x) for x in obj]
    if isinstance(obj, tuple):
        return [sanitize(x) for x in obj]
    return obj

def main():
    clone_all()
    # slug -> DocType name, built once (the per-file scan was O(files x 1320))
    slug_map = {}
    for d in DOCTYPES:
        slug_map.setdefault(re.sub(r"[^a-z0-9_]", "_", d.lower()), d)
    data = {"apps": {}, "doctypes": {}, "sidebars": [], "workspaces": []}
    doctype_dirs: dict[str, list[str]] = {}
    for app in REPOS:
        root = os.path.join(BASE, app)
        app_hooks = {"doc_events": {}, "scheduler": [], "other": []}
        for dirpath, _, files in os.walk(root):
            if ".git" in dirpath:
                continue
            for fn in files:
                p = os.path.join(dirpath, fn)
                rel = os.path.relpath(p, root)
                if fn == "hooks.py" and rel.count("/") <= 2:
                    h = parse_hooks_py(p, app)
                    app_hooks["doc_events"].update(h["doc_events"])
                    app_hooks["scheduler"] = h["scheduler"] or app_hooks["scheduler"]
                    app_hooks["other"] += h["other"]
                elif fn.endswith(".py") and "/doctype/" in rel:
                    # .../<app>/<module>/doctype/<slug>/<file>.py — collect
                    # the directory; the controller is picked after the walk
                    # (<slug>.py, else the file with the most hooks).
                    m = re.search(r"/doctype/([^/]+)/([^/]+)\.py$", rel)
                    if not m:
                        continue
                    slug = m.group(1)
                    dt = slug_map.get(slug)
                    if not dt:
                        continue
                    doctype_dirs.setdefault(dt, []).append(p)
                elif fn.endswith(".json") and "/workspace/" in rel:
                    try:
                        w = json.load(open(p))
                        data["workspaces"].append({"app": app, "path": rel, "name": w.get("name"), "label": w.get("label")})
                    except Exception:
                        pass
        data["apps"][app] = app_hooks
    # Parse exactly one controller per DocType directory.
    for dt, files in doctype_dirs.items():
        ctrl = pick_controller(files)
        if not ctrl:
            continue
        app = os.path.relpath(ctrl, BASE).split(os.sep)[0]
        rel = os.path.relpath(ctrl, os.path.join(BASE, app))
        hooks, methods = parse_controller(ctrl, dt)
        if hooks or methods:
            rec = data["doctypes"].setdefault(dt, {"controller": f"{app}/{rel}", "hooks": {}, "methods": []})
            rec["hooks"].update(hooks)
            rec["methods"].extend(methods)
    # every DocType gets a record, even if empty
    for dt in sorted(DOCTYPES):
        data["doctypes"].setdefault(dt, {"controller": None, "hooks": {}, "methods": []})
    data = sanitize(data)
    tmp = OUT + ".tmp"
    json.dump(data, open(tmp, "w"), indent=1)
    os.replace(tmp, OUT)
    n_hooks = sum(len(v["hooks"]) for v in data["doctypes"].values())
    n_methods = sum(len(v["methods"]) for v in data["doctypes"].values())
    n_with = sum(1 for v in data["doctypes"].values() if v["hooks"] or v["methods"])
    print(f"hooks-data.json: {len(data['doctypes'])} DocTypes, {n_with} with controller hooks/methods, "
          f"{n_hooks} lifecycle hooks, {n_methods} whitelisted methods, "
          f"{len(data['workspaces'])} workspaces, doc_events in {sum(len(a['doc_events']) for a in data['apps'].values())} doctypes")

if __name__ == "__main__":
    main()
