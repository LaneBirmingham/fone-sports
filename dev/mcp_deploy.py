"""Deploy Fone Sports to shartifacts through the MCP deploy_app tool (the REST upload needs a
signed-in session), sending the built dist/ plus the Go backend byte-for-byte from disk.

usage: npm run build && python3 dev/mcp_deploy.py [--stage] "note"

--stage builds and starts the new version at /run/<id>/<version>/ without making it live.

The first run creates the app and stores its id in dev/.app_id.local (gitignored). Later runs
deploy an exact file set (no merge), so stale hashed bundles from earlier builds go away."""
import base64, json, os, pathlib, sys, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
ID_FILE = ROOT / "dev" / ".app_id.local"
BINARY = {".png", ".woff2", ".jpg", ".webp", ".gz"}
cfg = json.load(open(os.path.expanduser("~/.claude.json")))["mcpServers"]["shartifacts"]
URL, AUTH = cfg["url"], cfg["headers"]["Authorization"]
sid = None


def rpc(method, params=None, notify=False, _id=[0]):
    global sid
    body = {"jsonrpc": "2.0", "method": method}
    if params is not None:
        body["params"] = params
    if not notify:
        _id[0] += 1
        body["id"] = _id[0]
    h = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream", "Authorization": AUTH}
    if sid:
        h["Mcp-Session-Id"] = sid
    r = urllib.request.urlopen(urllib.request.Request(URL, json.dumps(body).encode(), h), timeout=600)
    sid = r.headers.get("Mcp-Session-Id") or sid
    raw = r.read().decode()
    if notify or not raw.strip():
        return None
    if raw.lstrip().startswith("{"):
        return json.loads(raw)
    for line in raw.splitlines():  # SSE
        if line.startswith("data:"):
            m = json.loads(line[5:].strip())
            if m.get("id") == body.get("id"):
                return m


def call(name, args):
    # The server exposes its operations through one execute tool that runs JavaScript.
    code = "async () => await shartifacts.%s(%s)" % (name, json.dumps(args))
    res = rpc("tools/call", {"name": "execute", "arguments": {"code": code}})
    if "error" in res:
        sys.exit("RPC error: " + json.dumps(res["error"])[:800])
    r = res["result"]
    txt = "".join(c.get("text", "") for c in r.get("content", []) if c.get("type") == "text")
    if r.get("isError"):
        sys.exit("tool error: " + txt[:3000])
    sc = r.get("structuredContent")
    if isinstance(sc, dict) and "result" in sc and len(sc) <= 2:
        sc = sc["result"]
    return sc or json.loads(txt)


def collect():
    # Tests are left out on purpose: they aren't needed to build the server.
    paths = ["shartifacts.json", "go.mod", "go.sum"]
    paths += sorted(str(p.relative_to(ROOT)) for p in (ROOT / "server").glob("*.go") if not p.name.endswith("_test.go"))
    paths += sorted(str(p.relative_to(ROOT)) for p in (ROOT / "dist").rglob("*") if p.is_file() and p.name != ".DS_Store")
    if not any(p.startswith("dist/assets/") and p.endswith(".js") for p in paths):
        sys.exit("dist/ has no bundle: run npm run build first")
    text, binary = {}, {}
    for p in paths:
        if pathlib.Path(p).suffix in BINARY:
            binary[p] = base64.b64encode((ROOT / p).read_bytes()).decode()
        else:
            text[p] = (ROOT / p).read_text()
    return text, binary


stage = "--stage" in sys.argv  # build and start the version, but leave the live one in place
words = [a for a in sys.argv[1:] if a != "--stage"]
note = words[0] if words else "update"
files, binary = collect()
print("sending", len(files) + len(binary), "files,", (sum(map(len, files.values())) + sum(map(len, binary.values()))) // 1024, "KB")
rpc("initialize", {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "fonesports-deploy", "version": "1"}})
rpc("notifications/initialized", notify=True)

app_id = ID_FILE.read_text().strip() if ID_FILE.exists() else ""
if app_id:
    latest = call("get_app", {"id": app_id})["latest"]
    out = call("deploy_app", {"id": app_id, "base_version": latest, "files": files, "binary_files": binary, "note": note, **({"promote": False} if stage else {})})
else:
    out = call("deploy_app", {
        "name": "Fone Sports",
        "label": "fonesports",
        "icon": "🏏",
        "description": "Backyard cricket, bowling and tennis on the big screen, with Android phones as the bat, ball and racket. Open it on a PC or TV and scan the code.",
        "files": files,
        "binary_files": binary,
        "note": note,
    })
    app_id = out.get("id") or out.get("app", {}).get("id")
    if not app_id:
        sys.exit("created, but no id in response: " + json.dumps(out)[:1500])
    ID_FILE.write_text(app_id + "\n")

print(json.dumps({"id": app_id, **{k: out.get(k) for k in ("version", "status", "error", "live", "urls", "url")}}, ensure_ascii=False))
if out.get("status") != "ready":
    print((out.get("log") or "")[-4000:])
    sys.exit(1)
# Replies are cut at 1 MB, so read files back one at a time and leave the biggest to test/public.mjs.
paths = [p for p in files if len(files[p]) < 700_000]
back = {p: (call("get_app", {"id": app_id, "version": out["version"], "files": [p]}).get("contents") or {}).get(p) for p in paths}
bad = [p for p in paths if back[p] != files[p]]
print("read back", len(back), "of", len(files), "files; mismatched:", bad or "none")
