package main

import "testing"

func TestCampaignWorkspace(t *testing.T) {
	if campaignOwner("user", "") != "user" || campaignOwner("user", "brand") != "user~brand" ||
		campaignOwner("user~brand", "brand") != "user~brand" || flightKey.MatchString("../state") {
		t.Fatal("company or campaign isolation failed")
	}
	if !validCampaignRange("2026-01-01", "2026-01-07") || validCampaignRange("2026-02-05", "2026-01-01") ||
		validCampaignRange("2026-01-01", "2026-12-31") || validCampaignRange("bad", "2026-12-01") {
		t.Fatal("invalid reporting period")
	}
	if campaignInMessage("Hello [ficx:Q1-ad_1]") != "q1-ad_1" || campaignInMessage("[ficx:../]") != "" {
		t.Fatal("WhatsApp attribution")
	}
}

func TestCampaignCounts(t *testing.T) {
	p := perfRow{LinkClicks: "12", Clicks: "21", Spend: "41.5", Actions: []actVal{
		{Type: "lead", Value: "4"}, {Type: "onsite_conversion.lead_grouped", Value: "4"},
		{Type: "purchase", Value: "1"}, {Type: "onsite_conversion.messaging_conversation_started_7d", Value: "2"},
	}}
	m := campaignFigures(p)
	if m["clicks"] != 12.0 || m["leads"] != 4.0 || m["chats"] != 2.0 || m["purchases"] != 1.0 {
		t.Fatalf("unexpected counts %v", m)
	}
	for _, row := range []rgActual{
		{Days: 7, Spend: 5, Results: 20, Compared: true},
		{Days: 7, Spend: 5, Results: 20, Qualified: 2},
		{Days: 1, Spend: 100, Results: 8},
	} {
		for _, finding := range rgRules([]rgActual{row}, 100, 50) {
			if finding.Level == "scale" {
				t.Error("scale suggestion despite tracking, timing or quality issue")
			}
		}
	}
}
