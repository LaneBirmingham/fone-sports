// The relay standing on its own behind a proxy that ends HTTPS: it serves the page itself, and nothing in front of it holds strangers back.
package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"io/fs"
	"log"
	"net/http"
	"net/netip"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

/* ---------- who is asking ---------- */

// Everyone in one home is one visitor, so these leave room for a big screen or two with every place taken.
const (
	perSecond, atOnce        = 40.0, 400.0       // requests
	joinsPerSecond, joinsMax = 5.0, 60.0         // connections opened, which also makes trying out room codes hopeless
	maxOpen, maxAll          = 40, 1000          // connections at the same time: one visitor's, and everyone's
	maxKept                  = 100 << 20         // recorded in a day
	maxPiece                 = 1 << 20           // one piece of a recording: they come every second or so, and are far smaller
	maxHeld, maxHeldAll      = 4 << 20, 32 << 20 // pieces on their way in at the same time, which sit in memory until they are complete
	crowd                    = 20000             // more visitors than this are forgotten as soon as that lets them off nothing
)

type bucket struct{ left, rate, max float64 }

func (b *bucket) take(after time.Duration) bool {
	b.left = min(b.max, b.left+after.Seconds()*b.rate)
	if b.left < 1 {
		return false
	}
	b.left--
	return true
}

type visitor struct {
	asks, joins   bucket
	asked, joined time.Time
	open          int
	kept, held    int64
	since         time.Time
}

type guard struct {
	trusted []netip.Prefix
	mu      sync.Mutex
	all     map[netip.Prefix]*visitor
	open    int
	held    int64
	host    string // where the page is, for browsers that don't take 'self' to mean WebSockets too
	swept   time.Time
	warned  sync.Once
}

// ranges reads a list such as "172.16.0.0/12, 10.0.0.5".
func ranges(s string) (out []netip.Prefix, err error) {
	for _, f := range strings.FieldsFunc(s, func(r rune) bool { return r == ',' || r == ' ' }) {
		p, err := netip.ParsePrefix(f)
		if err != nil {
			a, err := netip.ParseAddr(f)
			if err != nil {
				return nil, errors.New("not an address or a range: " + f)
			}
			p = netip.PrefixFrom(a, a.BitLen())
		}
		out = append(out, p.Masked())
	}
	return out, nil
}

// from finds the visitor's own address, and whether a trusted proxy brought them. Only the last entry of X-Forwarded-For
// is used, the one the proxy wrote: anything before it, and all of it on a connection from elsewhere, is the visitor's own say-so.
func (g *guard) from(r *http.Request) (netip.Addr, bool) {
	ap, err := netip.ParseAddrPort(r.RemoteAddr)
	peer := ap.Addr().Unmap().WithZone("")
	if err != nil {
		return netip.IPv4Unspecified(), false
	}
	via := false
	for _, p := range g.trusted {
		via = via || p.Contains(peer)
	}
	said := r.Header.Values("X-Forwarded-For")
	if !via {
		if len(said) > 0 {
			g.warned.Do(func() {
				log.Println("X-Forwarded-For came from outside TRUSTED_PROXIES and was ignored. If that was the proxy, all visitors count as one until its range is added.")
			})
		}
		return peer, false
	}
	list := strings.Split(strings.Join(said, ","), ",")
	last := strings.TrimSpace(list[len(list)-1])
	a, err := netip.ParseAddr(last)
	if err != nil {
		if ap, err = netip.ParseAddrPort(last); err != nil {
			return peer, true
		}
		a = ap.Addr()
	}
	return a.Unmap().WithZone(""), true
}

// key: a home with IPv6 has a whole /64 to itself.
func key(a netip.Addr) netip.Prefix {
	n := a.BitLen()
	if a.Is6() {
		n = 64
	}
	p, _ := a.Prefix(n)
	return p
}

