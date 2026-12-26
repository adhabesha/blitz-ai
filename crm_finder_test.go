package main

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestFinderPublicSources(t *testing.T) {
	rows, err := parseFinder(`{"companies":[
 {"company":"Test","domain":"https://www.example.test/team","name":"Avery Bell","email":"madeup@example.test","phone":"12345678"},
 {"company":"Duplicate","domain":"example.test"},
 {"company":"Invalid","domain":"127.0.0.1"},
 {"company":"Second","domain":"other.test"}]}`, 2, "ai")
	if err != nil || len(rows) != 2 || rows[0].Email != "" || rows[0].Phone != "" || rows[1].Company != "Second" {
		t.Fatal(rows, err)
	}
	p := &rows[0]
	publicContact(context.Background(), p, waTestTransport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Host != "example.test" || r.URL.Scheme != "https" {
			t.Fatal(r.URL)
		}
		var body string
		switch r.URL.Path {
		case "/robots.txt":
			body = "User-agent: *\nDisallow: /contact\n"
		case "/":
			body = `<script>sales@example.test</script>info@other.test <a href="tel:+123456789">Phone</a>`
		case "/about":
			body = `<a href="mailto:hello@example.test">Contact</a> avery.bell@example.test`
		default:
			t.Fatal("Unexpected page", r.URL)
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body))}, nil
	}))
	if p.Email != "avery.bell@example.test" || p.Phone != "+123456789" || p.EmailSource != "https://example.test/about" || p.PhoneSource != "https://example.test/" {
		t.Fatal(p)
	}
}

func TestFinderNoGuessing(t *testing.T) {
	p := prospect{Domain: "example.test"}
	readPublicContact(&p, `<script>info@example.test</script> random@example.test sales@other.test`, "https://example.test/")
	if p.Email != "" {
		t.Fatal(p)
	}
	readPublicContact(&p, `<a href="mailto:INFO@example.test?subject=test">Contact</a>`, "https://example.test/")
	if p.Email != "info@example.test" || p.EmailStatus != "Company inbox" {
		t.Fatal(p)
	}
}
