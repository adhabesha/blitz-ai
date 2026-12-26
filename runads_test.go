package main

import (
	"testing"
	"time"
)

func TestRaMissing(t *testing.T) {
	got := raMissing([]string{"pages_show_list"}, []string{"pages_show_list", "pages_read_engagement"})
	if len(got) != 1 || got[0] != "pages_read_engagement" {
		t.Fatalf("got %v", got)
	}
	if len(raMissing(nil, nil)) != 0 {
		t.Fatal("empty should be empty")
	}
}

func TestRaEvalAdAccounts(t *testing.T) {
	if c, _ := raEvalAdAccounts(nil); c.Status != "fail" {
		t.Fatalf("no accounts should fail, got %s", c.Status)
	}
	c, id := raEvalAdAccounts([]raAcct{{ID: "act_1", Name: "A", AccountStatus: 2}, {ID: "act_2", Name: "B", AccountStatus: 1, Currency: "AED"}})
	if c.Status != "ok" || id != "act_2" {
		t.Fatalf("want ok/act_2 got %s/%s", c.Status, id)
	}
	c, id = raEvalAdAccounts([]raAcct{{ID: "act_1", Name: "A", AccountStatus: 3}})
	if c.Status != "warn" || id != "" {
		t.Fatalf("unsettled should warn, got %s/%s", c.Status, id)
	}
}

func TestRaEvalPixels(t *testing.T) {
	now := time.Date(2026, 12, 20, 12, 0, 0, 0, time.UTC)
	if raEvalPixels(nil, now).Status != "fail" {
		t.Fatal("none -> fail")
	}
	if raEvalPixels([]raPixel{{ID: "1"}}, now).Status != "warn" {
		t.Fatal("never fired -> warn")
	}
	if raEvalPixels([]raPixel{{ID: "1", LastFired: "2026-12-19T10:00:00+0000"}}, now).Status != "ok" {
		t.Fatal("recent -> ok")
	}
	if raEvalPixels([]raPixel{{ID: "1", LastFired: "2026-11-01T10:00:00+0000"}}, now).Status != "warn" {
		t.Fatal("old -> warn")
	}
}

func TestRaEvalBiz(t *testing.T) {
	if raEvalBiz([]raBiz{{Name: "X", Status: "verified"}}).Status != "ok" {
		t.Fatal("verified -> ok")
	}
	if raEvalBiz([]raBiz{{Name: "X", Status: "not_verified"}}).Status != "warn" {
		t.Fatal("not verified -> warn")
	}
	if raEvalBiz([]raBiz{{Name: "X", Status: "pending"}}).Status != "warn" {
		t.Fatal("pending -> warn")
	}
}

func TestRaPostRows(t *testing.T) {
	now := time.Now()
	sn := &socialSnap{Posts: []socialPost{{ID: "a", Text: "old", When: now.Add(-48 * time.Hour), Likes: 1}, {ID: "b", Text: "new", When: now, Likes: 9, Views: 100}, {ID: "c", When: now.Add(-24 * time.Hour)}}}
	rows := raPostRows("instagram", sn, 2)
	if len(rows) != 2 || rows[0].ID != "b" || rows[1].ID != "c" || rows[0].Views != 100 || rows[0].Platform != "instagram" {
		t.Fatalf("got %+v", rows)
	}
	if raPostRows("x", nil, 5) != nil {
		t.Fatal("nil snap -> nil")
	}
}