func (g *guard) visitor(k netip.Prefix, t time.Time) *visitor {
	full := len(g.all) > crowd
	if t.Sub(g.swept) > time.Minute || full && t.Sub(g.swept) > time.Second {
		g.swept = t
		for k, v := range g.all {
			quiet := t.Sub(v.asked)
			if v.open == 0 && v.held == 0 && (full && quiet > 15*time.Second || quiet > 10*time.Minute && (v.kept == 0 || t.Sub(v.since) > 24*time.Hour)) {
				delete(g.all, k)
			}
		}
	}
	v := g.all[k]
	if v == nil {
		v = &visitor{asks: bucket{atOnce, perSecond, atOnce}, joins: bucket{joinsMax, joinsPerSecond, joinsMax}, asked: t, joined: t, since: t}
		g.all[k] = v
	}
	return v
}

// let decides about one request. done is nil when it is refused.
func (g *guard) let(r *http.Request, k netip.Prefix) (done func(), code int) {
	g.mu.Lock()
	defer g.mu.Unlock()
	t := time.Now()
	v := g.visitor(k, t)
	ok := v.asks.take(t.Sub(v.asked))
	v.asked = t
	if !ok {
		return nil, 429
	}
	switch {
	case r.URL.Path == "/api/ws":
		ok = v.joins.take(t.Sub(v.joined))
		v.joined = t
		if !ok || v.open >= maxOpen {
			return nil, 429
		}
		if g.open >= maxAll {
			return nil, 503
		}
		v.open++
		g.open++
		return func() { g.mu.Lock(); v.open--; g.open--; g.mu.Unlock() }, 0
	case r.Method == "POST":
		if r.ContentLength < 0 {
			return nil, 411
		}
		n := r.ContentLength
		if n > maxPiece {
			return nil, 413
		}
		if t.Sub(v.since) > 24*time.Hour {
			v.kept, v.since = 0, t
		}
		if v.kept+n > maxKept || v.held+n > maxHeld {
			return nil, 429
		}
		if g.held+n > maxHeldAll {
			return nil, 503
		}
		v.kept += n
		v.held += n
		g.held += n
		return func() { g.mu.Lock(); v.held -= n; g.held -= n; g.mu.Unlock() }, 0
	}
	return func() {}, 0
}

/* ---------- what every reply says ---------- */

var chromeRe = regexp.MustCompile(`Chrome/(\d+)`)

// policy lets the page run its own code and Google Cast's, and nothing else. The physics is WebAssembly, for which
// browsers before Chrome 97, as TVs have them, only know the wider permission. The receiver talks to the TV itself on port 8008.
// Safari before 15.4 doesn't take 'self' to mean the page's own WebSocket, so that is named as well.
func policy(agent, host string) string {
	wasm := "'wasm-unsafe-eval'"
	if m := chromeRe.FindStringSubmatch(agent); m != nil {
		if n, _ := strconv.Atoi(m[1]); n < 97 {
			wasm = "'unsafe-eval'"
		}
	}
	own := ""
	if host != "" {
		own = " wss://" + host
	}
	return "default-src 'self'; script-src 'self' " + wasm + " https://www.gstatic.com; style-src 'self' 'unsafe-inline' https://www.gstatic.com; " +
		"img-src 'self' data: blob: https://www.gstatic.com; font-src 'self' data:; media-src 'self' data: blob:; " +
		"connect-src 'self'" + own + " data: https://www.gstatic.com ws://localhost:8008; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
}

func (g *guard) wrap(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "same-origin")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		h.Set("Content-Security-Policy", policy(r.UserAgent(), g.host))
		h.Set("Cache-Control", "no-store")
		a, via := g.from(r)
		done, code := g.let(r, key(a))
		if done == nil {
			h.Set("Retry-After", "5")
			http.Error(w, http.StatusText(code), code)
			return
		}
		defer done()
		if via && r.Header.Get("X-Forwarded-Host") == "" {
			r.Header.Set("X-Forwarded-Host", "proxy") // the address we see is the proxy's: see serve
		}
		next.ServeHTTP(w, r)
	})
}

