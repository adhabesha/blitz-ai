package main

import (
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func TestOfferingScope(t *testing.T) {
	p := companySetup{Knowledge: "private reply instructions", Offerings: []offering{
		{Name: "First", Active: true, URL: "https://example.test/first", Keywords: "flowers", Audience: "gardeners"},
		{Name: "Excluded", Active: true}, {Name: "Inactive"}, {Name: "Last", Active: true},
	}}
	data := map[string]any{"name": "Studio", "setup": p}
	options := choices(data)
	if len(options) != 3 {
		t.Fatal(options)
	}
	ids := options[0].ID + "," + options[2].ID
	req := httptest.NewRequest("GET", "/", nil)
	req.Header.Set("X-Offerings", ids)
	if err := selectOfferings(req, data); err != nil {
		t.Fatal(err)
	}
	v := selected(req.Context())
	for _, want := range []string{"Studio", "First", "Last", "example.test/first", "gardeners", "flowers"} {
		if !strings.Contains(v.Prompt, want) {
			t.Fatal("missing", want)
		}
	}
	for _, bad := range []string{"private reply instructions", "Excluded", "Inactive"} {
		if strings.Contains(v.Prompt, bad) {
			t.Fatal("unexpected", bad)
		}
	}
	if v.IDs != ids || matchesOffering(req.Context(), options[1].ID) || !matchesOffering(req.Context(), options[2].ID) {
		t.Fatal("wrong tags")
	}
	req.Header.Set("X-Offerings", profile(data).Offerings[2].ID)
	if selectOfferings(req, data) == nil {
		t.Fatal("accepted inactive offering")
	}
	req.Header.Del("X-Offerings")
	if selectOfferings(req, data) != nil || !strings.Contains(selected(req.Context()).Prompt, "Excluded") || !matchesOffering(req.Context(), "") {
		t.Fatal("whole company")
	}
}

func TestOfferingAttribution(t *testing.T) {
	ids := "1111111111111111,2222222222222222"
	link := campaignLink("https://wa.me/123456789?text=Hello&utm_source=existing#section", "spring", ids)
	u, err := url.Parse(campaignLink(link, "spring", ids))
	if err != nil {
		t.Fatal(err)
	}
	q := u.Query()
	if q.Get("utm_source") != "existing" || q.Get("utm_medium") != "paid-social" || q.Get("utm_campaign") != "spring" || q.Get("offering_id") != ids || u.Fragment != "section" {
		t.Fatal(q)
	}
	if campaignInMessage(q.Get("text")) != "spring" || q.Get("text") != "Hello [ficx:spring] [offers:"+ids+"]" {
		t.Fatal(q)
	}
	lead := map[string]any{}
	q.Set("offering_id", "other")
	tagLead(lead, q, map[string]any{"offering_id": ids, "tag": "spring"}, "page")
	if lead["offering_id"] != ids || lead["campaign"] != "spring" {
		t.Fatal(lead)
	}
}
