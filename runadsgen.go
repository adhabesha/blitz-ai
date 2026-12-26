package main

// Run Ads General: a generic organic-to-paid / paid-ads strategy menu for ANY connected account.
// ADDITIVE: this file changes no existing handler. It is wired in by one line in main():
//     registerRunAdsGen(mux, s)
// Everything it serves lives under /runadsgen/ (embedded) and /api/rag/.

import (
	"bytes"
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"sync"
	"time"
)

//go:embed runadsgen
var rgFS embed.FS

func registerRunAdsGen(mux *http.ServeMux, s *server) {
	registerLeadPages(mux, s)
	static := http.FileServer(http.FS(rgFS))
	mux.HandleFunc("/runadsgen/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		static.ServeHTTP(w, r)
	})
	mux.HandleFunc("/api/rag/context", s.rgContext)
	mux.HandleFunc("/api/rag/state", s.rgState)
	mux.HandleFunc("/api/rag/performance", s.rgPerformance)
	mux.HandleFunc("/api/rag/plan", s.rgPlan)
	mux.HandleFunc("/api/rag/script", s.rgScript)
}

// ---------- pure helpers (unit tested) ----------

func rgClip(s string, n int) string {
	s = strings.TrimSpace(s)
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n])
}

func rgJSON(s string) string {
	i, j := strings.Index(s, "{"), strings.LastIndex(s, "}")
	if i < 0 || j < i {
		return s
	}
	return s[i : j+1]
}

