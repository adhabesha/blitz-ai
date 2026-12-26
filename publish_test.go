package main

import "testing"

func TestPublishMediaFormats(t *testing.T) {
	if !gifExt[".gif"] {
		t.Fatal("GIF uploads must be accepted")
	}
	if typePlats["gif"][0] != "facebook" {
		t.Fatal("GIFs must route to Facebook")
	}
}

func TestPublishPlatformFormatOverride(t *testing.T) {
	sp := pubSpec{
		Type:    "short",
		Formats: map[string]string{"youtube": "video", "instagram": "reel"},
	}
	if got := sp.forPlat("youtube").Type; got != "video" {
		t.Fatalf("YouTube format override = %q", got)
	}
	if got := sp.forPlat("instagram").Type; got != "reel" {
		t.Fatalf("Instagram format override = %q", got)
	}
}
