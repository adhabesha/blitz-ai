package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	"cloud.google.com/go/firestore"
)

func TestAgentRules(t *testing.T) {
	if consentWord(" STOP! ") != "stop" || consentWord("توقف") != "stop" || !humanRequest.MatchString("أريد موظف") || !humanRequest.MatchString("Can you give a discount?") {
		t.Fatal("handoff or opt-out missed")
	}
	fields := map[string]string{"fit": "yes", "timeline": "yes", "area": "yes", "decision": "yes"}
	for _, c := range []struct {
		rules  string
		score  int
		rating string
	}{{"", 70, "hot"}, {"timeline=0", 45, "warm"}, {"timeline=0 fit=0", 25, "cold"}, {"fit=99", 100, "hot"}} {
		if score, rating := leadRating(fields, c.rules); score != c.score || rating != c.rating {
			t.Fatalf("got %d %s", score, rating)
		}
	}
	key := companyHook("fixture", "aaaaaaaa")
	if !validHook("fixture", "aaaaaaaa", key) || validHook("fixture", "bbbbbbbb", key) || validHook("fixture", "", key) {
		t.Fatal("company link mismatch")
	}
}

func TestAgentMediaSingleCall(t *testing.T) {
	t.Setenv("GEMINI_API_KEY", "fixture")
	t.Setenv("AI_ORDER", "gemini")
	client := http.DefaultClient
	t.Cleanup(func() { http.DefaultClient = client })
	for _, mime := range []string{"image/jpeg", "application/pdf", "audio/ogg"} {
		calls := 0
		http.DefaultClient = &http.Client{Transport: waTestTransport(func(req *http.Request) (*http.Response, error) {
			body := "content"
			switch req.URL.Host {
			case "graph.facebook.com":
				body = fmt.Sprintf(`{"url":"https://media.example/file","mime_type":%q}`, mime)
			case "media.example":
			case "generativelanguage.googleapis.com":
				calls++
				payload, _ := io.ReadAll(req.Body)
				if !strings.Contains(string(payload), mime) {
					t.Fatal("attachment absent")
				}
				answer := `{"reply":"unsafe price","fields":{"fit":"yes","transcript":"hello"},"intent":"unknown","handoff":false}`
				body = fmt.Sprintf(`{"candidates":[{"content":{"parts":[{"text":%q}]}}]}`, answer)
			default:
				t.Fatal("unexpected network request")
			}
			return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body))}, nil
		})}
		cv := map[string]any{}
		logMsg(cv, "in", "[attachment]")
		r, err := (&server{}).agentReply(context.Background(), flowEvent{media: "123"}, "fixture", cv)
		if err != nil || calls != 1 || !r.Handoff || r.Score != 20 || strings.Contains(r.Reply, "unsafe") || !strings.Contains(r.Reply, "AI assistant") {
			t.Fatalf("unexpected response %+v %v", r, err)
		}
	}
}

