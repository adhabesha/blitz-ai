package main

// Run Ads: guided organic-to-paid plan, readiness checks and saved progress.
// This file is ADDITIVE. It does not change any existing handler. It is wired in by one line in main():
//     registerRunAds(mux, s)
// Everything it serves lives under /runads/ (embedded) and /api/runads/.

import (
	"context"
	"crypto/sha256"
	"embed"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"sync"
	"time"
)

//go:embed runads
var runadsFS embed.FS

type raCheck struct {
	ID       string   `json:"id"`
	Status   string   `json:"status"` // ok | warn | fail | unknown
	Verified bool     `json:"verified"`
	Detail   string   `json:"detail"`
	Granted  []string `json:"granted,omitempty"`
	Missing  []string `json:"missing,omitempty"`
}

type raOrganic struct {
	Checked bool           `json:"checked"`
	Window  int            `json:"windowDays"`
	Posts   int            `json:"posts"`
	By      map[string]int `json:"by,omitempty"`
	Notes   []string       `json:"notes,omitempty"`
}

func registerRunAds(mux *http.ServeMux, s *server) {
	static := http.FileServer(http.FS(runadsFS))
	mux.HandleFunc("/runads/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		static.ServeHTTP(w, r)
	})
	mux.HandleFunc("/api/runads/readiness", s.raReadiness)
	mux.HandleFunc("/api/runads/state", s.raState)
	mux.HandleFunc("/api/runads/posts", s.raPosts)
}

// ---------- pure helpers (unit tested) ----------

func raMissing(granted, required []string) []string {
	have := map[string]bool{}
	for _, g := range granted {
		have[g] = true
	}
	var out []string
	for _, r := range required {
		if !have[r] {
			out = append(out, r)
		}
	}
	return out
}

type raAcct struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	AccountStatus int    `json:"account_status"`
	Currency      string `json:"currency"`
	DisableReason int    `json:"disable_reason"`
}

var raAcctStatus = map[int]string{1: "active", 2: "disabled", 3: "unsettled (payment problem)", 7: "pending risk review", 8: "pending settlement", 9: "in grace period", 100: "pending closure", 101: "closed", 201: "any active", 202: "any closed"}

func raEvalAdAccounts(list []raAcct) (raCheck, string) {
	c := raCheck{ID: "meta_ads", Verified: true}
	if len(list) == 0 {
		c.Status, c.Detail = "fail", "This Facebook login can see no ad account. Create one in Business Suite or ask the owner to give you access."
		return c, ""
	}
	for _, a := range list {
		if a.AccountStatus == 1 {
			c.Status = "ok"
			c.Detail = fmt.Sprintf("Active ad account: %s (%s)", a.Name, a.Currency)
			return c, a.ID
		}
	}
	a := list[0]
	st := raAcctStatus[a.AccountStatus]
	if st == "" {
		st = fmt.Sprintf("status %d", a.AccountStatus)
	}
	c.Status = "warn"
	c.Detail = fmt.Sprintf("Ad account %s is %s. Fix this in Ads Manager (billing or a policy review) before running ads.", a.Name, st)
	return c, ""
}

type raPixel struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	LastFired     string `json:"last_fired_time"`
	IsUnavailable bool   `json:"is_unavailable"`
}

func raEvalPixels(list []raPixel, now time.Time) raCheck {
	c := raCheck{ID: "meta_pixel", Verified: true}
	if len(list) == 0 {
		c.Status, c.Detail = "fail", "No Pixel exists on this ad account. Create one in Events Manager."
		return c
	}
	var newest time.Time
	for _, p := range list {
		if p.LastFired == "" {
			continue
		}
		for _, layout := range []string{"2006-01-02T15:04:05-0700", time.RFC3339} {
			if t, err := time.Parse(layout, p.LastFired); err == nil {
				if t.After(newest) {
					newest = t
				}
				break
			}
		}
	}
	switch {
	case newest.IsZero():
		c.Status, c.Detail = "warn", "A Pixel exists but has never fired. Install it through Tag Manager and visit the site once."
	case now.Sub(newest) > 7*24*time.Hour:
		c.Status, c.Detail = "warn", fmt.Sprintf("The Pixel last fired %d days ago. Visit the landing page and check Test Events.", int(now.Sub(newest).Hours()/24))
	default:
		c.Status, c.Detail = "ok", "The Pixel fired in the last 7 days."
	}
	return c
}

