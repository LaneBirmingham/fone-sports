// Fone Sports relay: serves the page, introduces phones to the TV, and carries input whenever a
// direct phone-to-TV link can't open. The game itself runs entirely on the TV.
package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/coder/websocket"
)

var (
	roomRe = regexp.MustCompile(`^[A-Z]{4}$`)
	idRe   = regexp.MustCompile(`^[a-z0-9]{6,24}$`)
)

var pingEvery, writeLimit = 15 * time.Second, 8 * time.Second

type client struct {
	ws     *websocket.Conn
	out    chan []byte
	remote string // address this client reached us from
	local  string // address of ours that it reached
	cancel context.CancelFunc
	queued atomic.Int64 // bytes waiting in out
}

// What may wait for one client, and for all of them together: many messages are fine, and so are big ones, but not many big ones.
const maxQueued, maxQueuedAll = 1 << 20, 64 << 20

var queuedAll atomic.Int64

func (c *client) queue(n int) int64 { queuedAll.Add(int64(n)); return c.queued.Add(int64(n)) }

func (c *client) send(b []byte) {
	if c.queue(len(b)) > maxQueued || queuedAll.Load() > maxQueuedAll {
		c.queue(-len(b))
		c.cancel()
		return
	}
	select {
	case c.out <- b:
	default: // a stalled client must not hold up the others
		c.queue(-len(b))
		c.cancel()
	}
}

// pace holds a client back that sends more than any game does. Its messages wait on its own side.
type pace struct {
	most, n int
	from    time.Time
}

func (p *pace) wait() {
	if p.most == 0 {
		return
	}
	if d := time.Since(p.from); d >= time.Second {
		p.from, p.n = time.Now(), 0
	} else if p.n >= p.most {
		time.Sleep(time.Second - d)
		p.from, p.n = time.Now(), 0
	}
	p.n++
}

type room struct {
	tv     *client
	phones map[string]*client
}

type hub struct {
	mu    sync.Mutex
	rooms map[string]*room
	paced bool
}

// bye tells everyone at once that this server is going, so that they look for the next one straight away.
func (h *hub) bye() {
	h.mu.Lock()
	var all []*client
	for _, r := range h.rooms {
		if r.tv != nil {
			all = append(all, r.tv)
		}
		for _, p := range r.phones {
			all = append(all, p)
		}
	}
	h.mu.Unlock()
	var wg sync.WaitGroup
	for _, c := range all {
		wg.Go(func() { c.ws.Close(websocket.StatusServiceRestart, "restarting") })
	}
	done := make(chan struct{})
	go func() { wg.Wait(); close(done) }()
	select {
	case <-done:
	case <-time.After(time.Second):
	}
}

func (h *hub) get(code string) *room {
	r := h.rooms[code]
	if r == nil {
		r = &room{phones: map[string]*client{}}
		h.rooms[code] = r
	}
	return r
}

func (h *hub) prune(code string) {
	if r := h.rooms[code]; r != nil && r.tv == nil && len(r.phones) == 0 {
		delete(h.rooms, code)
	}
}

func enc(v any) []byte { b, _ := json.Marshal(v); return b }

func host(addr string) string {
	h, _, err := net.SplitHostPort(addr)
	if err != nil {
		return addr
	}
	return strings.TrimPrefix(h, "::ffff:")
}

// addr returns an extra address to try for a peer. Browsers hide their local address behind a random
// .local name that often fails to resolve on phones; the address the relay already sees is a good guess.
func addr(of, to *client) string {
	if ip := net.ParseIP(of.remote); ip != nil && !ip.IsLoopback() {
		return of.remote
	}
	if ip := net.ParseIP(to.local); ip != nil { // the peer runs on this machine
		return to.local
	}
	return ""
}

