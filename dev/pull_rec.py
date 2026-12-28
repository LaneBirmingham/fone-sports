"""Fetch the swings recorded on the public link into recordings/public/ (only the home network can read them).

usage: python3 dev/pull_rec.py [--host] [--list] [YYYY-MM-DD]      a date keeps only that day (the server's clock is UTC)

--host fetches from the game in its own container instead, into recordings/host/. It takes PUBLIC_URL and REC_KEY from .env or the environment."""
import json, os, pathlib, re, sys, urllib.error, urllib.parse, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
HOST = "--host" in sys.argv
OUT = ROOT / "recordings" / ("host" if HOST else "public")
if HOST:
    env = ROOT / ".env"
    lines = env.read_text().splitlines() if env.exists() else []
    cfg = {**{k.strip(): v.strip().strip("\"'") for k, _, v in (l.partition("=") for l in lines if "=" in l and not l.lstrip().startswith("#"))}, **os.environ}
    if not cfg.get("PUBLIC_URL") or not cfg.get("REC_KEY"):
        sys.exit("set PUBLIC_URL and REC_KEY, in .env or the environment")
else:
    APP = (ROOT / "dev" / ".app_id.local").read_text().strip()
    cfg = json.load(open(os.path.expanduser("~/.claude.json")))["mcpServers"]["shartifacts"]
sid, n = None, 0


def rpc(method, params, notify=False):
    global sid, n
    n += 1
    body = {"jsonrpc": "2.0", "method": method, "params": params, **({} if notify else {"id": n})}
    h = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream", "Authorization": cfg["headers"]["Authorization"], **({"Mcp-Session-Id": sid} if sid else {})}
    r = urllib.request.urlopen(urllib.request.Request(cfg["url"], json.dumps(body).encode(), h), timeout=60)
    sid = r.headers.get("Mcp-Session-Id") or sid
    raw = r.read().decode()
    for line in [raw] if raw.lstrip().startswith("{") else [l[5:] for l in raw.splitlines() if l.startswith("data:")]:
        m = json.loads(line)
        if m.get("id") == n:
            return m


class Stay(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a):
        return None  # the key goes to the address given and nowhere else


def get(path):
    """The reply's text, straight from the game's own server."""
    if HOST:
        q = urllib.request.Request(cfg["PUBLIC_URL"].rstrip("/") + path, headers={"Authorization": "Bearer " + cfg["REC_KEY"], "User-Agent": "fonesports-recordings"})
        try:
            return urllib.request.build_opener(Stay).open(q, timeout=120).read().decode()
        except urllib.error.HTTPError as e:
            sys.exit("couldn't read %s: %d%s" % (path, e.code, " (is REC_KEY the one the server has?)" if e.code == 404 else ""))
    code = "async () => { const r = await shartifacts.manage_app(%s); return r.status === 200 ? '+' + r.body : '-' + r.status + ' ' + r.body }" % json.dumps({"id": APP, "op": "call", "method": "GET", "path": path})
    m = rpc("tools/call", {"name": "execute", "arguments": {"code": code}})
    t = "".join(c.get("text", "") for c in m.get("result", {}).get("content", []))
    if not t.startswith("+"):
        sys.exit("couldn't read %s: %s" % (path, t[:300] or m))
    return t[1:]


if not HOST:
    rpc("initialize", {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "fonesports-recordings", "version": "1"}})
    rpc("notifications/initialized", {}, notify=True)
day = next((a for a in sys.argv[1:] if re.fullmatch(r"\d{4}-\d\d-\d\d", a)), "")
for f in sorted(json.loads(get("/api/rec")), key=lambda f: f["at"]):
    if not f["name"].startswith(day):
        continue
    to = OUT / f["name"]
    have = to.exists() and to.stat().st_size == f["size"]
    print(f["name"], "%d KB" % (f["size"] // 1024), f["at"], "have it" if have else "")
    if have or "--list" in sys.argv:
        continue
    OUT.mkdir(parents=True, exist_ok=True)
    q = "/api/rec?file=" + urllib.parse.quote(f["name"])
    got = b""  # a reply may be cut short, so carry on from wherever it stopped
    while len(got) < f["size"]:
        part = get(f"{q}&at={len(got)}").encode()
        if not part:
            sys.exit("%s stopped at %d of %d bytes" % (f["name"], len(got), f["size"]))
        got += part
    to.write_bytes(got)