type raBiz struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Status string `json:"verification_status"`
}

func raEvalBiz(list []raBiz) raCheck {
	c := raCheck{ID: "meta_bizver", Verified: true}
	if len(list) == 0 {
		c.Status, c.Detail = "warn", "No business account is visible to this login."
		return c
	}
	for _, b := range list {
		if b.Status == "verified" {
			c.Status, c.Detail = "ok", "Business verified: "+b.Name
			return c
		}
	}
	for _, b := range list {
		if b.Status == "pending" || b.Status == "pending_submission" || b.Status == "pending_need_more_info" {
			c.Status, c.Detail = "warn", "Verification for "+b.Name+" is "+strings.ReplaceAll(b.Status, "_", " ")+". You can continue meanwhile."
			return c
		}
	}
	c.Status, c.Detail = "warn", "Business "+list[0].Name+" is not verified. Messaging and lead forms stay limited until it is."
	return c
}

func raClip(s string, n int) string {
	s = strings.TrimSpace(s)
	if len(s) <= n {
		return s
	}
	return s[:n]
}

// ---------- readiness ----------

type raDebug struct {
	Data struct {
		IsValid   bool     `json:"is_valid"`
		Scopes    []string `json:"scopes"`
		ExpiresAt int64    `json:"expires_at"`
	} `json:"data"`
}