// withRealAddress copies an ICE candidate message, swapping its .local name for ip.
func withRealAddress(m map[string]json.RawMessage, ip string) []byte {
	var ice map[string]any
	if ip == "" || json.Unmarshal(m["ice"], &ice) != nil {
		return nil
	}
	s, _ := ice["candidate"].(string)
	f := strings.Fields(s)
	if len(f) < 8 || !strings.HasSuffix(f[4], ".local") {
		return nil
	}
	f[4] = ip
	ice["candidate"] = strings.Join(f, " ")
	delete(ice, "usernameFragment")
	c := map[string]json.RawMessage{}
	for k, v := range m {
		c[k] = v
	}
	c["ice"] = enc(ice)
	return enc(c)
}

func (h *hub) serve(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	code, id, isTV := q.Get("room"), q.Get("id"), q.Get("role") == "tv"
	if !roomRe.MatchString(code) || !isTV && !idRe.MatchString(id) {
		http.Error(w, "bad room or id", 400)
		return
	}
	// Any origin may connect: a room code is the only thing that admits anyone, and there are no cookies.
	ws, err := websocket.Accept(w, r, &websocket.AcceptOptions{InsecureSkipVerify: true, CompressionMode: websocket.CompressionDisabled})
	if err != nil {
		return
	}
	defer ws.CloseNow()
	ws.SetReadLimit(64 << 10)
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	p := pace{}
	if h.paced {
		p.most = 300
		if isTV { // it answers every phone
			p.most = 3000
		}
	}
	c := &client{ws: ws, out: make(chan []byte, 512), remote: host(r.RemoteAddr), cancel: cancel}
	if la, ok := r.Context().Value(http.LocalAddrContextKey).(net.Addr); ok {
		c.local = host(la.String())
	}
	if r.Header.Get("X-Forwarded-Host") != "" { // behind a proxy both addresses are the proxy's, so no use to the other end
		c.remote, c.local = "", ""
	}
	written := make(chan struct{})
	go func() {
		defer close(written)
		t := time.NewTicker(pingEvery)
		defer t.Stop()
		defer cancel()
		// The deadline covers the write alone, never the wait for something to write.
		within := func(f func(context.Context) error) bool {
			wc, done := context.WithTimeout(ctx, writeLimit)
			defer done()
			return f(wc) == nil
		}
		for {
			ok := false
			select {
			case <-ctx.Done():
				return
			case b := <-c.out:
				c.queue(-len(b))
				ok = within(func(wc context.Context) error { return ws.Write(wc, websocket.MessageText, b) })
			case <-t.C:
				ok = within(ws.Ping)
			}
			if !ok {
				return
			}
		}
	}()

	h.mu.Lock()
	rm := h.get(code)
	if isTV {
		if rm.tv != nil {
			rm.tv.send(enc(map[string]any{"sys": "replaced"}))
		}
		rm.tv = c
		for pid, p := range rm.phones {
			c.send(enc(map[string]any{"sys": "join", "from": pid}))
			p.send(enc(map[string]any{"sys": "tv", "on": true}))
		}
	} else {
		if len(rm.phones) >= 12 && rm.phones[id] == nil {
			h.mu.Unlock()
			ws.Close(websocket.StatusTryAgainLater, "room full")
			return
		}
		if old := rm.phones[id]; old != nil {
			// The same page coming back is deaf to this. A second page on the same phone has to be told, or each would throw the other out for ever.
			old.send(enc(map[string]any{"sys": "replaced"}))
			time.AfterFunc(time.Second, old.cancel)
		}
		rm.phones[id] = c
		c.send(enc(map[string]any{"sys": "tv", "on": rm.tv != nil}))
		if rm.tv != nil {
			rm.tv.send(enc(map[string]any{"sys": "join", "from": id}))
		}
	}
	h.mu.Unlock()

	for {
		_, b, err := ws.Read(ctx)
		if err != nil {
			break
		}
		p.wait()
		var m map[string]json.RawMessage
		if json.Unmarshal(b, &m) != nil {
			continue
		}
		h.mu.Lock()
		var to *client
		if isTV {
			var pid string
			json.Unmarshal(m["to"], &pid)
			to = rm.phones[pid]
		} else {
			m["from"] = enc(id)
			b = enc(m)
			if rm.phones[id] == c { // not one that has been replaced
				to = rm.tv
			}
		}
		if to != nil {
			to.send(b)
			if m["ice"] != nil {
				if x := withRealAddress(m, addr(c, to)); x != nil {
					to.send(x)
				}
			}
		}
		h.mu.Unlock()
	}

	h.mu.Lock()
	if isTV && rm.tv == c {
		rm.tv = nil
		for _, p := range rm.phones {
			p.send(enc(map[string]any{"sys": "tv", "on": false}))
		}
	} else if !isTV && rm.phones[id] == c {
		delete(rm.phones, id)
		if rm.tv != nil {
			rm.tv.send(enc(map[string]any{"sys": "leave", "from": id}))
		}
	}
	h.prune(code)
	h.mu.Unlock()
	cancel()
	<-written
	for len(c.out) > 0 { // out of its room, so nothing more is coming
		c.queue(-len(<-c.out))
	}
}

