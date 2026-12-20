package main

import (
	"bytes"
	"encoding/base64"
	"errors"
	"fmt"
	"html/template"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// Only the typed public fields below are rendered. The CRM, campaign and
// account identifiers live in the server-side publication record.
type leadBlock struct {
	Kind  string `json:"kind"`
	Title string `json:"title"`
	Body  string `json:"body"`
	Image string `json:"image"`
	Alt   string `json:"alt"`
}

type leadDesign struct {
	Layout      string         `json:"layout"`
	Font        string         `json:"font"`
	Blocks      []leadBlock    `json:"blocks"`
	Company     string         `json:"company"`
	Site        string         `json:"site"`
	Logo        string         `json:"logo"`
	Photo       string         `json:"photo"`
	Alt         string         `json:"alt"`
	Color       string         `json:"color"`
	Kicker      string         `json:"kicker"`
	Headline    string         `json:"headline"`
	Intro       string         `json:"intro"`
	Benefits    string         `json:"benefits"`
	Quote       string         `json:"quote"`
	Attribution string         `json:"attribution"`
	FormTitle   string         `json:"formTitle"`
	Hint        string         `json:"hint"`
	Fields      []leadQuestion `json:"fields"`
	Button      string         `json:"button"`
	Notice      string         `json:"notice"`
	Privacy     string         `json:"privacy"`
	Thanks      string         `json:"thanks"`
	Next        string         `json:"next"`
	Action      string         `json:"action"`
	ActionURL   string         `json:"actionURL"`
	WhatsApp    string         `json:"whatsapp"`
}

type leadQuestion struct {
	Key         string `json:"key"`
	Kind        string `json:"kind"`
	Label       string `json:"label"`
	Placeholder string `json:"placeholder"`
	Options     string `json:"options"`
	Required    bool   `json:"required"`
}

var (
	pageIDPattern  = regexp.MustCompile(`^[a-f0-9]{32}$`)
	pageFieldKey   = regexp.MustCompile(`^[a-z][a-z0-9_]{0,39}$`)
	pageTagPattern = regexp.MustCompile(`^[a-z0-9_-]{1,80}$`)
	pagePhone      = regexp.MustCompile(`^[+0-9 ()-]{7,40}$`)
	pageWA         = regexp.MustCompile(`^[1-9][0-9]{6,14}$`)
	pageTypes      = map[string]bool{"name": true, "company": true, "email": true, "tel": true, "text": true, "textarea": true, "number": true, "select": true, "radio": true, "checkbox": true, "date": true}
)

func pageLines(v string) []string {
	var items []string
	for _, line := range strings.Split(v, "\n") {
		if line = strings.TrimSpace(line); line != "" {
			items = append(items, line)
		}
	}
	return items
}

func pageImage(v string) bool {
	if v == "" {
		return true
	}
	head, data, ok := strings.Cut(v, ",")
	if !ok || (head != "data:image/jpeg;base64" && head != "data:image/png;base64") {
		return false
	}
	b, err := base64.StdEncoding.DecodeString(data)
	if err != nil {
		return false
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(b))
	if err != nil || cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > 2000 || cfg.Height > 2000 || head != "data:image/"+format+";base64" {
		return false
	}
	_, _, err = image.Decode(bytes.NewReader(b))
	return err == nil
}

func pageLink(raw string) bool {
	if raw == "" {
		return true
	}
	u, err := url.Parse(raw)
	return err == nil && u.Scheme == "https" && u.Hostname() != "" && u.User == nil && !strings.ContainsAny(raw, "\r\n\\ ") && len(raw) <= 1500
}

func (p leadDesign) validate(publishing bool) error {
	size := len(p.Logo) + len(p.Photo)
	if len(p.Blocks) > 10 {
		return errors.New("Keep the page to 10 extra sections.")
	}
	for _, b := range p.Blocks {
		if b.Kind != "text" && b.Kind != "image" && b.Kind != "faq" && b.Kind != "list" {
			return errors.New("Unknown section type.")
		}
		size += len(b.Image)
		if !pageImage(b.Image) {
			return errors.New("Use a JPG or PNG section image.")
		}
		if publishing && b.Kind == "image" && (b.Image == "" || strings.TrimSpace(b.Alt) == "") {
			return errors.New("Add an image and description to each image section.")
		}
		if publishing && b.Kind != "image" && (strings.TrimSpace(b.Title) == "" || strings.TrimSpace(b.Body) == "") {
			return errors.New("Complete the heading and text in every extra section.")
		}
	}
	if size > 680000 || !pageImage(p.Logo) || !pageImage(p.Photo) {
		return errors.New("Choose a smaller JPG or PNG for the logo or photo.")
	}
	if len(p.Fields) > 14 || len(p.Benefits) > 1800 || len(p.Headline) > 640 || len(p.Company) > 480 {
		return errors.New("Use up to 14 questions and shorter page text.")
	}
	seen := map[string]bool{}
	hasContact := false
	for _, f := range p.Fields {
		if !pageFieldKey.MatchString(f.Key) || seen[f.Key] || !pageTypes[f.Kind] {
			return errors.New("Each question needs a unique field and supported type.")
		}
		seen[f.Key] = true
		if f.Kind == "name" || f.Kind == "email" || f.Kind == "tel" || f.Kind == "company" {
			if seen["type:"+f.Kind] {
				return errors.New("Use just one field for each CRM contact detail.")
			}
			seen["type:"+f.Kind] = true
		}
		if f.Required && (f.Kind == "email" || f.Kind == "tel") {
			hasContact = true
		}
		if !publishing {
			continue
		}
		if strings.TrimSpace(f.Label) == "" || utf8.RuneCountInString(f.Label) > 160 {
			return errors.New("Give every field a short label.")
		}
		if f.Kind == "radio" || f.Kind == "select" {
			values := pageLines(f.Options)
			if len(values) < 2 || len(values) > 30 {
				return fmt.Errorf("Enter 2 to 30 choices for %s, one per line.", f.Label)
			}
			items := map[string]bool{}
			for _, opt := range values {
				if items[opt] || utf8.RuneCountInString(opt) > 120 {
					return errors.New("Keep choices distinct and under 121 characters.")
				}
				items[opt] = true
			}
		}
	}
	if !publishing {
		return nil
	}
	if !hasContact {
		return errors.New("Make either Email or Phone required so your team can follow up.")
	}
	for _, s := range []string{p.Company, p.Headline, p.FormTitle, p.Button, p.Notice, p.Thanks, p.Next} {
		if strings.TrimSpace(s) == "" {
			return errors.New("Complete company, headline, form title, button, privacy note and thank-you text.")
		}
	}
	if !pageLink(p.Site) || !pageLink(p.Privacy) || !pageLink(p.ActionURL) {
		return errors.New("Website, privacy and next-step links must use a complete https:// address.")
	}
	if (p.Action == "") != (p.ActionURL == "") {
		return errors.New("Provide both the next-step button label and its link, or leave both blank.")
	}
	if p.WhatsApp != "" && !pageWA.MatchString(p.WhatsApp) {
		return errors.New("Enter a WhatsApp number with country code, using 7 to 15 digits.")
	}
	if p.Quote != "" && strings.TrimSpace(p.Attribution) == "" {
		return errors.New("Add the source of your testimonial or remove the quote.")
	}
	if p.Photo != "" && strings.TrimSpace(p.Alt) == "" {
		return errors.New("Describe the offer image for visitors using screen readers.")
	}
	return nil
}

type leadScreen struct {
	leadDesign
	Preview, Confirmation              bool
	Path, Tag, Receipt, Version, Error string
	Values                             url.Values
}

func (m leadScreen) Input(key string) string { return m.Values.Get("answer_" + key) }

var leadTemplate = template.Must(template.New("lead-page.html").Funcs(template.FuncMap{
	"lines":  pageLines,
	"asset":  func(data string) template.URL { return template.URL(data) }, // validated, raster uploads only
	"linkOK": pageLink,
	"inputType": func(k string) string {
		if k == "name" || k == "company" {
			return "text"
		}
		return k
	},
	"autofill": func(k string) string {
		switch k {
		case "name", "email", "tel":
			return k
		case "company":
			return "organization"
		}
		return "off"
	},
}).ParseFS(rgFS, "runadsgen/lead-page.html"))

func (m leadScreen) html() (string, error) {
	var buf bytes.Buffer
	err := leadTemplate.Execute(&buf, m)
	return buf.String(), err
}

func (p leadDesign) answers(form url.Values) (map[string]any, string, error) {
	lead := map[string]any{"source": "web_form", "formName": clip(p.FormTitle, 160)}
	var answers []string
	for _, f := range p.Fields {
		v := strings.TrimSpace(form.Get("answer_" + f.Key))
		if f.Required && v == "" {
			return nil, "", fmt.Errorf("Please complete %s.", f.Label)
		}
		if v == "" && f.Kind != "checkbox" {
			continue
		}
		valid := true
		limit := 250
		switch f.Kind {
		case "name", "company":
			limit = 120
			lead[f.Kind] = v
		case "email":
			limit = 160
			valid = reEmailOK.MatchString(v)
			lead["email"] = strings.ToLower(v)
		case "tel":
			valid = pagePhone.MatchString(v) && len(normPhone(v)) >= 7 && len(normPhone(v)) <= 15
			lead["phone"] = v
		case "number":
			n, e := strconv.ParseFloat(v, 64)
			valid = e == nil && n >= -1e15 && n <= 1e15
		case "date":
			_, e := time.Parse("2006-01-02", v)
			valid = e == nil
		case "select", "radio":
			valid = false
			for _, o := range pageLines(f.Options) {
				if v == o {
					valid = true
					break
				}
			}
		case "checkbox":
			valid = v == "Yes" || v == ""
			if v == "" {
				v = "No"
			}
		case "textarea":
			limit = 1000
		}
		if !valid || utf8.RuneCountInString(v) > limit {
			return nil, "", fmt.Errorf("Please check the answer for %s.", f.Label)
		}
		answers = append(answers, f.Label+" — "+v)
	}
	if sv(lead, "email") == "" && sv(lead, "phone") == "" {
		return nil, "", errors.New("Please provide your email or phone number.")
	}
	if sv(lead, "name") == "" {
		lead["name"] = firstNonEmptyStr(sv(lead, "email"), sv(lead, "phone"))
	}
	full := strings.Join(answers, "\n")
	lead["notes"] = ctext(full, 3000)
	return lead, full, nil
}
