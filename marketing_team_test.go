package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"cloud.google.com/go/firestore"
)

func TestActionApproval(t *testing.T) {
	for _, header := range []string{"", "/api/ads/action", "/api/publish"} {
		r := httptest.NewRequest("POST", "/api/publish", nil)
		r.Header.Set("X-Approved", header)
		w := httptest.NewRecorder()
		requireApproval(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) })(w, r)
		if (w.Code == 204) != (header == r.URL.Path) {
			t.Fatal(header, w.Code)
		}
	}
}

func TestMarketingCalendar(t *testing.T) {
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
	c := &crmReq{ctx: context.WithValue(ctx, selectionKey{}, selection{IDs: "a"}), wid: randHex(10), cid: "one", role: "marketing"}
	calls := 0
	request := func(method, body string, code int) int {
		w := httptest.NewRecorder()
		r := httptest.NewRequest(method, "/api/crm/marketing?month=2026-05", strings.NewReader(body))
		s.marketingCalendar(w, r, c, func(ctx context.Context, prompt string) (string, error) {
			calls++
			if selected(ctx).IDs != "a" || !strings.Contains(prompt, "Brief:") {
				t.Fatal(prompt)
			}
			return "Example draft", nil
		})
		if w.Code != code {
			t.Fatal(w.Code, w.Body.String())
		}
		if method == "GET" && code == 200 {
			var result struct{ Items []map[string]any }
			if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
				t.Fatal(err)
			}
			return len(result.Items)
		}
		return 0
	}
	for role := range marketingRoles {
		request("POST", `{"role":"`+role+`","brief":"Example","date":"2026-05-01"}`, 200)
	}
	request("POST", `{"role":"Publisher","brief":"Example","date":"2026-05-01"}`, 400)
	c.role = "viewer"
	request("POST", `{"role":"Analyst","brief":"Example","date":"2026-05-01"}`, 403)
	if request("GET", "", 200) != 7 || calls != 7 {
		t.Fatal("expected seven drafts and seven calls")
	}
	c.cid = "two"
	if request("GET", "", 200) != 0 {
		t.Fatal("company leak")
	}
	c.cid = "one"
	c.ctx = context.WithValue(ctx, selectionKey{}, selection{IDs: "b"})
	if request("GET", "", 200) != 0 {
		t.Fatal("offering leak")
	}
}
