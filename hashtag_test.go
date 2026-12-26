package main

import "testing"

func TestNormalizeHashtagsPlatformCaps(t *testing.T) {
	tags := []string{"#Business", "#IT", "#HRSoftware", "#DubaiPayroll", "#WPS", "#HR", "#Payroll", "#Compliance", "#Employees", "#Software"}
	got, _ := normalizeHashtags("instagram", "Dubai HR software", tags, 15)
	if len(got) != 10 {
		t.Fatalf("Instagram should normalize to 10 hashtags, got %d: %v", len(got), got)
	}
	got, _ = normalizeHashtags("tiktok", "HR software", tags, 15)
	if len(got) < 3 || len(got) > 5 {
		t.Fatalf("TikTok should use 3-5 hashtags, got %d: %v", len(got), got)
	}
	got, _ = normalizeHashtags("x", "HR software", tags, 10)
	if len(got) > 2 {
		t.Fatalf("X should use at most 2 hashtags, got %d: %v", len(got), got)
	}
}

func TestNormalizeHashtagsRemovesDuplicatesAndSpam(t *testing.T) {
	got, _ := normalizeHashtags("facebook", "Dubai payroll", []string{"#Business", "#business", "#FYP", "#DubaiPayroll", "#DubaiPayroll"}, 3)
	for i, tag := range got {
		if i > 0 && tag == got[i-1] {
			t.Fatalf("duplicate hashtag: %v", got)
		}
	}
	if len(got) > 3 {
		t.Fatalf("Facebook should use at most 3 hashtags, got %v", got)
	}
}
