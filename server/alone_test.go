package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

func alone(t *testing.T, trusted string, rec *recorder) (*httptest.Server, *guard) {
	t.Helper()
	dir := t.TempDir()
	os.MkdirAll(filepath.Join(dir, "assets"), 0o755)
	os.WriteFile(filepath.Join(dir, "index.html"), []byte("<!doctype html>hello"), 0o644)
	os.WriteFile(filepath.Join(dir, "assets", "tv-abc.js"), bytes.Repeat([]byte("let a = 1;\n"), 500), 0o644)
	os.WriteFile(filepath.Join(dir, "secret.txt"), []byte("no"), 0o644)
	web, err := page(dir)
	if err != nil {
		t.Fatal(err)
	}
	p, err := ranges(trusted)
	if err != nil {
		t.Fatal(err)
	}
	g := &guard{trusted: p, all: map[netip.Prefix]*visitor{}}
	s := httptest.NewServer(g.wrap((&hub{rooms: map[string]*room{}, paced: true}).routes(rec, "https://example.test/", web)))
	t.Cleanup(s.Close)
	return s, g
}

func ask(t *testing.T, method, url, body string, head map[string]string) (*http.Response, []byte) {
	t.Helper()
	q, _ := http.NewRequest(method, url, strings.NewReader(body))
	for k, v := range head {
		q.Header.Set(k, v)
	}
	r, err := (&http.Transport{DisableCompression: true, DisableKeepAlives: true}).RoundTrip(q)
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(r.Body)
	r.Body.Close()
	return r, b
}

func TestWhoIsAsking(t *testing.T) {
	p, err := ranges("172.16.0.0/12, 10.9.0.5 fd00::/8")
	if err != nil {
		t.Fatal(err)
	}
	g := &guard{trusted: p}
	for _, c := range []struct {
		peer string
		said []string
		want string
		via  bool
	}{
		{"172.18.0.1:5000", []string{"203.0.113.7"}, "203.0.113.7", true},
		{"[::ffff:172.18.0.1]:5000", []string{"203.0.113.7"}, "203.0.113.7", true},
		{"172.18.0.1:5000", []string{"1.1.1.1, 203.0.113.7"}, "203.0.113.7", true},   // a proxy that adds to what it was sent
		{"172.18.0.1:5000", []string{"1.1.1.1", "203.0.113.7"}, "203.0.113.7", true}, // in a second header
		{"172.18.0.1:5000", []string{"1.1.1.1, 172.20.0.9"}, "172.20.0.9", true},     // a visitor whose own address is in the range
		{"172.18.0.1:5000", []string{"203.0.113.7:4411"}, "203.0.113.7", true},       //
		{"172.18.0.1:5000", []string{"nonsense"}, "172.18.0.1", true},                //
		{"172.18.0.1:5000", nil, "172.18.0.1", true},                                 //
		{"203.0.113.9:5000", []string{"1.1.1.1"}, "203.0.113.9", false},              // not the proxy: it can say what it likes
		{"10.9.0.6:5000", []string{"1.1.1.1"}, "10.9.0.6", false},                    //
		{"10.9.0.5:5000", []string{"2001:db8::1"}, "2001:db8::1", true},              //
		{"[2001:db8::9]:5000", []string{"1.1.1.1"}, "2001:db8::9", false},            //
	} {
		r := &http.Request{RemoteAddr: c.peer, Header: http.Header{"X-Forwarded-For": c.said}}
		if a, via := g.from(r); a.String() != c.want || via != c.via {
			t.Errorf("%s said %q: got %s %v, want %s %v", c.peer, c.said, a, via, c.want, c.via)
		}
	}
	if key(netip.MustParseAddr("2001:db8:1:2::1")) != key(netip.MustParseAddr("2001:db8:1:2:ffff::9")) {
		t.Error("one home's IPv6 addresses should count as one")
	}
	if _, err := ranges("172.16.0.0/12,oops"); err == nil {
		t.Error("a range with a mistake in it was taken")
	}
}

