package main

import (
	"context"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/temoto/robotstxt"
	"golang.org/x/net/html"
)

const finderAgent = "FicxFinder"

var finderSlots = make(chan struct{}, 4)
var finderTel = regexp.MustCompile("^[+]?[0-9 ()-]{7,24}$")

func enrichPublic(ctx context.Context, rows []prospect) {
	var wg sync.WaitGroup
	for i := range rows {
		wg.Add(1)
		go func(p *prospect) {
			defer wg.Done()
			select {
			case finderSlots <- struct{}{}:
				defer func() { <-finderSlots }()
			case <-ctx.Done():
				return
			}
			short, cancel := context.WithTimeout(ctx, 14*time.Second)
			defer cancel()
			publicContact(short, p, safeClient.Transport)
		}(&rows[i])
	}
	wg.Wait()
}

// HTTPS only. The shared transport checks resolved addresses before dialing.
// Follow canonical www redirects only, checking each destination against robots.
func publicContact(ctx context.Context, p *prospect, transport http.RoundTripper) {
	if !finderDomain.MatchString(p.Domain) {
		return
	}
	client := &http.Client{Transport: transport, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	get := func(raw string) (int, string, string) {
		req, err := http.NewRequestWithContext(ctx, "GET", raw, nil)
		if err != nil {
			return 0, "", ""
		}
		req.Header.Set("User-Agent", finderAgent+"/1.0")
		resp, err := client.Do(req)
		if err != nil {
			return 0, "", ""
		}
		defer resp.Body.Close()
		body, err := io.ReadAll(io.LimitReader(resp.Body, 768<<10))
		if err != nil || len(body) >= 768<<10 && strings.HasSuffix(raw, "/robots.txt") {
			return 0, "", ""
		}
		return resp.StatusCode, string(body), resp.Header.Get("Location")
	}
	base := "https://" + p.Domain
	redirected := false
	for attempt := 0; attempt < 2; attempt++ {
		code, body, location := get(base + "/robots.txt")
		if code == 404 || code == 410 {
			body = ""
		} else if code != 200 {
			if attempt == 0 && code >= 300 && code < 400 && location == "https://www."+p.Domain+"/robots.txt" {
				base = "https://www." + p.Domain
				continue
			}
			return
		}
		robots, err := robotstxt.FromString(body)
		if err != nil {
			return
		}
		rules := robots.FindGroup(finderAgent)
		for _, path := range []string{"/", "/contact", "/contact-us", "/about", "/team"} {
			if !rules.Test(path) {
				continue
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(max(300*time.Millisecond, rules.CrawlDelay)):
			}
			code, body, location = get(base + path)
			if code == 401 || code == 403 || code == 429 || code == 0 || code >= 500 {
				return
			}
			if code >= 300 && code < 400 {
				if path == "/" && attempt == 0 && strings.TrimSuffix(location, "/") == "https://www."+p.Domain {
					base = "https://www." + p.Domain
					redirected = true
					break
				}
				if location == path+"/" && rules.Test(location) && rules.CrawlDelay == 0 && path != "/" {
					path = location
					code, body, _ = get(base + path)
				}
			}
			if code != 200 {
				continue
			}
			readPublicContact(p, body, base+path)
			if p.Email != "" && (p.Phone != "" || path != "/") {
				return
			}
		}
		if !redirected {
			return
		}
	}
}

func readPublicContact(p *prospect, body, source string) {
	doc, err := html.Parse(strings.NewReader(body))
	if err != nil {
		return
	}
	parts := strings.Fields(strings.ToLower(p.Name))
	for node := range doc.Descendants() {
		if node.Type == html.ElementNode && node.Data == "a" {
			for _, a := range node.Attr {
				if a.Key != "href" {
					continue
				}
				link, err := url.Parse(strings.TrimSpace(a.Val))
				if err != nil {
					continue
				}
				if link.Scheme == "tel" && p.Phone == "" && finderTel.MatchString(link.Opaque) {
					p.Phone = link.Opaque
					p.PhoneSource = source
				}
			}
		}
		var text string
		if node.Type == html.TextNode {
			if node.Parent == nil {
				continue
			}
			switch node.Parent.Data {
			case "script", "style", "noscript", "template", "head", "title":
				continue
			}
			text = node.Data
		} else if node.Type == html.ElementNode && node.Data == "a" {
			for _, a := range node.Attr {
				if a.Key == "href" && strings.HasPrefix(strings.ToLower(a.Val), "mailto:") {
					text, _, _ = strings.Cut(a.Val[7:], "?")
				}
			}
		}
		for _, email := range reEmailFind.FindAllString(strings.ToLower(text), 8) {
			local, domain, _ := strings.Cut(email, "@")
			if domain != p.Domain || len(email) > 160 {
				continue
			}
			if len(parts) >= 2 && (local == parts[0]+"."+parts[len(parts)-1] || local == parts[0]+parts[len(parts)-1]) {
				p.Email, p.EmailStatus, p.EmailSource = email, "Published work email (check identity)", source
			} else if p.Email == "" {
				switch local {
				case "info", "contact", "hello", "sales", "office", "enquiries", "inquiries", "business", "team", "partnerships", "marketing", "support", "admin", "mail", "reception":
					p.Email, p.EmailStatus, p.EmailSource = email, "Company inbox", source
				}
			}
		}
	}
}
