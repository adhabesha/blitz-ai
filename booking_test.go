package main

import (
	"cloud.google.com/go/firestore"
	"context"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"
)

func TestAppointmentTiming(t *testing.T) {
	now := time.Date(2030, 1, 1, 10, 0, 0, 0, time.UTC)
	for slot, hours := range map[string][]float64{"": {2, 24, 72, 168, 336}, "2030-01-03 10:00": {24, 46, 47.75}} {
		j := newAppointmentJob(flowEvent{}, slot, now)
		times := append([]time.Time{j.Due}, j.Rest...)
		if len(times) != len(hours) {
			t.Fatal(times)
		}
		for i, h := range hours {
			if times[i].Sub(now) != time.Duration(h*60)*time.Minute {
				t.Fatal(times)
			}
		}
	}
	if !(bookingConfig{Slots: "2030-01-01 10:00", Follow: "hello en_US"}).valid() || (bookingConfig{Reminder: "free text here"}).valid() {
		t.Fatal("template validation")
	}
}

func TestAppointmentLifecycle(t *testing.T) {
	if os.Getenv("FIRESTORE_EMULATOR_HOST") != "127.0.0.1:8787" {
		t.Skip("local emulator only")
	}
	ctx := context.Background()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	db, err := firestore.NewClient(ctx, "demo-ficx-pages")
	must(err)
	defer db.Close()
	s := &server{db: db}
	e := flowEvent{wid: randHex(10), company: "aaaaaaaa", pageID: randHex(8), sender: "15550123456", mid: "one", text: "START", at: time.Now(), wa: true, tok: "wa:fixture"}
	slot := time.Now().UTC().Add(48 * time.Hour).Format(slotLayout)
	set := func(ref *firestore.DocumentRef, v any) { _, err := ref.Set(ctx, v); must(err) }
	set(s.bookingSettings(e.wid, e.company), bookingConfig{Slots: slot, Follow: "check_in en_US", Reminder: "visit en_US"})
	set(s.crmWS(e.wid).Collection("settings").Doc(aiDocID(e.company)), map[string]any{"on": true})
	set(db.Collection("crm_pages").Doc(e.pageID), map[string]any{"wid": e.wid, "cid": e.company, "kind": "whatsapp", "token": "fixture"})
	if !s.acceptWA(ctx, e) {
		t.Fatal("start")
	}
	cv := map[string]any{"senderId": e.sender, "cid": e.company, "pageId": e.pageID, "lastMid": e.mid}
	if !strings.Contains(s.offerSlot(ctx, e, cv, "Hello"), slot) {
		t.Fatal("missing slot")
	}
	ref := s.crmWS(e.wid).Collection("convos").Doc(conversationID(e, "whatsapp"))
	set(ref, cv)
	s.startFollow(ctx, e, cv)
	client := http.DefaultClient
	defer func() { http.DefaultClient = client }()
	var sends []string
	http.DefaultClient = &http.Client{Transport: waTestTransport(func(r *http.Request) (*http.Response, error) {
		body, err := io.ReadAll(r.Body)
		must(err)
		sends = append(sends, string(body))
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"messages":[{"id":"sent"}]}`))}, nil
	})}
	dispatch := func() {
		_, err := s.jobRef(e).Update(ctx, []firestore.Update{{Path: "Due", Value: time.Now().Add(-time.Minute)}})
		must(err)
		d, err := s.jobRef(e).Get(ctx)
		must(err)
		must(s.dispatchAppointment(ctx, d))
		must(s.dispatchAppointment(ctx, d))
	}
	dispatch()
	if len(sends) != 1 || !strings.Contains(sends[0], "check_in") {
		t.Fatal("follow-up")
	}
	e.mid, e.text = "two", "hello"
	if !s.acceptWA(ctx, e) {
		t.Fatal("reply")
	}
	dispatch()
	if len(sends) != 1 {
		t.Fatal("sent after reply")
	}
	e.mid, e.text = "three", "BOOK"
	if !s.acceptWA(ctx, e) {
		t.Fatal("booking")
	}
	s.crmFlow(ctx, e)
	if len(sends) != 2 || !strings.Contains(sends[1], "confirmed") {
		t.Fatal("confirmation")
	}
	other := e
	other.sender = "15550123457"
	if !s.acceptWA(ctx, other) || s.reserveSlot(ctx, other, slot) == nil {
		t.Fatal("double booking")
	}
	dispatch()
	if len(sends) != 3 || !strings.Contains(sends[2], "visit") {
		t.Fatal("reminder")
	}
	e.text, e.mid = "STOP", "four"
	s.acceptWA(ctx, e)
	if _, err = s.jobRef(e).Get(ctx); status.Code(err) != codes.NotFound {
		t.Fatal("STOP did not cancel")
	}
}