// rgNormSplit keeps only allowed channels, drops negatives, and scales the split to the total.
// If nothing usable is given it splits equally. Amounts are whole numbers that add up to total.
func rgNormSplit(in map[string]float64, total float64, channels []string) map[string]float64 {
	out := map[string]float64{}
	if total <= 0 || len(channels) == 0 {
		return out
	}
	sum := 0.0
	for _, c := range channels {
		if v := in[c]; v > 0 {
			sum += v
		}
	}
	for _, c := range channels {
		if sum <= 0 {
			out[c] = total / float64(len(channels))
		} else if v := in[c]; v > 0 {
			out[c] = total * v / sum
		}
	}
	keys := make([]string, 0, len(out))
	for k := range out {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	left := total
	for i, k := range keys {
		if i == len(keys)-1 {
			out[k] = math.Round(left)
		} else {
			out[k] = math.Round(out[k])
			left -= out[k]
		}
	}
	return out
}

type rgActual struct {
	Week         int     `json:"week"`
	Channel      string  `json:"channel"`
	Days         float64 `json:"days"`
	Spend        float64 `json:"spend"`
	Impressions  float64 `json:"impressions"`
	Clicks       float64 `json:"clicks"`
	Results      float64 `json:"results"`
	Qualified    float64 `json:"qualified"`
	Outcomes     float64 `json:"outcomes"`
	Metric       string  `json:"metric,omitempty"`
	SheetResults float64 `json:"sheetResults"`
	Compared     bool    `json:"compared"`
}

type rgFinding struct {
	Channel string `json:"channel"`
	Week    int    `json:"week"`
	Level   string `json:"level"` // wait | stop | scale | change | pause | warn | ok
	Rule    string `json:"rule"`
	Action  string `json:"action"`
}

func rgCTRFloor(ch string) float64 {
	switch ch {
	case "linkedin":
		return 0.3
	case "meta", "facebook", "instagram":
		return 0.8
	}
	return 0.5 // Ficx default: the guide gives no floor for other channels
}

// rgRules applies the stop / scale rules of the campaign guide (Part 13) to the numbers the user typed.
// budget is the monthly budget, target the wanted cost per result (0 = not set yet).
func rgRules(list []rgActual, budget, target float64) []rgFinding {
	var out []rgFinding
	for _, a := range list {
		f := func(level, rule, action string) {
			out = append(out, rgFinding{Channel: a.Channel, Week: a.Week, Level: level, Rule: rule, Action: action})
		}
		if (a.Compared || a.SheetResults > 0) && math.Abs(a.SheetResults-a.Results) > 0.2*a.Results {
			f("pause", "Lead counts differ by more than 20%.", "Check dates, campaign labels, duplicate leads and missing events before changing spend.")
			continue
		}
		if a.Spend <= 0 {
			f("warn", "No spend recorded.", "Check the payment method, whether the ad is still In review, whether the audience is too narrow, and whether the budget is under the platform minimum.")
			continue
		}
		judged := a.Days >= 7 || (budget > 0 && a.Spend >= 0.05*budget)
		if !judged {
			f("wait", "Judge an ad only after 7 days or after about 5% of the monthly budget is spent.", "Do nothing yet. Do not edit the ad set during its first 72 hours except to pause it.")
			continue
		}
		stopped := false
		if a.Impressions > 0 {
			ctr := a.Clicks / a.Impressions * 100
			if fl := rgCTRFloor(a.Channel); ctr < fl {
				stopped = true
				f("stop", fmt.Sprintf("CTR %.2f%% is below the %.1f%% floor for %s.", ctr, fl, a.Channel), "Pause this ad. Change the first line or the first 3 seconds, not the audience.")
			}
		}
		cpl := 0.0
		if a.Results > 0 {
			cpl = a.Spend / a.Results
		}
		if a.Results == 0 {
			f("warn", "Spend but no results after the judging point.", "Check that the tracking fires on the thank-you page (Part 14), then fix the hook and the offer before adding budget.")
		}
		if target > 0 && cpl > 2*target {
			stopped = true
			f("stop", fmt.Sprintf("Cost per result %.2f is more than double the target %.2f.", cpl, target), "Pause it and replace the weakest ad before spending more.")
		}
		if !stopped && a.Days >= 3 && (a.Metric != "" && a.Metric != "leads" || a.Results < 10 || a.Qualified/a.Results >= 0.25) && target > 0 && a.Results > 0 && cpl <= target {
			f("scale", fmt.Sprintf("Cost per result %.2f is at or below the target %.2f.", cpl, target), "Raise the daily budget of this ad set by 20%, no more, and no more often than every 3 days.")
		}
		if (a.Metric == "" || a.Metric == "leads") && a.Results >= 10 && a.Qualified/a.Results < 0.25 {
			f("change", fmt.Sprintf("Only %.0f of %.0f results were qualified (under 1 in 4).", a.Qualified, a.Results), "Change the audience and name the right customer in the ad. Do not change the budget.")
		}
	}
	if target <= 0 && len(list) > 0 {
		out = append(out, rgFinding{Level: "warn", Rule: "No target cost per result is set.", Action: "After week 2 set it from your real numbers and your deal value, then the cost rules start working."})
	}
	return out
}

// ---------- Gemini (JSON mode, or Google Search grounding) ----------

type rgSource struct {
	Title string `json:"title"`
	URL   string `json:"url"`
}

var rgDay = struct {
	sync.Mutex
	m map[string]int
}{m: map[string]int{}}

func rgTake(uid string, max int) bool {
	k := uid + time.Now().UTC().Format("2006-01-02")
	rgDay.Lock()
	defer rgDay.Unlock()
	if rgDay.m[k] >= max {
		return false
	}
	rgDay.m[k]++
	return true
}

func rgGemini(ctx context.Context, prompt string, search bool) (string, []rgSource, error) {
	prompt += selected(ctx).Prompt
	gc := map[string]any{"temperature": 0.7}
	req := map[string]any{"contents": []any{map[string]any{"parts": []any{map[string]string{"text": prompt}}}}}
	if search {
		req["tools"] = []any{map[string]any{"google_search": map[string]any{}}}
	} else {
		gc["responseMimeType"] = "application/json"
	}
	req["generationConfig"] = gc
	body, _ := json.Marshal(req)
	u := "https://generativelanguage.googleapis.com/v1beta/models/" + geminiModel() + ":generateContent"
	hr, _ := http.NewRequestWithContext(ctx, http.MethodPost, u, bytes.NewReader(body))
	hr.Header.Set("Content-Type", "application/json")
	hr.Header.Set("x-goog-api-key", env("GEMINI_API_KEY"))
	resp, err := http.DefaultClient.Do(hr)
	if err != nil {
		return "", nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusTooManyRequests {
		return "", nil, errRate
	}
	if resp.StatusCode != http.StatusOK {
		return "", nil, fmt.Errorf("gemini status %d", resp.StatusCode)
	}
	var out struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text string `json:"text"`
				} `json:"parts"`
			} `json:"content"`
			Grounding struct {
				Chunks []struct {
					Web struct {
						URI   string `json:"uri"`
						Title string `json:"title"`
					} `json:"web"`
				} `json:"groundingChunks"`
			} `json:"groundingMetadata"`
		} `json:"candidates"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil || len(out.Candidates) == 0 {
		return "", nil, errors.New("empty gemini reply")
	}
	var sb strings.Builder
	for _, p := range out.Candidates[0].Content.Parts {
		sb.WriteString(p.Text)
	}
	if strings.TrimSpace(sb.String()) == "" {
		return "", nil, errors.New("empty gemini reply")
	}
	var src []rgSource
	seen := map[string]bool{}
	for _, c := range out.Candidates[0].Grounding.Chunks {
		if c.Web.URI != "" && !seen[c.Web.URI] && len(src) < 8 {
			seen[c.Web.URI] = true
			src = append(src, rgSource{Title: rgClip(c.Web.Title, 120), URL: c.Web.URI})
		}
	}
	return sb.String(), src, nil
}

func rgAIFail(w http.ResponseWriter, err error) {
	if errors.Is(err, errRate) {
		http.Error(w, "The free AI quota is busy right now. Try again in a minute.", 429)
		return
	}
	http.Error(w, "AI request failed. Try again.", 502)
}

// ---------- connected accounts (read from what is already connected: no new sign-in) ----------

type rgAdAcct struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Status   int    `json:"account_status"`
	Currency string `json:"currency"`
}

type rgAcct struct {
	ID         string   `json:"id"`
	Name       string   `json:"name"`
	Configured bool     `json:"configured"`
	Connected  bool     `json:"connected"`
	Status     string   `json:"status"` // ok | warn | off
	Detail     string   `json:"detail"`
	Handle     string   `json:"handle,omitempty"`
	Followers  float64  `json:"followers,omitempty"`
	Posts30    int      `json:"posts30,omitempty"`
	AvgLikes   float64  `json:"avgLikes,omitempty"`
	AvgComm    float64  `json:"avgComments,omitempty"`
	AvgViews   float64  `json:"avgViews,omitempty"`
	Recent     []string `json:"recent,omitempty"`
}

type rgContextOut struct {
	Accounts []rgAcct   `json:"accounts"`
	AdAccts  []rgAdAcct `json:"adAccounts"`
	AdNote   string     `json:"adNote,omitempty"`
}

func rgSummarize(a *rgAcct, sn *socialSnap) {
	a.Handle, a.Followers = sn.Handle, sn.Followers
	cut := time.Now().AddDate(0, 0, -30)
	var l, c, v float64
	n := 0
	for _, p := range sn.Posts {
		if p.When.After(cut) {
			a.Posts30++
		}
		l += p.Likes
		c += p.Comments
		v += p.Views
		n++
		if len(a.Recent) < 4 && strings.TrimSpace(p.Text) != "" {
			a.Recent = append(a.Recent, rgClip(p.Text, 120))
		}
	}
	if n > 0 {
		a.AvgLikes, a.AvgComm, a.AvgViews = math.Round(l/float64(n)), math.Round(c/float64(n)), math.Round(v/float64(n))
	}
}

func (s *server) rgAccounts(ctx context.Context, uid string) rgContextOut {
	out := rgContextOut{Accounts: []rgAcct{}, AdAccts: []rgAdAcct{}}
	var mu sync.Mutex
	var wg sync.WaitGroup
	var reads []func()
	metaTok := ""
	for _, id := range []string{"facebook", "instagram", "tiktok"} {
		p := provOf(id)
		if p == nil {
			continue
		}
		a := rgAcct{ID: id, Name: p.Name, Configured: p.configured(), Status: "off"}
		if !a.Configured {
			a.Detail = "The owner has not set up " + p.Name + " yet (SETUP-SOCIAL.md)."
			out.Accounts = append(out.Accounts, a)
			continue
		}
		t, err := s.validToken(ctx, uid, p)
		if err != nil {
			a.Detail = err.Error()
			out.Accounts = append(out.Accounts, a)
			continue
		}
		a.Connected, a.Status, a.Detail = true, "ok", "Connected. Ficx reuses this connection; you do not need to connect again."
		if (id == "facebook" || id == "instagram") && metaTok == "" {
			metaTok = t.Access
		}
		i := len(out.Accounts)
		out.Accounts = append(out.Accounts, a)
		if id == "facebook" || id == "instagram" {
			wg.Add(1)
			reads = append(reads, func() {
				tok := t.Access
				defer wg.Done()
				var sn *socialSnap
				var e error
				if id == "facebook" {
					sn, e = fetchFacebook(ctx, tok)
				} else {
					sn, e = fetchInstagram(ctx, tok)
				}
				mu.Lock()
				defer mu.Unlock()
				if e != nil || sn == nil {
					out.Accounts[i].Status = "warn"
					out.Accounts[i].Detail = "Connected, but the latest posts could not be read right now."
					return
				}
				rgSummarize(&out.Accounts[i], sn)
			})
		}
	}
	g := rgAcct{ID: "google", Name: "Google (YouTube, Analytics, Search Console)", Configured: s.googleConfigured(), Status: "off"}
	if !g.Configured {
		g.Detail = "The owner has not set up Google yet (SETUP.md)."
	} else if _, err := s.accessToken(ctx, uid); err != nil {
		g.Detail = "Not connected, or the connection expired."
	} else {
		g.Connected, g.Status, g.Detail = true, "ok", "Connected. Ficx reuses this connection."
	}
	out.Accounts = append(out.Accounts, g)
	for _, read := range reads {
		go read()
	}
	wg.Wait()
	if metaTok != "" {
		var al struct {
			Data []rgAdAcct `json:"data"`
		}
		q := url.Values{"fields": {"id,name,account_status,currency"}, "limit": {"25"}, "access_token": {metaTok}}
		if e := getJSON(ctx, "https://graph.facebook.com/v21.0/me/adaccounts?"+q.Encode(), &al); e != nil {
			out.AdNote = "Ficx cannot read your Meta ad accounts with the current permission (ads_read). The plan still works."
		} else {
			out.AdAccts = al.Data
		}
	}
	return out
}

func (s *server) rgContext(w http.ResponseWriter, r *http.Request) {
	uid, err := s.uid(r)
	if err != nil {
		http.Error(w, "unauthorized", 401)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 40*time.Second)
	defer cancel()
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(s.rgAccounts(ctx, uid))
}

// ---------- the plan: analyse, evaluate, 90 days ----------

type rgBrief struct {
	Name      string   `json:"name"`
	URL       string   `json:"url"`
	Goal      string   `json:"goal"`
	Audience  string   `json:"audience"`
	Countries string   `json:"countries"`
	Currency  string   `json:"currency"`
	Budget    float64  `json:"budget"`
	Cap       float64  `json:"cap"`
	Target    float64  `json:"target"`
	Title     string   `json:"title"`
	Text      string   `json:"text"`
	Notes     string   `json:"notes"`
	Channels  []string `json:"channels"` // meta, tiktok, google, linkedin, other
}

type rgPlanIn struct {
	Stage   string          `json:"stage"` // analyze | evaluate | ninety
	Brief   rgBrief         `json:"brief"`
	Plan    json.RawMessage `json:"plan"`
	Actuals []rgActual      `json:"actuals"`
	Week    int             `json:"week"`
}

const rgGuide = `Method (from the campaign step-by-step guide, generalised to any business):
1. Accounts and access first (business portfolio, ad account with the right currency and time zone, payment method, Page and Instagram linked).
2. Follow the chosen destination. For a website, use a short form and a separate thank-you page. For WhatsApp, connect the number in Ficx Lead sources and test a tagged conversation in Chats. For a Ficx hosted form, test the CRM record.
3. For websites only, track through a tag manager: analytics tag, the ad platform pixel or insight tag, a result event fired on the thank-you page, tested before spending.
4. UTM labels on every link (source, medium, campaign, content) in lowercase.
5. Use Ficx CRM and the campaign review to track leads (date, name, contact, source, campaign, content, first reply time, qualified Y/N, outcome) and a weekly scorecard (spend, impressions, clicks, CTR, CPC, results, cost per result, qualified, outcomes, cost per outcome).
6. Three ad messages to test (a video or reel, a carousel or checklist, and an angle such as a deadline, penalty, benefit or proof). Change one thing at a time.
7. Launch per channel with the objective that matches the goal; campaigns start PAUSED until the owner activates them; start with the smallest sensible daily budget.
8. Routine: reply to every lead fast, update the sheet daily; use Track results to refresh Meta and record one week at a time. Record other providers manually.
Rules: judge an ad only after 7 days or about 5% of the monthly budget; stop if CTR is below 0.8% (Meta) or 0.3% (LinkedIn) or cost per result is more than double the target; scale a winner by 20% every 3 days; if fewer than 1 in 4 results is qualified after 10, change the audience not the budget; if CTR is low change the hook; pause everything if the sheet and the platform disagree by more than 20%; never edit an ad set in its first 72 hours except to pause it.
Troubleshooting: no events in test mode, tag inactive, no spend, low CTR, results but none qualified, ad rejected.`

func rgBriefText(b rgBrief, spend float64) string {
	return fmt.Sprintf("Advertising: %s\nWebsite: %s\nGoal: %s\nAudience: %s\nCountries: %s\nCurrency: %s\nMonthly budget the owner approved: %.0f (hard cap %.0f)\nTarget cost per result: %.2f (0 means not set)\nAd title idea: %s\nAd text idea: %s\nOwner notes: %s\nChannels the owner wants: %s",
		rgClip(b.Name, 200), rgClip(b.URL, 200), rgClip(b.Goal, 60), rgClip(b.Audience, 400), rgClip(b.Countries, 120), rgClip(b.Currency, 8), spend, b.Cap, b.Target,
		rgClip(b.Title, 200), rgClip(b.Text, 400), rgClip(b.Notes, 600), strings.Join(b.Channels, ", "))
}

func rgAccountText(list []rgAcct) string {
	var sb strings.Builder
	for _, a := range list {
		if !a.Connected {
			continue
		}
		fmt.Fprintf(&sb, "- %s connected", a.Name)
		if a.Handle != "" {
			fmt.Fprintf(&sb, ", handle %s, followers %.0f, posts in 30 days %d, average likes %.0f, comments %.0f, views %.0f", a.Handle, a.Followers, a.Posts30, a.AvgLikes, a.AvgComm, a.AvgViews)
		}
		if len(a.Recent) > 0 {
			fmt.Fprintf(&sb, ", recent posts: %s", strings.Join(a.Recent, " | "))
		}
		sb.WriteString("\n")
	}
	if sb.Len() == 0 {
		return "No account is connected yet; plan from the brief only and say so.\n"
	}
	return sb.String()
}

func (s *server) rgPlan(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", 405)
		return
	}
	uid, err := s.uid(r)
	if err != nil {
		http.Error(w, "unauthorized", 401)
		return
	}
	var in rgPlanIn
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 400<<10)).Decode(&in) != nil {
		http.Error(w, "bad request", 400)
		return
	}
	b := in.Brief
	if strings.TrimSpace(b.Name) == "" || b.Budget <= 0 {
		http.Error(w, "Say what you are advertising and set a monthly budget first.", 400)
		return
	}
	spend := b.Budget
	if b.Cap > 0 && spend > b.Cap {
		spend = b.Cap // the cap the owner approved always wins
	}
	chans := []string{}
	for _, c := range b.Channels {
		if c = strings.ToLower(strings.TrimSpace(c)); c != "" {
			chans = append(chans, c)
		}
	}
	if len(chans) == 0 {
		http.Error(w, "Choose at least one channel (a connected account or another channel).", 400)
		return
	}
	b.Channels = chans
	if !rgTake(uid, 40) {
		http.Error(w, "Daily Run Ads General limit reached (40). Try again tomorrow.", 429)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 55*time.Second)
	defer cancel()
	// Account metrics are optional. Keep time for generating the plan even
	// when a connected provider is slow, and don't return a partial refresh.
	readCtx, stopRead := context.WithTimeout(ctx, 10*time.Second)
	acc := s.rgAccounts(readCtx, uid)
	refreshed := readCtx.Err() == nil
	stopRead()
	evidence := "Account refresh timed out. Plan from the brief only and say so.\n"
	if refreshed {
		evidence = rgAccountText(acc.Accounts)
	}
	head := "You are a senior paid-ads strategist. Be concrete, honest and specific to this business. Never invent facts, prices, awards, statistics or results. Where a number is an assumption say so in the text. Money is real: Ficx creates paused Meta traffic or awareness image ads and requires a separate confirmation to activate. For native Leads, messaging or other providers use the provider launch guide. Respect the planning limit. Never suggest raising spend while tracking or lead quality is uncertain.\n\n" + rgGuide + "\n\nBRIEF\n" + rgBriefText(b, spend) + "\n\nMEASURED FROM THE OWNER'S CONNECTED ACCOUNTS\n" + evidence
	stepShape := `{"id":"","title":"","how":"exact click-by-click or copy-paste text","needs":["facebook"|"instagram"|"tiktok"|"google"|"linkedin"|"none"],"link":"https://... (official page, optional)"}`
	var prompt string
	switch in.Stage {
	case "analyze":
		prompt = head + fmt.Sprintf(`