// only returns the one room with a TV, so a phone opened without a code still gets in.
func (h *hub) only(w http.ResponseWriter, _ *http.Request) {
	h.mu.Lock()
	defer h.mu.Unlock()
	code, n := "", 0
	for c, r := range h.rooms {
		if r.tv != nil {
			code = c
			n++
		}
	}
	if n != 1 {
		code = ""
	}
	w.Header().Set("Content-Type", "application/json")
	w.Write(enc(map[string]any{"room": code, "n": n})) // how many, so a phone can say why it has to scan
}

// recorder keeps raw motion and results from games, one file per room and day. Nothing in them says who anyone is:
// phones have random ids, names are made up, and addresses are never written down.
type recorder struct {
	mu     sync.Mutex
	dir    string
	open   bool  // anyone with the link can write here, so keep it within bounds
	each   int64 // most for one room in a day
	all    int64 // most altogether; the oldest go first
	keep   time.Duration
	pruned time.Time
	sum, n int64  // what is there, by the last count and since
	alone  bool   // not on Shartifacts, so its header means nothing here
	key    string // what lets someone read them then
}

const maxRecording = 64 << 20

var recRe = regexp.MustCompile(`^[0-9-]{10}-[A-Z]{4}\.jsonl$`)

const keepFor, maxFiles = 90 * 24 * time.Hour, 5000

// prune drops recordings that are too old, then the oldest until the rest fit.
func (rc *recorder) prune() {
	if time.Since(rc.pruned) < time.Minute && rc.sum <= rc.all && rc.n <= maxFiles {
		return
	}
	keep, most := rc.keep, rc.all
	if keep == 0 {
		keep = keepFor
	}
	rc.pruned = time.Now()
	list, _ := os.ReadDir(rc.dir)
	var fs []os.FileInfo
	var sum int64
	for _, e := range list {
		if st, err := e.Info(); err == nil && recRe.MatchString(e.Name()) {
			fs = append(fs, st)
			sum += st.Size()
		}
	}
	sort.Slice(fs, func(i, j int) bool { return fs[i].ModTime().Before(fs[j].ModTime()) })
	n := int64(len(fs))
	if sum > most || n > maxFiles {
		most -= most / 20 // a little further, or a full folder would be counted again for every recording
	}
	for _, st := range fs {
		if sum <= most && n <= maxFiles && time.Since(st.ModTime()) < keep {
			break
		}
		if os.Remove(filepath.Join(rc.dir, st.Name())) == nil {
			sum -= st.Size()
			n--
		}
	}
	rc.sum, rc.n = sum, n
}

