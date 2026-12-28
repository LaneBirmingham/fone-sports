package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

func dial(t *testing.T, base, q string) *websocket.Conn {
	t.Helper()
	c, _, err := websocket.Dial(context.Background(), "ws"+strings.TrimPrefix(base, "http")+"/api/ws?"+q, nil)
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func read(t *testing.T, c *websocket.Conn) map[string]any {
	t.Helper()
	ctx, done := context.WithTimeout(context.Background(), 3*time.Second)
	defer done()
	_, b, err := c.Read(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	json.Unmarshal(b, &m)
	return m
}

func write(c *websocket.Conn, s string) {
	c.Write(context.Background(), websocket.MessageText, []byte(s))
}

func TestRelay(t *testing.T) {
	dir := t.TempDir()
	s := httptest.NewServer(routes(&recorder{dir: dir, each: maxRecording}, ""))
	defer s.Close()
	ph := dial(t, s.URL, "room=ABCD&id=phone1")
	if m := read(t, ph); m["on"] != false {
		t.Fatal("phone should learn there is no TV yet", m)
	}
	tv := dial(t, s.URL, "room=ABCD&role=tv")
	if m := read(t, tv); m["sys"] != "join" || m["from"] != "phone1" {
		t.Fatal("TV should hear about waiting phones", m)
	}
	if m := read(t, ph); m["on"] != true {
		t.Fatal("phone should hear the TV arrive", m)
	}
	write(ph, `{"k":"sw","from":"someoneelse"}`)
	if m := read(t, tv); m["from"] != "phone1" {
		t.Fatal("sender id must come from the relay", m)
	}
	write(tv, `{"to":"phone1","ice":{"candidate":"candidate:1 1 udp 2113937151 aaaa-bbbb.local 5000 typ host generation 0","sdpMid":"0"}}`)
	read(t, ph)
	m := read(t, ph)["ice"].(map[string]any)["candidate"].(string)
	if !strings.Contains(m, " 127.0.0.1 5000 ") {
		t.Fatal("second candidate should carry a real address:", m)
	}
	// The same phone reconnecting replaces its old socket without the TV losing it.
	ph2 := dial(t, s.URL, "room=ABCD&id=phone1")
	read(t, ph2)
	if m := read(t, tv); m["sys"] != "join" {
		t.Fatal("expected rejoin", m)
	}
	// If it was a second page on the same phone, the first is told, and isn't listened to any more.
	if m := read(t, ph); m["sys"] != "replaced" {
		t.Fatal("the page before should hear it has been replaced", m)
	}
	write(ph, `{"k":"stale"}`)
	time.Sleep(50 * time.Millisecond)
	write(ph2, `{"k":"fresh"}`)
	if m := read(t, tv); m["k"] != "fresh" {
		t.Fatal("only the newest page should be heard", m)
	}
	write(tv, `{"to":"phone1","k":"hi"}`)
	if m := read(t, ph2); m["k"] != "hi" {
		t.Fatal("rejoined phone should receive", m)
	}
	ph2.Close(websocket.StatusNormalClosure, "")
	if m := read(t, tv); m["sys"] != "leave" {
		t.Fatal("expected leave", m)
	}

	r, _ := s.Client().Post(s.URL+"/api/rec?room=ABCD", "application/json", strings.NewReader(`{"a":1}`))
	if r.StatusCode != 204 {
		t.Fatal(r.Status)
	}
	if r, _ := s.Client().Post(s.URL+"/api/rec?room=../x", "application/json", strings.NewReader(`{}`)); r.StatusCode != 400 {
		t.Fatal("bad room accepted")
	}
	if e, _ := os.ReadDir(dir); len(e) != 1 {
		t.Fatal("expected one recording file")
	}
}

// A quiet connection must outlive both the ping interval and the write limit.
func TestIdleStaysUp(t *testing.T) {
	pingEvery, writeLimit = 150*time.Millisecond, 60*time.Millisecond
	defer func() { pingEvery, writeLimit = 15*time.Second, 8*time.Second }()
	s := httptest.NewServer(routes(&recorder{dir: t.TempDir(), each: maxRecording}, ""))
	defer s.Close()
	tv := dial(t, s.URL, "room=IDLE&role=tv")
	got := make(chan string, 1)
	go func() { // reading is what answers pings
		_, b, err := tv.Read(context.Background())
		if err != nil {
			b = []byte(err.Error())
		}
		got <- string(b)
	}()
	time.Sleep(700 * time.Millisecond)
	ph := dial(t, s.URL, "room=IDLE&id=phone1")
	defer ph.CloseNow()
	select {
	case m := <-got:
		if !strings.Contains(m, "join") {
			t.Fatal("idle TV was dropped:", m)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("no join")
	}
}

// A public server must not hand out someone's room or keep anyone's motion.
func TestPublic(t *testing.T) {
	s := httptest.NewServer(routes(nil, "https://example.test/p/x/"))
	defer s.Close()
	tv := dial(t, s.URL, "room=ABCD&role=tv")
	defer tv.CloseNow()
	if r, _ := s.Client().Get(s.URL + "/api/room"); r.StatusCode != 404 {
		t.Fatal("room given away", r.Status)
	}
	if r, _ := s.Client().Post(s.URL+"/api/rec?room=ABCD", "application/json", strings.NewReader(`{}`)); r.StatusCode != 404 {
		t.Fatal("recording accepted", r.Status)
	}
}

// On the public link: only a room with a game on can add to the recordings, and only the home network can read them.
func TestPublicRecording(t *testing.T) {
	dir := t.TempDir()
	s := httptest.NewServer(routes(&recorder{dir: dir, open: true, each: 40, all: 60}, "https://example.test/p/x/"))
	defer s.Close()
	post := func(room string) int {
		r, err := s.Client().Post(s.URL+"/api/rec?room="+room, "application/json", strings.NewReader(`{"swing":[1,2,3,4,5]}`))
		if err != nil {
			t.Fatal(err)
		}
		return r.StatusCode
	}
	get := func(q, access string) (int, string) {
		q2, _ := http.NewRequest("GET", s.URL+"/api/rec"+q, nil)
		q2.Header.Set("X-Shartifacts-Access", access)
		r, err := s.Client().Do(q2)
		if err != nil {
			t.Fatal(err)
		}
		b, _ := io.ReadAll(r.Body)
		return r.StatusCode, string(b)
	}
	if c := post("ABCD"); c != 404 {
		t.Fatal("kept something for a room with no game", c)
	}
	for _, room := range []string{"ABCD", "EFGH"} {
		tv, _, err := websocket.Dial(context.Background(), "ws"+strings.TrimPrefix(s.URL, "http")+"/api/ws?role=tv&room="+room, nil)
		if err != nil {
			t.Fatal(err)
		}
		defer tv.CloseNow()
	}
	time.Sleep(50 * time.Millisecond)
	for range 5 {
		if c := post("ABCD"); c != 204 {
			t.Fatal("a real game should be kept", c)
		}
	}
	name := time.Now().Format("2006-01-02") + "-ABCD.jsonl"
	if st, err := os.Stat(filepath.Join(dir, name)); err != nil || st.Size() > 70 {
		t.Fatal("one room should stop at its limit", err)
	}
	for _, a := range []string{"", "public", "public-read-only"} {
		if c, _ := get("", a); c != 404 {
			t.Fatal("strangers can list recordings:", a, c)
		}
		if c, _ := get("?file="+name, a); c != 404 {
			t.Fatal("strangers can read recordings:", a, c)
		}
	}
	if c, b := get("", "lan"); c != 200 || !strings.Contains(b, name) {
		t.Fatal("can't list", c, b)
	}
	if c, b := get("?file="+name+"&at=1", "lan"); c != 200 || !strings.HasPrefix(b, `"swing"`) {
		t.Fatal("can't read", c, b)
	}
	if c, _ := get("?file=../"+name, "lan"); c != 400 {
		t.Fatal("bad name accepted", c)
	}
	// over the total, the oldest goes
	old := filepath.Join(dir, "2020-01-01-ZZZZ.jsonl")
	os.WriteFile(old, make([]byte, 50), 0o600)
	os.Chtimes(old, time.Now().Add(-time.Hour), time.Now().Add(-time.Hour))
	rc := &recorder{dir: dir, open: true, each: 40, all: 80}
	rc.prune()
	if _, err := os.Stat(old); err == nil {
		t.Fatal("the oldest should have gone")
	}
	if _, err := os.Stat(filepath.Join(dir, name)); err != nil {
		t.Fatal("the newest should have stayed")
	}
}