func (s *server) raReadiness(w http.ResponseWriter, r *http.Request) {
	uid, err := s.uid(r)
	if err != nil {
		http.Error(w, "unauthorized", 401)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 50*time.Second)
	defer cancel()
	window := 14
	checks := map[string]raCheck{}
	var mu sync.Mutex
	put := func(c raCheck) { mu.Lock(); checks[c.ID] = c; mu.Unlock() }

	var wg sync.WaitGroup
	wg.Add(2)
	var notes []string
	go func() {
		defer wg.Done()
		for _, id := range []string{"facebook", "instagram"} {
			c, _ := s.raProvider(ctx, uid, id)
			put(c)
		}
	}()
	go func() {
		defer wg.Done()
		put(s.raGoogle(ctx, uid))
	}()
	wg.Wait()

	// Ads checks use the Facebook token first, then the Instagram one.
	adTok := ""
	for _, id := range []string{"facebook", "instagram"} {
		if c, ok := checks[id]; ok && c.Status != "fail" && hasScope(c.Granted, "ads_read") {
			if t, err := s.validToken(ctx, uid, provOf(id)); err == nil {
				adTok = t.Access
				break
			}
		}
	}
	var bizTok string
	for _, id := range []string{"facebook", "instagram"} {
		if c, ok := checks[id]; ok && c.Status != "fail" && hasScope(c.Granted, "business_management") {
			if t, err := s.validToken(ctx, uid, provOf(id)); err == nil {
				bizTok = t.Access
				break
			}
		}
	}
	unknown := func(id, why string) raCheck { return raCheck{ID: id, Status: "unknown", Detail: why} }
	if adTok == "" {
		why := "Blitz does not hold the read-only ads_read permission yet, so it cannot see your ad account. Add it to your Meta app configuration and reconnect, or confirm this yourself."
		put(unknown("meta_ads", why))
		put(unknown("meta_pixel", why))
	} else {
		var al struct {
			Data []raAcct `json:"data"`
		}
		q := url.Values{"fields": {"id,name,account_status,currency,disable_reason"}, "limit": {"25"}, "access_token": {adTok}}
		if e := getJSON(ctx, "https://graph.facebook.com/v21.0/me/adaccounts?"+q.Encode(), &al); e != nil {
			put(raCheck{ID: "meta_ads", Status: "unknown", Detail: "Meta did not return your ad accounts: " + raClip(e.Error(), 160)})
			put(unknown("meta_pixel", "Needs the ad account check to work first."))
		} else {
			c, act := raEvalAdAccounts(al.Data)
			put(c)
			if act == "" {
				put(unknown("meta_pixel", "Needs an active ad account first."))
			} else {
				var pl struct {
					Data []raPixel `json:"data"`
				}
				q2 := url.Values{"fields": {"id,name,last_fired_time,is_unavailable"}, "access_token": {adTok}}
				if e := getJSON(ctx, "https://graph.facebook.com/v21.0/"+act+"/adspixels?"+q2.Encode(), &pl); e != nil {
					put(raCheck{ID: "meta_pixel", Status: "unknown", Detail: "Meta did not return the Pixel: " + raClip(e.Error(), 160)})
				} else {
					put(raEvalPixels(pl.Data, time.Now()))
				}
			}
		}
	}
	if bizTok == "" {
		put(unknown("meta_bizver", "Blitz does not hold the read-only business_management permission, so it cannot read verification. Check it in Business Settings > Security Center."))
	} else {
		var bl struct {
			Data []raBiz `json:"data"`
		}
		q := url.Values{"fields": {"id,name,verification_status"}, "limit": {"25"}, "access_token": {bizTok}}
		if e := getJSON(ctx, "https://graph.facebook.com/v21.0/me/businesses?"+q.Encode(), &bl); e != nil {
			put(raCheck{ID: "meta_bizver", Status: "unknown", Detail: "Meta did not return your business: " + raClip(e.Error(), 160)})
		} else {
			put(raEvalBiz(bl.Data))
		}
	}

	org := raOrganic{Window: window}
	if r.URL.Query().Get("organic") == "1" {
		org.Checked = true
		org.By = map[string]int{}
		cut := time.Now().AddDate(0, 0, -window)
		var wg2 sync.WaitGroup
		for _, id := range []string{"facebook", "instagram"} {
			id := id
			wg2.Add(1)
			go func() {
				defer wg2.Done()
				t, e := s.validToken(ctx, uid, provOf(id))
				if e != nil {
					mu.Lock()
					notes = append(notes, id+": not connected, not counted")
					mu.Unlock()
					return
				}
				var sn *socialSnap
				if id == "facebook" {
					sn, e = fetchFacebook(ctx, t.Access)
				} else {
					sn, e = fetchInstagram(ctx, t.Access)
				}
				mu.Lock()
				defer mu.Unlock()
				if e != nil || sn == nil {
					notes = append(notes, id+": posts could not be read ("+raClip(fmt.Sprint(e), 100)+")")
					return
				}
				n := 0
				for _, p := range sn.Posts {
					if p.When.After(cut) {
						n++
					}
				}
				org.By[id] = n
				org.Posts += n
			}()
		}
		wg2.Wait()
		sort.Strings(notes)
		org.Notes = append(notes, "YouTube and LinkedIn posts are not counted here.")
	}

	out := make([]raCheck, 0, len(checks))
	for _, c := range checks {
		out = append(out, c)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"checks": out, "organic": org, "at": time.Now().UTC().Format(time.RFC3339)})
}

func hasScope(list []string, sc string) bool {
	for _, x := range list {
		if x == sc {
			return true
		}
	}
	return false
}