// flood asks until it's refused, saying it is somebody else every time.
func flood(t *testing.T, s *httptest.Server, name func(int) string) int {
	for i := range int(atOnce) * 2 {
		if r, _ := ask(t, "GET", s.URL+"/api/info", "", map[string]string{"X-Forwarded-For": name(i)}); r.StatusCode == 429 {
			return i
		}
	}
	return -1
}

func TestLimitsCannotBeDodged(t *testing.T) {
	liar := func(i int) string { return "198.51.100." + string(rune('0'+i%10)) }
	s, _ := alone(t, "172.16.0.0/12", nil) // the visitor comes straight here
	if n := flood(t, s, liar); n < 0 {
		t.Fatal("a visitor got round the limit by sending X-Forwarded-For")
	}
	s, _ = alone(t, "127.0.0.0/8", nil) // through a proxy that adds to what the visitor sent
	if n := flood(t, s, func(i int) string { return liar(i) + ", 203.0.113.7" }); n < 0 {
		t.Fatal("a visitor got round the limit behind the proxy")
	}
	if r, _ := ask(t, "GET", s.URL+"/api/info", "", map[string]string{"X-Forwarded-For": "203.0.113.8"}); r.StatusCode != 200 {
		t.Fatal("somebody else was held back too", r.Status)
	}
}

func TestConnectionsPerVisitor(t *testing.T) {
	s, g := alone(t, "127.0.0.0/8", nil)
	join := func(who string, i int) (*websocket.Conn, int) {
		c, r, err := websocket.Dial(context.Background(), "ws"+strings.TrimPrefix(s.URL, "http")+"/api/ws?role=tv&room=AB"+string(rune('A'+i/26))+string(rune('A'+i%26)), &websocket.DialOptions{HTTPHeader: http.Header{"X-Forwarded-For": {who}}})
		if err != nil {
			return nil, r.StatusCode
		}
		return c, 0
	}
	var first *websocket.Conn
	for i := range maxOpen {
		c, code := join("203.0.113.7", i)
		if c == nil {
			t.Fatal("a full house should fit", i, code)
		}
		defer c.CloseNow()
		if first == nil {
			first = c
		}
	}
	if _, code := join("203.0.113.7", 50); code != 429 {
		t.Fatal("one too many", code)
	}
	c, code := join("203.0.113.8", 51)
	if c == nil {
		t.Fatal("somebody else should get in", code)
	}
	c.CloseNow()
	first.CloseNow()
	for range 40 {
		time.Sleep(25 * time.Millisecond)
		g.mu.Lock()
		n := g.all[key(netip.MustParseAddr("203.0.113.7"))].open
		g.mu.Unlock()
		if n == maxOpen-1 {
			if c, code := join("203.0.113.7", 52); c == nil {
				t.Fatal("the place that came free should be taken", code)
			}
			return
		}
	}
	t.Fatal("a closed connection still counts")
}

func TestPageHeaders(t *testing.T) {
	s, _ := alone(t, "", nil)
	r, b := ask(t, "GET", s.URL+"/?j=ABCD", "", map[string]string{"Accept-Encoding": "gzip"})
	if r.StatusCode != 200 || !strings.Contains(string(b), "hello") || r.Header.Get("Cache-Control") != "no-store" || r.Header.Get("Content-Type") != "text/html; charset=utf-8" {
		t.Fatal(r.Status, r.Header, string(b))
	}
	csp := r.Header.Get("Content-Security-Policy")
	for _, w := range []string{"script-src 'self' 'wasm-unsafe-eval' https://www.gstatic.com;", "ws://localhost:8008", "object-src 'none'", "frame-ancestors 'none'"} {
		if !strings.Contains(csp, w) {
			t.Error("missing from the policy:", w)
		}
	}
	if !strings.Contains(policy("Mozilla/5.0 Chrome/90.0.4430.0 Safari/537.36 CrKey/1.56", ""), " 'unsafe-eval' ") || strings.Contains(policy("Chrome/140.0.0.0", ""), " 'unsafe-eval'") {
		t.Error("only old browsers need the wider permission")
	}
	r, b = ask(t, "GET", s.URL+"/assets/tv-abc.js", "", map[string]string{"Accept-Encoding": "br, gzip;q=0.8"})
	z, err := gzip.NewReader(bytes.NewReader(b))
	if err != nil || r.Header.Get("Content-Encoding") != "gzip" || r.Header.Get("Vary") != "Accept-Encoding" || !strings.Contains(r.Header.Get("Cache-Control"), "immutable") {
		t.Fatal(err, r.Header)
	}
	if un, _ := io.ReadAll(z); len(un) != 5500 {
		t.Fatal("unpacked to", len(un))
	}
	if r, b := ask(t, "GET", s.URL+"/assets/tv-abc.js", "", map[string]string{"Accept-Encoding": "gzip;q=0"}); r.Header.Get("Content-Encoding") != "" || len(b) != 5500 {
		t.Fatal("packed for one who can't unpack it")
	}
	if r, _ := ask(t, "GET", s.URL+"/assets/tv-abc.js", "", map[string]string{"If-None-Match": r.Header.Get("ETag")}); r.StatusCode != 304 {
		t.Fatal(r.Status)
	}
	for _, p := range []string{"/secret.txt", "/assets/", "/assets/gone.js", "/..%2f..%2fetc/passwd", "/api/room"} {
		if r, _ := ask(t, "GET", s.URL+p, "", nil); r.StatusCode != 404 || r.Header.Get("Cache-Control") != "no-store" {
			t.Error(p, r.Status, r.Header.Get("Cache-Control"))
		}
	}
}

