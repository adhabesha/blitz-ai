package main

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"cloud.google.com/go/firestore"
)

func TestDailyReportDates(t *testing.T) {
	now := time.Date(2026, 3, 1, 1, 0, 0, 0, time.UTC)
	p, ok := reportPeriod(httptest.NewRequest("GET", "/?days=1&through=2026-02-28", nil), now)
	if !ok || !p.contains(p.from) || p.contains(p.end) || p.contains(p.from.Add(-1)) || p.end.Sub(p.from) != 24*time.Hour {
		t.Fatal(p)
	}
	for _, q := range []string{"days=-1", "through=2026-02-29", "through=2026-03-02"} {
		if _, ok := reportPeriod(httptest.NewRequest("GET", "/?"+q, nil), now); ok {
			t.Fatal(q)
		}
	}
}

func TestSalesReportFirestore(t *testing.T) {
	if os.Getenv("FIRESTORE_EMULATOR_HOST") != "127.0.0.1:8787" {
		t.Skip("Local Firestore only")
	}
	ctx := context.WithValue(context.Background(), selectionKey{}, selection{IDs: "first"})
	db, err := firestore.NewClient(ctx, "demo-ficx-"+randHex(5))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := server{db: db}
	c := &crmReq{s: &s, ctx: ctx, wid: "workspace", cid: "company", scope: "all"}
	ws := s.crmWS(c.wid)
	put := func(ref *firestore.DocumentRef, data map[string]any) {
		if _, err := ref.Set(ctx, data); err != nil {
			t.Fatal(err)
		}
	}
	now := time.Date(2025, 6, 2, 12, 0, 0, 0, time.UTC)
	for _, id := range []string{"first", "second", "foreign"} {
		cid, tag := "company", id
		if id == "foreign" {
			cid, tag = "other", "first"
		}
		put(ws.Collection("leads").Doc(id), map[string]any{"cid": cid, "createdAt": now, "status": "converted", "offering_id": tag})
		put(ws.Collection("deals").Doc(id), map[string]any{"cid": cid, "leadId": id, "stage": "won", "value": 500, "createdAt": now, "closedAt": now})
		put(s.bookingSettings(c.wid, cid).Collection("reserved").Doc(id), map[string]any{"createdAt": now, "leadId": id})
	}
	for i, v := range []int{100, 125} {
		at := now.AddDate(0, i-2, 0)
		put(ws.Collection("deals").NewDoc(), map[string]any{"cid": "company", "offering_id": "first", "stage": "won", "createdAt": at, "closedAt": at, "value": v})
	}
	w := httptest.NewRecorder()
	s.salesDashboard(w, httptest.NewRequest("GET", "/?days=1&through=2025-06-02", nil), c)
	var report struct {
		KPIs  map[string]float64
		Daily []map[string]any
	}
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &report) != nil {
		t.Fatal(w.Code, w.Body.String())
	}
	if len(report.Daily) != 1 || report.Daily[0]["date"] != "2025-06-02" {
		t.Fatal(report.Daily)
	}
	for _, field := range []string{"leads", "qualified", "appointments", "won", "revenue"} {
		if report.Daily[0][field] != report.KPIs[field] {
			t.Errorf("%s daily mismatch: %v", field, report.Daily)
		}
	}
	for key, want := range map[string]float64{"leads": 1, "qualified": 1, "appointments": 1, "won": 1, "revenue": 500, "monthlyGrowth": 25, "leadConv": 100} {
		if report.KPIs[key] != want {
			t.Errorf("%s got %v want %v", key, report.KPIs[key], want)
		}
	}
}