func TestWACompanyPolicy(t *testing.T) {
	if os.Getenv("FIRESTORE_EMULATOR_HOST") != "127.0.0.1:8787" {
		t.Skip("local emulator only")
	}
	ctx := context.Background()
	db, err := firestore.NewClient(ctx, "demo-ficx-pages")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := &server{db: db}
	e := flowEvent{wid: randHex(10), company: "aaaaaaaa", pageID: "123", sender: "15550123456", at: time.Now(), wa: true, mid: "1", text: "hello"}
	if !s.acceptWA(ctx, e) || s.acceptWA(ctx, e) {
		t.Fatal("event deduplication")
	}
	e.mid, e.text = "2", "STOP"
	if s.acceptWA(ctx, e) || s.reserveWA(ctx, e, 0, false) == nil {
		t.Fatal("STOP failed")
	}
	e.company = "bbbbbbbb"
	if err := s.reserveWA(ctx, e, 0, false); err != nil {
		t.Fatal(err)
	}
	e.company = "aaaaaaaa"
	e.mid, e.text = "3", "START"
	e.at = time.Now()
	if !s.acceptWA(ctx, e) {
		t.Fatal("opt-in failed")
	}
	e.at = time.Now().Add(-25 * time.Hour)
	if s.reserveWA(ctx, e, 0, false) == nil {
		t.Fatal("late free text allowed")
	}
	client := http.DefaultClient
	t.Cleanup(func() { http.DefaultClient = client })
	http.DefaultClient = &http.Client{Transport: waTestTransport(func(req *http.Request) (*http.Response, error) {
		var data map[string]any
		if json.NewDecoder(req.Body).Decode(&data) != nil || data["type"] != "template" || data["text"] != nil {
			t.Fatal("expected template only")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"messages":[{"id":"sent"}]}`))}, nil
	})}
	if err := s.manualChat(ctx, e, "/template greeting en_US"); err != nil {
		t.Fatal(err)
	}
	e.at = time.Now()
	t.Setenv("WA_DAILY_TOKENS", "10")
	if s.reserveWA(ctx, e, 10, false) != nil || s.reserveWA(ctx, e, 1, false) == nil {
		t.Fatal("token cap failed")
	}
	t.Setenv("WA_DAILY_MESSAGES", "1")
	if s.reserveWA(ctx, e, 0, false) == nil {
		t.Fatal("message cap failed")
	}
	e.mid, e.text = "4", strings.Repeat("https://example.com ", 5)
	if s.acceptWA(ctx, e) {
		t.Fatal("link spam accepted")
	}
	if _, err = s.waContact(e).Set(ctx, map[string]any{"blocked": true}, firestore.MergeAll); err != nil {
		t.Fatal(err)
	}
	e.mid, e.text = "5", "hello"
	if s.acceptWA(ctx, e) {
		t.Fatal("blocked sender accepted")
	}
}

func TestWhatsAppQualification(t *testing.T) {
	if os.Getenv("FIRESTORE_EMULATOR_HOST") != "127.0.0.1:8787" {
		t.Skip("local emulator only")
	}
	ctx := context.Background()
	db, err := firestore.NewClient(ctx, "demo-ficx-pages")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := &server{db: db}
	t.Setenv("GEMINI_API_KEY", "fixture")
	t.Setenv("CRM_AI_PROVIDER", "gemini")
	t.Setenv("CRM_AI_MODEL", "fixture-model")
	e := flowEvent{wid: randHex(10), owner: randHex(10), company: "aaaaaaaa", sender: "15550123456", wa: true, pageID: "111", tok: "wa:fixture", text: "I need a demo", mid: "one", at: time.Now()}
	ws := s.crmWS(e.wid)
	if _, err = ws.Collection("settings").Doc(aiDocID(e.company)).Set(ctx, map[string]any{"on": true, "info": "demo"}); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Collection("users").Doc(e.owner).Collection("companies").Doc(e.company).Set(ctx, map[string]any{"name": "Fixture", "setup": map[string]any{"offerings": []any{map[string]any{"name": "Demo", "active": true, "id": "1234567890abcdef", "questions": "Which size?"}}}}); err != nil {
		t.Fatal(err)
	}
	lead := func(cid string) string {
		id, _, err := s.crmAddLead(ctx, e.wid, map[string]any{"cid": cid, "phone": "+1 555 012 3456", "name": "Example"}, "", "")
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	e.leadID = lead(e.company)
	otherLead := lead("bbbbbbbb")
	if e.leadID != lead(e.company) || e.leadID == otherLead {
		t.Fatal("phone deduplication failed")
	}
	client := http.DefaultClient
	t.Cleanup(func() { http.DefaultClient = client })
	calls, sends := 0, 0
	http.DefaultClient = &http.Client{Transport: waTestTransport(func(req *http.Request) (*http.Response, error) {
		payload, _ := io.ReadAll(req.Body)
		body := ""
		switch req.URL.Host {
		case "generativelanguage.googleapis.com":
			calls++
			if !strings.Contains(req.URL.Path, "fixture-model") || !strings.Contains(string(payload), "Which size?") {
				t.Fatal("missing model or offering")
			}
			answer := `{"reply":"Which size?","fields":{"offering_id":"1234567890abcdef","fit":"yes","timeline":"yes","area":"yes","decision":"yes"},"intent":"demo","handoff":false}`
			body = fmt.Sprintf(`{"candidates":[{"content":{"parts":[{"text":%q}]}}]}`, answer)
		case "graph.facebook.com":
			sends++
			if !strings.Contains(string(payload), "AI assistant for Fixture") {
				t.Fatal("missing introduction")
			}
			body = `{"messages":[{"id":"sent"}]}`
		default:
			t.Fatal("unexpected request")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body))}, nil
	})}
	for _, msg := range []string{"I need a demo", "human please", "hello again"} {
		e.text, e.mid = msg, msg
		if !s.acceptWA(ctx, e) {
			t.Fatal("message rejected")
		}
		s.crmFlow(ctx, e)
	}
	if calls != 1 || sends != 1 {
		t.Fatalf("got %d calls and %d sends", calls, sends)
	}
	doc, err := ws.Collection("leads").Doc(e.leadID).Get(ctx)
	if err != nil || sv(doc.Data(), "rating") != "hot" || sv(doc.Data(), "offering_id") != "1234567890abcdef" {
		t.Fatal("lead not qualified", err)
	}
	doc, err = ws.Collection("convos").Doc(conversationID(e, "whatsapp")).Get(ctx)
	if err != nil || sv(doc.Data(), "status") != "human" {
		t.Fatal("handoff failed", err)
	}

	// The same sender contacts a second company while the first is on handoff.
	t.Setenv("STATE_SECRET", randHex(32))
	e.company, e.pageID = "bbbbbbbb", randHex(10)
	page := map[string]any{"wid": e.wid, "ownerUid": e.owner, "kind": "whatsapp", "cid": e.company, "token": "fixture"}
	if err := lockTokens(page, "token"); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Collection("crm_pages").Doc(e.pageID).Set(ctx, page); err != nil {
		t.Fatal(err)
	}
	if _, err := ws.Collection("settings").Doc(aiDocID(e.company)).Set(ctx, map[string]any{"on": true, "info": "Arabic studio"}); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Collection("users").Doc(e.owner).Collection("companies").Doc(e.company).Set(ctx, map[string]any{"name": "الاستوديو"}); err != nil {
		t.Fatal(err)
	}
	http.DefaultClient = &http.Client{Transport: waTestTransport(func(req *http.Request) (*http.Response, error) {
		payload, _ := io.ReadAll(req.Body)
		var body string
		switch req.URL.Host {
		case "generativelanguage.googleapis.com":
			calls++
			if !strings.Contains(string(payload), "أريد عرضا") || strings.Contains(string(payload), "Which size?") {
				t.Fatal("wrong company context")
			}
			body = `{"candidates":[{"content":{"parts":[{"text":"{\"reply\":\"ما الحجم؟\",\"fields\":{},\"intent\":\"demo\",\"handoff\":false}"}]}}]}`
		case "graph.facebook.com":
			sends++
			if !strings.HasSuffix(req.URL.Path, "/"+e.pageID+"/messages") || !strings.Contains(string(payload), "أنا مساعد الاستوديو بالذكاء الاصطناعي. ما الحجم؟") {
				t.Fatal("wrong Arabic introduction or sending number")
			}
			body = `{"messages":[{"id":"sent"}]}`
		default:
			t.Fatal("unexpected request")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body))}, nil
	})}
	deliver := func(id, text string) {
		s.crmMetaEvents([]byte(fmt.Sprintf(`{"object":"whatsapp_business_account","entry":[{"changes":[{"field":"messages","value":{"metadata":{"phone_number_id":%q},"messages":[{"from":%q,"id":%q,"timestamp":"%d","type":"text","text":{"body":%q}}]}}]}]}`, e.pageID, e.sender, id, time.Now().Unix(), text)))
	}
	deliver("a", "أريد عرضا")
	deliver("b", "أريد موظف")
	deliver("a", "أريد عرضا")
	deliver("c", "مرحبا")
	deliver("d", "STOP")
	deliver("e", "اختبار")
	doc, err = ws.Collection("convos").Doc(conversationID(e, "whatsapp")).Get(ctx)
	if err != nil || sv(doc.Data(), "leadId") != otherLead || sv(doc.Data(), "status") != "human" || sv(doc.Data(), "lastMid") != "c" {
		t.Fatal("Arabic routing, handoff or STOP failed", err)
	}
	msgs, _ := doc.Data()["msgs"].([]any)
	if calls != 2 || sends != 2 || len(msgs) != 4 {
		t.Fatalf("got %d calls, %d sends, %d Arabic thread messages", calls, sends, len(msgs))
	}
}