/* ---------- the page ---------- */

type file struct {
	body, gz   []byte
	kind, etag string
	hashed     bool
}

var kinds = map[string]string{".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".wasm": "application/wasm"}

// page keeps the built page in memory, packed once, and serves those files and no others.
func page(dir string) (http.Handler, error) {
	files := map[string]*file{}
	err := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		kind := kinds[path.Ext(p)]
		if kind == "" {
			return nil
		}
		b, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(dir, p)
		rel = "/" + filepath.ToSlash(rel)
		sum := sha256.Sum256(b)
		f := &file{body: b, kind: kind, etag: `"` + hex.EncodeToString(sum[:8]) + `"`, hashed: strings.HasPrefix(rel, "/assets/")}
		var z bytes.Buffer
		zw, _ := gzip.NewWriterLevel(&z, 9)
		zw.Write(b)
		zw.Close()
		if z.Len() < len(b)*9/10 {
			f.gz = bytes.Clone(z.Bytes())
		}
		files[rel] = f
		return nil
	})
	if err == nil && files["/index.html"] == nil {
		err = errors.New("no index.html in " + dir)
	}
	if err != nil {
		return nil, err
	}
	files["/"] = files["/index.html"]
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f := files[r.URL.Path]
		if f == nil {
			http.NotFound(w, r)
			return
		}
		if r.Method != "GET" && r.Method != "HEAD" {
			http.Error(w, "GET only", 405)
			return
		}
		h, b := w.Header(), f.body
		h.Set("Content-Type", f.kind)
		h.Set("Vary", "Accept-Encoding")
		if f.hashed { // the name changes whenever the contents do
			h.Set("Cache-Control", "public, max-age=31536000, immutable")
			h.Set("ETag", f.etag)
			if r.Header.Get("If-None-Match") == f.etag {
				w.WriteHeader(304)
				return
			}
		}
		if f.gz != nil && packed(r.Header.Get("Accept-Encoding")) {
			h.Set("Content-Encoding", "gzip")
			b = f.gz
		}
		h.Set("Content-Length", strconv.Itoa(len(b)))
		if r.Method == "GET" {
			w.Write(b)
		}
	}), nil
}

func packed(accept string) bool {
	for _, p := range strings.Split(accept, ",") {
		name, q, _ := strings.Cut(strings.TrimSpace(p), ";")
		if name == "gzip" {
			return strings.TrimRight(strings.ReplaceAll(q, " ", ""), "0.") != "q="
		}
	}
	return false
}

/* ---------- running it ---------- */

// holds says a request carries the key. Without one set nobody can read recordings over the network.
func holds(r *http.Request, key string) bool {
	return key != "" && subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+key)) == 1
}

// number reads a setting that has to be more than nothing.
func number(name string, d int64) int64 {
	n, err := strconv.ParseInt(env(name, strconv.FormatInt(d, 10)), 10, 64)
	if err != nil || n < 1 {
		log.Fatal(name + " should be a whole number above 0")
	}
	return n
}

// writable fails early, and says why, rather than on every recording.
func writable(dir string) error {
	f, err := os.CreateTemp(dir, ".try")
	if err != nil {
		return errors.New("can't write recordings: the data folder has to belong to user " + strconv.Itoa(os.Getuid()))
	}
	f.Close()
	return os.Remove(f.Name())
}

// healthy asks the relay in this container whether it answers: the image holds nothing else that could.
func healthy() bool {
	ctx, done := context.WithTimeout(context.Background(), 3*time.Second)
	defer done()
	q, _ := http.NewRequestWithContext(ctx, "GET", "http://127.0.0.1:"+env("PORT", "8944")+"/api/info", nil)
	r, err := http.DefaultClient.Do(q)
	if err != nil {
		return false
	}
	r.Body.Close()
	return r.StatusCode == 200
}