// ours says who may read them. On Shartifacts that is the home network: it sets the header itself, and visitors can't fake it.
// Anywhere else they could, so there it takes the key.
func (rc *recorder) ours(r *http.Request) bool {
	if rc.alone {
		return holds(r, rc.key)
	}
	return r.Header.Get("X-Shartifacts-Access") == "lan"
}

// get lists the recordings, or sends one, to us only.
func (rc *recorder) get(w http.ResponseWriter, r *http.Request) {
	if !rc.ours(r) {
		http.NotFound(w, r)
		return
	}
	if name := r.URL.Query().Get("file"); name != "" {
		if !recRe.MatchString(name) {
			http.Error(w, "bad name", 400)
			return
		}
		f, err := os.Open(filepath.Join(rc.dir, name))
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer f.Close()
		at, _ := strconv.ParseInt(r.URL.Query().Get("at"), 10, 64)
		f.Seek(max(at, 0), io.SeekStart)
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		if rc.alone {
			io.Copy(w, f)
		} else {
			io.CopyN(w, f, 256<<10)
		}
		return
	}
	out := []map[string]any{}
	list, _ := os.ReadDir(rc.dir)
	for _, e := range list {
		if st, err := e.Info(); err == nil && recRe.MatchString(e.Name()) {
			out = append(out, map[string]any{"name": e.Name(), "size": st.Size(), "at": st.ModTime().UTC().Format(time.RFC3339)})
		}
	}
	w.Header().Set("Content-Type", "application/json")
	w.Write(enc(out))
}

func (rc *recorder) post(w http.ResponseWriter, r *http.Request) {
	code := r.URL.Query().Get("room")
	if !roomRe.MatchString(code) {
		http.Error(w, "bad room", 400)
		return
	}
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxPiece))
	if err != nil || !json.Valid(b) {
		http.Error(w, "bad body", 400)
		return
	}
	rc.mu.Lock()
	defer rc.mu.Unlock()
	if rc.open {
		rc.prune()
	}
	name := filepath.Join(rc.dir, time.Now().Format("2006-01-02")+"-"+code+".jsonl")
	if st, err := os.Stat(name); err != nil {
		rc.n++
	} else if st.Size() > rc.each {
		w.WriteHeader(204)
		return
	}
	f, err := os.OpenFile(name, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		http.Error(w, "can't record", 500)
		return
	}
	defer f.Close()
	n, _ := f.Write(append(b, '\n'))
	rc.sum += int64(n)
	w.WriteHeader(204)
}

func env(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}

// live says a room has a big screen in it right now.
func (h *hub) live(code string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	r := h.rooms[code]
	return r != nil && r.tv != nil
}

// routes: only a home test server lets a phone join without a code; on a public link that would mix strangers' games together.
// rec is nil where nothing is kept. On a public link only a room with a game on can add to it, and only the home network can read it.
func routes(rec *recorder, public string) http.Handler {
	return (&hub{rooms: map[string]*room{}}).routes(rec, public, nil)
}