// raProvider checks a Meta-connected provider: connected, token valid, not expiring, scopes granted.
func (s *server) raProvider(ctx context.Context, uid, id string) (raCheck, string) {
	p := provOf(id)
	c := raCheck{ID: id}
	if p == nil {
		c.Status, c.Detail = "fail", "Unknown provider"
		return c, ""
	}
	if !p.configured() {
		c.Status, c.Detail = "fail", p.Name+" is not set up by the owner yet (SETUP-SOCIAL.md: app keys and configuration ID)."
		return c, ""
	}
	t, err := s.validToken(ctx, uid, p)
	if err != nil {
		c.Status, c.Detail = "fail", err.Error()
		return c, ""
	}
	c.Verified = true
	required := []string{"pages_show_list", "pages_read_engagement"}
	if id == "instagram" {
		required = []string{"instagram_basic"}
	}
	var dbg raDebug
	q := url.Values{"input_token": {t.Access}, "access_token": {env(p.IDEnv) + "|" + env(p.SecretEnv)}}
	if e := getJSON(ctx, "https://graph.facebook.com/v21.0/debug_token?"+q.Encode(), &dbg); e != nil {
		c.Status, c.Detail = "warn", "Connected, but Meta would not confirm the token: "+raClip(e.Error(), 140)
		return c, t.Access
	}
	if !dbg.Data.IsValid {
		c.Status, c.Detail = "fail", p.Name+" says the saved token is no longer valid. Disconnect and reconnect it in Connected social."
		return c, t.Access
	}
	c.Granted = dbg.Data.Scopes
	c.Missing = raMissing(dbg.Data.Scopes, required)
	now := time.Now().Unix()
	switch {
	case len(c.Missing) > 0:
		c.Status, c.Detail = "warn", "Connected, but these permissions are missing: "+strings.Join(c.Missing, ", ")+"."
	case dbg.Data.ExpiresAt > 0 && dbg.Data.ExpiresAt-now < 7*86400:
		c.Status, c.Detail = "warn", fmt.Sprintf("Connected, but the token expires in %d days. Reconnect soon.", (dbg.Data.ExpiresAt-now)/86400)
	default:
		c.Status, c.Detail = "ok", "Connected, token valid, required permissions granted."
	}
	return c, t.Access
}

func (s *server) raGoogle(ctx context.Context, uid string) raCheck {
	c := raCheck{ID: "google"}
	if !s.googleConfigured() {
		c.Status, c.Detail = "fail", "Google sign-in is not set up by the owner yet (SETUP.md: GOOGLE_CLIENT_ID and secret)."
		return c
	}
	tok, err := s.accessToken(ctx, uid)
	if err != nil {
		c.Status, c.Detail = "fail", "Google is not connected or the connection expired: "+err.Error()
		return c
	}
	c.Verified = true
	var ti struct {
		Scope string `json:"scope"`
	}
	if e := getJSON(ctx, "https://oauth2.googleapis.com/tokeninfo?"+url.Values{"access_token": {tok}}.Encode(), &ti); e != nil {
		c.Status, c.Detail = "warn", "Connected, but Google would not list the permissions: "+raClip(e.Error(), 120)
		return c
	}
	have := strings.Fields(ti.Scope)
	req := []string{"https://www.googleapis.com/auth/youtube", "https://www.googleapis.com/auth/analytics.readonly", "https://www.googleapis.com/auth/webmasters.readonly"}
	c.Missing = raMissing(have, req)
	if len(c.Missing) > 0 {
		short := make([]string, len(c.Missing))
		for i, m := range c.Missing {
			short[i] = m[strings.LastIndex(m, "/")+1:]
		}
		c.Status, c.Detail = "warn", "Connected, but these permissions are missing: "+strings.Join(short, ", ")+". Reconnect Google."
		return c
	}
	c.Status, c.Detail = "ok", "Connected: YouTube, GA4 and Search Console permissions granted."
	return c
}

// ---------- saved progress and audit log ----------

