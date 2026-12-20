package main

import "testing"

func TestRgNormSplit(t *testing.T) {
	got := rgNormSplit(map[string]float64{"meta": 3, "linkedin": 2, "x": 9}, 5000, []string{"meta", "linkedin"})
	if got["meta"] != 3000 || got["linkedin"] != 2000 || len(got) != 2 {
		t.Fatalf("bad split %v", got)
	}
	eq := rgNormSplit(nil, 100, []string{"a", "b", "c"})
	if eq["a"]+eq["b"]+eq["c"] != 100 {
		t.Fatalf("equal split must add up: %v", eq)
	}
	if len(rgNormSplit(nil, 0, []string{"a"})) != 0 {
		t.Fatal("zero total must give nothing")
	}
}

func TestRgRules(t *testing.T) {
	has := func(f []rgFinding, level string) bool {
		for _, x := range f {
			if x.Level == level {
				return true
			}
		}
		return false
	}
	if !has(rgRules([]rgActual{{Channel: "meta", Days: 3, Spend: 20}}, 5000, 50), "wait") {
		t.Fatal("too early must wait")
	}
	if !has(rgRules([]rgActual{{Channel: "meta", Days: 7, Spend: 300, Impressions: 10000, Clicks: 50, Results: 5}}, 5000, 200), "stop") {
		t.Fatal("CTR 0.5% on meta must stop")
	}
	if !has(rgRules([]rgActual{{Channel: "linkedin", Days: 7, Spend: 300, Impressions: 10000, Clicks: 50, Results: 10, Qualified: 5}}, 2000, 40), "scale") {
		t.Fatal("good CPL must scale")
	}
	if !has(rgRules([]rgActual{{Channel: "meta", Days: 8, Spend: 400, Impressions: 20000, Clicks: 300, Results: 10, Qualified: 2}}, 5000, 100), "change") {
		t.Fatal("under 1 in 4 qualified must change audience")
	}
	if !has(rgRules([]rgActual{{Channel: "meta", Days: 8, Spend: 400, Impressions: 20000, Clicks: 300, Results: 10, SheetResults: 5}}, 5000, 100), "pause") {
		t.Fatal("sheet mismatch over 20% must pause")
	}
	if !has(rgRules([]rgActual{{Channel: "meta", Days: 8, Spend: 1000, Impressions: 20000, Clicks: 300, Results: 2}}, 5000, 100), "stop") {
		t.Fatal("cost more than double target must stop")
	}
}

func TestRgJSON(t *testing.T) {
	if rgJSON("```json\n{\"a\":1}\n```") != "{\"a\":1}" {
		t.Fatal("fences must be stripped")
	}
}
