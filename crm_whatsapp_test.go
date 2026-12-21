package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"

	"cloud.google.com/go/firestore"
)

type waTestTransport func(*http.Request) (*http.Response, error)

func (fn waTestTransport) RoundTrip(r *http.Request) (*http.Response, error) { return fn(r) }

func TestWhatsAppSendAndRecovery(t *testing.T) {
	client := http.DefaultClient
	t.Cleanup(func() { http.DefaultClient = client })
	status := 400
	body := `{"error":{"message":"(#131030) Recipient phone number not in allowed list","code":131030,"error_data":{"details":"untrusted provider text"}}}`
	http.DefaultClient = &http.Client{Transport: waTestTransport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path != "/v21.0/123456789/messages" || r.URL.RawQuery != "" || r.Header.Get("Authorization") != "Bearer fixture" {
			t.Fatal("incorrect test sender or authorization")
		}
		var data struct{ To string }
		if json.NewDecoder(r.Body).Decode(&data) != nil || data.To != "15550123456" {
			t.Fatal("incorrect recipient")
		}
		return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(body))}, nil
	})}
	s := &server{}
	ctx := context.Background()
	e := flowEvent{wa: true, tok: "wa:fixture", pageID: "123456789", sender: "+1 555 012 3456"}
	cv := map[string]any{"channel": "whatsapp", "status": "open"}
	steps := []any{map[string]any{"type": "message", "text": "Test reply"}}
	s.flowRun(ctx, e, cv, "", steps, 0, "")
	if cv["lastError"] != waFailure(131030) || cv["status"] != "error" || cv["msgs"] != nil {
		t.Fatalf("failed reply incorrectly recorded: %v", cv)
	}
	cv["awaiting"] = "email"
	s.flowAnswer(ctx, e, cv, "")
	if cv["msgs"] != nil || cv["lastError"] != waFailure(131030) {
		t.Fatal("failed validation prompt recorded as sent")
	}
	status, body = 200, `{}`
	if waSend(ctx, "fixture", e.pageID, e.sender, "Test") == nil {
		t.Fatal("unconfirmed reply recorded as sent")
	}
	body = `{"messages":[{"id":"wamid.fixture"}]}`
	s.flowRun(ctx, e, cv, "", steps, 0, "")
	if cv["lastError"] != nil || cv["status"] != "done" || len(cv["msgs"].([]any)) != 1 {
		t.Fatalf("old failure still active: %v", cv)
	}
}

func TestWhatsAppStoredErrors(t *testing.T) {
	for _, raw := range []string{
		`Message failed: status 400: {"error":{"message":"(#131030) Recipient phone number not in allowed list","error_data":{"details":"Add recipient phone`,
		`Message failed: status 400: {"error":{"code":131030,"type":"OAuthException"}}`,
		waFailure(131030),
	} {
		cv := map[string]any{"status": "error", "lastError": raw}
		if msg := waChatError(cv); msg != waFailure(131030) || !strings.Contains(msg, "verify") || strings.Contains(msg, "24-hour") {
			t.Fatalf("wrong advice: %s", msg)
		}
		cv["status"] = "human"
		if waChatError(cv) != "" {
			t.Fatal("old failure displayed after a manual reply")
		}
	}
}

func TestWhatsAppConversationSender(t *testing.T) {
	e := flowEvent{wa: true, pageID: "123", sender: "456"}
	first := conversationID(e, "whatsapp")
	e.pageID = "789"
	if conversationID(e, "whatsapp") == first {
		t.Fatal("different sending numbers share a conversation")
	}
	e.company = "company"
	if conversationID(e, "whatsapp") != "company:789:whatsapp:456" {
		t.Fatal("company conversation key changed")
	}
}

func TestWhatsAppLegacyThreadIsolation(t *testing.T) {
	if os.Getenv("FIRESTORE_EMULATOR_HOST") != "127.0.0.1:8787" {
		t.Skip("Firestore emulator only")
	}
	ctx := context.Background()
	db, err := firestore.NewClient(ctx, "demo-ficx-pages")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := &server{db: db}
	e := flowEvent{wid: randHex(10), wa: true, sender: "15550123456", pageID: "111", mid: "first", text: "Test"}
	threads := s.crmWS(e.wid).Collection("convos")
	legacy := threads.Doc("whatsapp:" + e.sender)
	if _, err := legacy.Set(ctx, map[string]any{"pageId": e.pageID, "channel": "whatsapp"}); err != nil {
		t.Fatal(err)
	}
	s.crmFlow(ctx, e)
	e.pageID, e.mid = "222", "second"
	s.crmFlow(ctx, e)
	s.crmFlow(ctx, e) // Redelivery must not duplicate the incoming message.
	for id, mid := range map[string]string{legacy.ID: "first", conversationID(e, "whatsapp"): "second"} {
		doc, err := threads.Doc(id).Get(ctx)
		if err != nil {
			t.Fatal(err)
		}
		msgs, _ := doc.Data()["msgs"].([]any)
		if sv(doc.Data(), "lastMid") != mid || len(msgs) != 1 {
			t.Fatalf("wrong messages for thread %s: %v", id, doc.Data())
		}
	}
}