// page is what serves the page, if not the plain files of WEB_ROOT.
func (h *hub) routes(rec *recorder, public string, page http.Handler) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/ws", h.serve)
	home := rec != nil && !rec.open
	if home {
		mux.HandleFunc("GET /api/room", h.only)
		mux.HandleFunc("POST /api/rec", rec.post)
	} else if rec != nil {
		mux.HandleFunc("GET /api/rec", rec.get)
		mux.HandleFunc("POST /api/rec", func(w http.ResponseWriter, r *http.Request) {
			if !h.live(r.URL.Query().Get("room")) {
				http.NotFound(w, r)
				return
			}
			rec.post(w, r)
		})
	}
	mux.HandleFunc("GET /api/info", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write(enc(map[string]any{"url": public, "home": home, "rec": rec != nil}))
	})
	if page != nil {
		mux.Handle("/", page)
	} else if dir := os.Getenv("WEB_ROOT"); dir != "" { // Shartifacts serves the page itself
		fs := http.FileServer(http.Dir(dir))
		mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-cache")
			fs.ServeHTTP(w, r)
		})
	}
	return mux
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "health" {
		if !healthy() {
			os.Exit(1)
		}
		return
	}
	var rec *recorder
	home := os.Getenv("HOME_TEST") == "1"
	alone := !home && os.Getenv("WEB_ROOT") != ""                          // strangers reach it with nothing but a proxy in between
	if home || os.Getenv("DATA_DIR") != "" && os.Getenv("RECORD") != "0" { // set RECORD=0 to keep nothing
		rec = &recorder{dir: filepath.Join(env("DATA_DIR", "."), "recordings"), open: !home, each: maxRecording}
		if !home {
			rec.each, rec.all = 24<<20, 600<<20
		}
		err := os.MkdirAll(rec.dir, 0o700)
		if alone {
			rec.alone, rec.key, rec.all, rec.keep = true, os.Getenv("REC_KEY"), number("REC_MAX_MB", 600)<<20, time.Duration(number("REC_MAX_DAYS", 90))*24*time.Hour
			if rec.key != "" && len(rec.key) < 24 {
				log.Fatal("REC_KEY is too short: use at least 24 characters")
			}
			err = writable(rec.dir)
		}
		if err != nil {
			log.Fatal(err)
		}
	}
	h, public := &hub{rooms: map[string]*room{}, paced: alone}, os.Getenv("PUBLIC_URL")
	srv := &http.Server{ReadHeaderTimeout: 10 * time.Second}
	if alone {
		if public != "" && !strings.HasSuffix(public, "/") {
			public += "/"
		}
		trusted, err := ranges(os.Getenv("TRUSTED_PROXIES"))
		if err != nil {
			log.Fatal("TRUSTED_PROXIES: ", err)
		}
		web, err := page(os.Getenv("WEB_ROOT"))
		if err != nil {
			log.Fatal(err)
		}
		g := &guard{trusted: trusted, all: map[netip.Prefix]*visitor{}}
		if u, err := url.Parse(public); err == nil && u.Scheme == "https" && !strings.ContainsAny(u.Host, "; ,'") {
			g.host = u.Host
		}
		srv.Handler, srv.ReadTimeout, srv.WriteTimeout, srv.IdleTimeout, srv.MaxHeaderBytes = g.wrap(h.routes(rec, public, web)), 30*time.Second, 5*time.Minute, 2*time.Minute, 16<<10
		if rec != nil { // also when nobody plays
			go func() {
				for ; ; time.Sleep(time.Hour) {
					rec.mu.Lock()
					rec.prune()
					rec.mu.Unlock()
				}
			}()
		}
	} else {
		srv.Handler = h.routes(rec, public, nil)
	}
	cert, key := os.Getenv("TLS_CERT"), os.Getenv("TLS_KEY")
	if cert != "" {
		srv.TLSConfig = &tls.Config{NextProtos: []string{"http/1.1"}} // WebSockets need HTTP/1.1
	}
	port := env("PORT", "8944")
	for _, h := range strings.Split(env("HOST", "127.0.0.1"), ",") {
		ln, err := net.Listen("tcp", net.JoinHostPort(h, port))
		if err != nil {
			log.Fatal(err)
		}
		go func() {
			var err error
			if cert != "" && !ln.Addr().(*net.TCPAddr).IP.IsLoopback() {
				err = srv.ServeTLS(ln, cert, key)
			} else {
				err = srv.Serve(ln)
			}
			if !errors.Is(err, http.ErrServerClosed) {
				log.Fatal(err)
			}
		}()
		log.Println("listening on", ln.Addr())
	}
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGTERM, os.Interrupt)
	<-stop
	ctx, done := context.WithTimeout(context.Background(), 2*time.Second)
	defer done()
	shut := make(chan struct{})
	go func() { srv.Shutdown(ctx); close(shut) }()
	h.bye()
	<-shut
}