TASK: analyse the brief and the measured account data, then build a 4-week plan that follows the method order (accounts, landing page and thank-you page, tracking, UTMs, sheet, creatives, launch, routine, rules).
Return ONLY JSON of this shape:
{"summary":"3-5 sentences: what is strong, what is weak, what to do first",
"audience":{"primary":"","targeting":["..."],"exclusions":["..."]},
"channels":[{"id":"one of %s","why":""}],
"split":{"<channel id>":<amount in %s that adds up to %.0f>},
"dailyBudget":{"<channel id>":<amount per day>},
"target":{"costPerResult":<number>,"explain":"how it was set and that it must be rechecked after week 2"},
"risks":["..."],
"weeks":[{"week":1,"title":"","goal":"","steps":[%s],"kpis":[{"name":"","target":""}],"decision":"the stop or continue rule at the end of this week"}],
"adIdeas":[{"title":"max 40 characters","description":"max 30 characters","hook":"first line or first 3 seconds"}]}
Rules: exactly 4 weeks, 4 to 7 steps each. Use only the channels listed in the brief. The split must add up to %.0f. Week 1 is foundations and a small test only; no paid money before the tracking test passes. Give 3 adIdeas.`,
			strings.Join(chans, ", "), b.Currency, spend, stepShape, spend)
	case "evaluate":
		fs := rgRules(in.Actuals, spend, b.Target)
		fb, _ := json.Marshal(fs)
		ab, _ := json.Marshal(in.Actuals)
		prompt = head + "\n\nCURRENT PLAN (JSON)\n" + rgClip(string(in.Plan), 9000) + "\n\nNUMBERS THE OWNER ENTERED\n" + rgClip(string(ab), 4000) + "\n\nRULE ENGINE FINDINGS (these are facts computed by Ficx; do not contradict them)\n" + string(fb) + fmt.Sprintf(`