func TestReadingWithTheKey(t *testing.T) {
	dir, k := t.TempDir(), "0123456789abcdef0123456789"
	name := "2026-01-02-ABCD.jsonl"
	os.WriteFile(filepath.Join(dir, name), bytes.Repeat([]byte("x"), 300<<10), 0o600)
	s, _ := alone(t, "127.0.0.0/8", &recorder{dir: dir, open: true, each: 1 << 20, all: 1 << 30, alone: true, key: k})
	for _, h := range []map[string]string{{}, {"X-Shartifacts-Access": "lan"}, {"Authorization": "Bearer "}, {"Authorization": "Bearer " + k[1:]}} {
		if r, _ := ask(t, "GET", s.URL+"/api/rec", "", h); r.StatusCode != 404 {
			t.Error("strangers can list recordings with", h)
		}
	}
	good := map[string]string{"Authorization": "Bearer " + k}
	if r, b := ask(t, "GET", s.URL+"/api/rec", "", good); r.StatusCode != 200 || !strings.Contains(string(b), name) {
		t.Fatal(r.Status, string(b))
	}
	if _, b := ask(t, "GET", s.URL+"/api/rec?file="+name+"&at=100", "", good); len(b) != 300<<10-100 {
		t.Fatal("got", len(b))
	}
	s, _ = alone(t, "", &recorder{dir: dir, open: true, alone: true})
	if r, _ := ask(t, "GET", s.URL+"/api/rec", "", map[string]string{"Authorization": "Bearer "}); r.StatusCode != 404 {
		t.Error("with no key set, nobody should get them")
	}
}

func TestRecordingsStayWithinBounds(t *testing.T) {
	dir := t.TempDir()
	put := func(day string, size int, age time.Duration) string {
		p := filepath.Join(dir, day+"-ABCD.jsonl")
		os.WriteFile(p, make([]byte, size), 0o600)
		os.Chtimes(p, time.Now().Add(-age), time.Now().Add(-age))
		return p
	}
	there := func(p string) bool { _, err := os.Stat(p); return err == nil }
	old, young := put("2026-01-01", 10, 50*time.Hour), put("2026-01-02", 10, 40*time.Hour)
	rc := &recorder{dir: dir, open: true, each: 1000, all: 1000, keep: 45 * time.Hour, alone: true}
	rc.prune()
	if there(old) || !there(young) {
		t.Fatal("only what is too old should go")
	}
	// within the same minute as the last look, what comes in still counts
	for range 30 {
		r := httptest.NewRequest("POST", "/api/rec?room=WXYZ", strings.NewReader(`"`+strings.Repeat("a", 97)+`"`))
		rc.post(httptest.NewRecorder(), r)
		var sum int64
		list, _ := os.ReadDir(dir)
		for _, e := range list {
			st, _ := e.Info()
			sum += st.Size()
		}
		if sum > rc.all+200 {
			t.Fatal("grew to", sum)
		}
	}
	if there(young) {
		t.Fatal("the oldest should have made room")
	}
	s, _ := alone(t, "", rc)
	if r, _ := ask(t, "POST", s.URL+"/api/rec?room=ABCD", "{}", nil); r.StatusCode != 404 {
		t.Fatal("kept something for a room with no game", r.Status)
	}
}

