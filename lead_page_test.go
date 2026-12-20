package main

import (
	"net/url"
	"strings"
	"testing"
)

func sampleDesign() leadDesign {
	return leadDesign{
		Company: "Test & Co", Site: "https://company.test/", Headline: "Bring your idea to life",
		FormTitle: "Request a quote", Button: "Get a quote", Notice: "We use these details to reply.",
		Thanks: "Request received", Next: "We will email you.",
		Fields: []leadQuestion{
			{Key: "contact", Kind: "email", Label: "Email", Required: true},
			{Key: "quantity", Kind: "number", Label: "Units", Required: true},
			{Key: "service", Kind: "select", Label: "Service", Options: "Repair\nInstallation", Required: true},
			{Key: "agree", Kind: "checkbox", Label: "Contact me", Required: true},
			{Key: "timing", Kind: "radio", Label: "Timing", Options: "Soon\nLater"},
		},
	}
}

func TestLeadTemplate(t *testing.T) {
	p := sampleDesign()
	p.Intro = "<script>bad()</script>"
	p.Blocks = []leadBlock{{Kind: "faq", Title: "How long?", Body: "About a week."}}
	screen := leadScreen{leadDesign: p, Values: url.Values{"answer_service": {"Installation"}, "utm_source": {"meta"}}}
	out, err := screen.html()
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"Test &amp; Co", "How long?", `name="answer_contact" type="email"`, `value="Installation" selected`, `name="utm_source" value="meta"`, `&lt;script&gt;`} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %s", want)
		}
	}
	if strings.Contains(out, "#ZgotmplZ") || strings.Contains(out, "<script>bad") {
		t.Fatal("unsafe output")
	}
	screen.Confirmation = true
	out, err = screen.html()
	if err != nil || !strings.Contains(out, p.Thanks) || strings.Contains(out, "<form") {
		t.Fatal("wrong confirmation", err)
	}
}

func TestLeadAnswers(t *testing.T) {
	p := sampleDesign()
	if err := p.validate(true); err != nil {
		t.Fatal(err)
	}
	form := url.Values{"answer_contact": {"visitor@example.com"}, "answer_quantity": {"1.5"}, "answer_service": {"Installation"}, "answer_agree": {"Yes"}, "campaign": {"spoof"}, "cid": {"wrong"}, "utm_source": {"meta"}}
	l, all, e := p.answers(form)
	if e != nil || sv(l, "email") != "visitor@example.com" || !strings.Contains(all, "Units — 1.5") {
		t.Fatal(e, all)
	}
	tagLead(l, form, map[string]any{"cid": "right", "tag": "campaign-a"}, "id")
	if sv(l, "cid") != "right" || sv(l, "campaign") != "campaign-a" || sv(l, "utmSource") != "meta" {
		t.Fatal(l)
	}
	for k, v := range map[string]string{"answer_contact": "bad", "answer_service": "Unknown", "answer_quantity": "NaN", "answer_agree": ""} {
		old := form.Get(k)
		form.Set(k, v)
		if _, _, err := p.answers(form); err == nil {
			t.Error("invalid answer accepted", k)
		}
		form.Set(k, old)
	}
}

func TestPagePublishingValidation(t *testing.T) {
	for _, edit := range []func(*leadDesign){
		func(p *leadDesign) { p.Logo = "data:image/svg+xml;base64,AA==" },
		func(p *leadDesign) { p.Site = "javascript:alert(1)" },
		func(p *leadDesign) { p.ActionURL = "https://example.org/" },
		func(p *leadDesign) { p.Fields[0].Required = false },
		func(p *leadDesign) { p.Fields[2].Options = "Single" },
		func(p *leadDesign) { p.Fields[1].Key = "contact" },
		func(p *leadDesign) { p.Blocks = []leadBlock{{Kind: "image"}} },
	} {
		p := sampleDesign()
		edit(&p)
		if p.validate(true) == nil {
			t.Fatal("accepted invalid design")
		}
	}
}