TASK: evaluate the results so far and decide the next step for week %d. Explain what the numbers mean in plain words and what to do next.
Return ONLY JSON:
{"verdict":"continue"|"adjust"|"pause","headline":"one sentence","whatWorked":["..."],"whatToChange":[{"change":"","why":""}],"budgetMoves":[{"channel":"","change":"","why":""}],"nextWeek":{"week":%d,"title":"","goal":"","steps":[%s],"kpis":[{"name":"","target":""}],"decision":""},"newTarget":<number or 0>}`,
			in.Week+1, in.Week+1, stepShape)
	case "ninety":
		fs := rgRules(in.Actuals, spend, b.Target)
		fb, _ := json.Marshal(fs)
		ab, _ := json.Marshal(in.Actuals)
		prompt = head + "\n\nPLAN SO FAR (JSON)\n" + rgClip(string(in.Plan), 7000) + "\n\nALL NUMBERS ENTERED\n" + rgClip(string(ab), 5000) + "\n\nRULE ENGINE FINDINGS\n" + string(fb) + fmt.Sprintf(`

TASK: the first 4 weeks are done. Build days 31-60 and days 61-90 from the real numbers. Keep winners, cut losers, test one new variable at a time, and keep total monthly spend within %.0f unless the numbers justify asking the owner to approve more (say so and never exceed the cap yourself).
Return ONLY JSON:
{"summary":"","phases":[{"id":"d31_60","label":"Days 31-60","goal":"","split":{"<channel>":<amount>},"steps":[%s],"kpis":[{"name":"","target":""}],"decision":""},{"id":"d61_90","label":"Days 61-90","goal":"","split":{"<channel>":<amount>},"steps":[%s],"kpis":[{"name":"","target":""}],"decision":""}],"scaleRules":["..."],"stopRules":["..."],"risks":["..."]}`,
			spend, stepShape, stepShape)
	default:
		http.Error(w, "bad stage", 400)
		return
	}
	txt, _, err := rgGemini(ctx, prompt, false)
	if err != nil {
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			http.Error(w, "The analysis timed out. Please try again.", http.StatusGatewayTimeout)
			return
		}
		rgAIFail(w, err)
		return
	}
	var res map[string]any
	if json.Unmarshal([]byte(rgJSON(txt)), &res) != nil || len(res) == 0 {
		http.Error(w, "The AI reply could not be read. Try again.", 502)
		return
	}
	if in.Stage == "analyze" {
		var sp map[string]float64
		if raw, e := json.Marshal(res["split"]); e == nil {
			json.Unmarshal(raw, &sp)
		}
		res["split"] = rgNormSplit(sp, spend, chans)
		res["monthlyBudget"] = spend
	}
	res["findings"] = []rgFinding{}
	if in.Stage != "analyze" {
		res["findings"] = rgRules(in.Actuals, spend, b.Target)
	}
	w.Header().Set("Content-Type", "application/json")
	reply := map[string]any{"result": res}
	if refreshed {
		reply["accounts"] = acc
	}
	json.NewEncoder(w).Encode(reply)
}

// ---------- ad script: research top ads, then write the script ----------

type rgScriptIn struct {
	Platform string  `json:"platform"` // meta | instagram | facebook | tiktok | youtube | linkedin | google
	Brief    rgBrief `json:"brief"`
	Title    string  `json:"title"`
	Desc     string  `json:"description"`
	Seconds  int     `json:"seconds"`
	Style    string  `json:"style"`
}

var rgPlatformRules = map[string]string{
	"meta":      "Facebook and Instagram ads. Headline max 40 characters, description max 30, primary text max 125 characters. Hook in the first 3 seconds; vertical 9:16 for Reels and Stories, captions on screen because most people watch muted.",
	"instagram": "Instagram Reels ad. Hook in the first 3 seconds, vertical 9:16, on-screen text, primary text max 125 characters, 3 to 8 relevant hashtags.",
	"facebook":  "Facebook feed and Reels ad. Conversational opener, headline max 40 characters, primary text max 125 characters, one clear call to action.",
	"tiktok":    "TikTok ad. Native, un-polished style, hook in the first 2 to 3 seconds, vertical 9:16, text on screen, caption under 150 characters with 3 to 5 hashtags.",
	"youtube":   "YouTube ad or Short. Hook before the 5-second skip point, main keyword first in the title (under 70 characters), description starts with the hook and keyword.",
	"linkedin":  "LinkedIn ad. Professional tone, hook in the intro text before the see-more cut (about 150 characters), concrete proof, one clear call to action, document or single-image or short video.",
	"google":    "Google responsive search ad. Up to 15 headlines of max 30 characters and 4 descriptions of max 90 characters; match the search intent; include the main keyword.",
}

func (s *server) rgScript(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", 405)
		return
	}
	uid, err := s.uid(r)
	if err != nil {
		http.Error(w, "unauthorized", 401)
		return
	}
	var in rgScriptIn
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&in) != nil {
		http.Error(w, "bad request", 400)
		return
	}
	rules, ok := rgPlatformRules[strings.ToLower(in.Platform)]
	if !ok {
		http.Error(w, "Choose a platform", 400)
		return
	}
	if strings.TrimSpace(in.Title+in.Desc+in.Brief.Name) == "" {
		http.Error(w, "Add a title, a description or what you are advertising first.", 400)
		return
	}
	if in.Seconds < 6 || in.Seconds > 180 {
		in.Seconds = 30
	}
	if !rgTake(uid, 40) {
		http.Error(w, "Daily Run Ads General limit reached (40). Try again tomorrow.", 429)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 80*time.Second)
	defer cancel()
	topic := fmt.Sprintf("Product or service: %s\nWebsite: %s\nAudience: %s\nCountries: %s\nOwner's title: %s\nOwner's description: %s",
		rgClip(in.Brief.Name, 200), rgClip(in.Brief.URL, 200), rgClip(in.Brief.Audience, 300), rgClip(in.Brief.Countries, 100), rgClip(in.Title, 200), rgClip(in.Desc, 600))

	// Step 1: search the web for top-performing ads in this niche.
	rp := "Search the web for the best-performing video and social ads for this kind of offer (look at ad libraries, award or case-study pages, marketing blogs with real examples). Report only what you actually found; if you did not find something, leave it out.\n" +
		topic + "\nPlatform: " + in.Platform + "\nReturn ONLY JSON: {\"patterns\":[{\"hook\":\"what the first seconds do\",\"format\":\"\",\"why\":\"why it performs\"}],\"examples\":[{\"advertiser\":\"\",\"title\":\"\",\"description\":\"short, in your own words\",\"url\":\"\"}]}"
	var research map[string]any
	var sources []rgSource
	searched := true
	txt, src, e1 := rgGemini(ctx, rp, true)
	if e1 != nil && errors.Is(e1, errRate) {
		rgAIFail(w, e1)
		return
	}
	if e1 == nil && json.Unmarshal([]byte(rgJSON(txt)), &research) == nil {
		sources = src
	} else {
		searched = false
		research = map[string]any{"patterns": []any{}, "examples": []any{}}
	}

	// Step 2: write the script using the research, the owner's title and description, and the platform rules.
	rb, _ := json.Marshal(research)
	sp := "You are a direct-response video ad writer. Use the owner's title and description as the base; improve them, never contradict them, and never invent facts, prices, awards or statistics.\n" +
		"Platform rules: " + rules + "\n" + topic + "\nVideo length: " + fmt.Sprint(in.Seconds) + " seconds\nStyle: " + rgClip(in.Style, 120) +
		"\nWhat top ads in this niche do (research, " + map[bool]string{true: "from a live web search", false: "web search was not available, so this is general knowledge"}[searched] + "): " + rgClip(string(rb), 5000) +
		"\nReturn ONLY JSON: {\"hook\":\"first line or first 3 seconds\",\"scenes\":[{\"time\":\"0-3s\",\"visual\":\"\",\"voiceover\":\"\",\"onScreen\":\"\"}],\"cta\":\"\",\"title\":\"respect the platform limit\",\"description\":\"\",\"primaryText\":\"\",\"hashtags\":[\"#...\"],\"notes\":[\"what you borrowed from the research and why\"]}\nScenes must fit the video length."
	txt2, _, e2 := rgGemini(ctx, sp, false)
	if e2 != nil {
		rgAIFail(w, e2)
		return
	}
	var script map[string]any
	if json.Unmarshal([]byte(rgJSON(txt2)), &script) != nil || len(script) == 0 {
		http.Error(w, "The AI reply could not be read. Try again.", 502)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"script": script, "research": research, "sources": sources, "searched": searched})
}