// A client that stops reading is let go before what waits for it adds up, and nothing of it is counted afterwards.
func TestSlowReader(t *testing.T) {
	s, _ := alone(t, "", nil)
	tv := dial(t, s.URL, "room=ABCD&role=tv")
	defer tv.CloseNow()
	ph := dial(t, s.URL, "room=ABCD&id=phone1")
	defer ph.CloseNow()
	big := `{"x":"` + strings.Repeat("a", 60<<10) + `"}`
	for range 250 {
		write(ph, big)
	}
	for range 100 {
		time.Sleep(50 * time.Millisecond)
		if queuedAll.Load() == 0 {
			return
		}
	}
	t.Fatal(queuedAll.Load(), "bytes still counted")
}

func TestRestartIsAnnounced(t *testing.T) {
	h := &hub{rooms: map[string]*room{}}
	s := httptest.NewServer(h.routes(nil, "", nil))
	defer s.Close()
	c := dial(t, s.URL, "room=ABCD&id=phone1")
	read(t, c)
	go h.bye()
	ctx, done := context.WithTimeout(context.Background(), 2*time.Second)
	defer done()
	if _, _, err := c.Read(ctx); websocket.CloseStatus(err) != websocket.StatusServiceRestart {
		t.Fatal(err)
	}
}

func TestPiecesOnTheirWayIn(t *testing.T) {
	g := &guard{all: map[netip.Prefix]*visitor{}}
	post := func(n int64) *http.Request {
		r := httptest.NewRequest("POST", "/api/rec?room=ABCD", nil)
		r.ContentLength = n
		return r
	}
	who := func(i int) netip.Prefix { return key(netip.AddrFrom4([4]byte{203, 0, byte(i >> 8), byte(i)})) }
	if _, code := g.let(post(maxPiece+1), who(0)); code != 413 || g.all[who(0)].kept != 0 {
		t.Fatal("a piece that is too big should be refused, and not counted", code)
	}
	var ends []func()
	for range maxHeld / maxPiece {
		done, code := g.let(post(maxPiece), who(1))
		if done == nil {
			t.Fatal("refused too early", code)
		}
		ends = append(ends, done)
	}
	if _, code := g.let(post(maxPiece), who(1)); code != 429 {
		t.Fatal("one visitor may not fill the memory", code)
	}
	for i := 2; len(ends) < maxHeldAll/maxPiece; i++ {
		done, code := g.let(post(maxPiece), who(i))
		if done == nil {
			t.Fatal("refused too early", code)
		}
		ends = append(ends, done)
	}
	if _, code := g.let(post(maxPiece), who(900)); code != 503 {
		t.Fatal("nor may many together", code)
	}
	for _, end := range ends {
		end()
	}
	if done, code := g.let(post(maxPiece), who(1)); done == nil || g.held != maxPiece {
		t.Fatal("what is done should count no longer", code, g.held)
	}
}

func TestACrowdIsForgotten(t *testing.T) {
	g, t0 := &guard{all: map[netip.Prefix]*visitor{}}, time.Now()
	for i := range 3 * crowd { // a thousand new ones a second
		at := t0.Add(time.Duration(i) * time.Millisecond)
		g.visitor(netip.PrefixFrom(netip.AddrFrom4([4]byte{10, byte(i >> 16), byte(i >> 8), byte(i)}), 32), at).asked = at
	}
	if len(g.all) > crowd+1500 {
		t.Fatal("strangers fill the memory:", len(g.all))
	}
}

func TestPolicyNamesTheSocket(t *testing.T) {
	if p := policy("", "play.example.test"); !strings.Contains(p, "connect-src 'self' wss://play.example.test data:") {
		t.Fatal(p)
	}
}