func (s *server) raState(w http.ResponseWriter, r *http.Request) {
	uid, err := s.uid(r)
	if err != nil {
		http.Error(w, "unauthorized", 401)
		return
	}
	key := "state"
	if ids := selected(r.Context()).IDs; ids != "" {
		key = fmt.Sprintf("state-%x", sha256.Sum256([]byte(ids)))
	}
	ref := s.db.Collection("users").Doc(uid).Collection("runads").Doc(key)
	w.Header().Set("Content-Type", "application/json")
	switch r.Method {
	case http.MethodGet:
		st, lg := "null", "[]"
		if doc, e := ref.Get(r.Context()); e == nil {
			d := doc.Data()
			if v, ok := d["state"].(string); ok && json.Valid([]byte(v)) {
				st = v
			}
			if v, ok := d["log"].(string); ok && json.Valid([]byte(v)) {
				lg = v
			}
		}
		fmt.Fprintf(w, `{"state":%s,"log":%s}`, st, lg)
	case http.MethodPost:
		var in struct {
			State json.RawMessage `json:"state"`
			Event *struct {
				Type   string `json:"type"`
				Step   string `json:"step"`
				Detail string `json:"detail"`
			} `json:"event"`
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 256<<10)).Decode(&in) != nil || !json.Valid(in.State) {
			http.Error(w, "bad request", 400)
			return
		}
		var entries []map[string]string
		if doc, e := ref.Get(r.Context()); e == nil {
			if v, ok := doc.Data()["log"].(string); ok {
				json.Unmarshal([]byte(v), &entries)
			}
		}
		if in.Event != nil && in.Event.Type != "" {
			entries = append(entries, map[string]string{"at": time.Now().UTC().Format(time.RFC3339), "type": raClip(in.Event.Type, 40), "step": raClip(in.Event.Step, 60), "detail": raClip(in.Event.Detail, 400)})
			if len(entries) > 400 {
				entries = entries[len(entries)-400:]
			}
		}
		lb, _ := json.Marshal(entries)
		if _, e := ref.Set(r.Context(), map[string]any{"offering_id": selected(r.Context()).IDs, "state": string(in.State), "log": string(lb), "updatedAt": time.Now()}); e != nil {
			http.Error(w, "db error", 500)
			return
		}
		w.Write([]byte(`{"ok":true}`))
	default:
		http.Error(w, "method not allowed", 405)
	}
}

// ---------- recent posts with their numbers (read-only, from the accounts already connected in Blitz) ----------

type raPostRow struct {
	Platform string  `json:"platform"`
	ID       string  `json:"id"`
	Text     string  `json:"text"`
	URL      string  `json:"url"`
	When     string  `json:"when"`
	Likes    float64 `json:"likes"`
	Comments float64 `json:"comments"`
	Shares   float64 `json:"shares"`
	Views    float64 `json:"views"`
}

func raPostRows(platform string, sn *socialSnap, max int) []raPostRow {
	if sn == nil {
		return nil
	}
	ps := append([]socialPost(nil), sn.Posts...)
	sort.Slice(ps, func(i, j int) bool { return ps[i].When.After(ps[j].When) })
	if len(ps) > max {
		ps = ps[:max]
	}
	out := make([]raPostRow, 0, len(ps))
	for _, p := range ps {
		out = append(out, raPostRow{Platform: platform, ID: p.ID, Text: raClip(p.Text, 140), URL: p.URL, When: p.When.UTC().Format(time.RFC3339), Likes: p.Likes, Comments: p.Comments, Shares: p.Shares, Views: p.Views})
	}
	return out
}

func (s *server) raPosts(w http.ResponseWriter, r *http.Request) {
	uid, err := s.uid(r)
	if err != nil {
		http.Error(w, "unauthorized", 401)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()
	var mu sync.Mutex
	var rows []raPostRow
	var notes []string
	var wg sync.WaitGroup
	for _, id := range []string{"facebook", "instagram", "tiktok"} {
		id := id
		wg.Add(1)
		go func() {
			defer wg.Done()
			t, e := s.validToken(ctx, uid, provOf(id))
			if e != nil {
				mu.Lock()
				notes = append(notes, id+": not connected")
				mu.Unlock()
				return
			}
			var sn *socialSnap
			switch id {
			case "facebook":
				sn, e = fetchFacebook(ctx, t.Access)
			case "instagram":
				sn, e = fetchInstagram(ctx, t.Access)
			default:
				sn, e = fetchTikTok(ctx, t.Access)
			}
			mu.Lock()
			defer mu.Unlock()
			if e != nil || sn == nil {
				notes = append(notes, id+": posts could not be read")
				return
			}
			rows = append(rows, raPostRows(id, sn, 30)...)
		}()
	}
	wg.Wait()
	sort.Strings(notes)
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"posts": rows, "notes": notes})
}
