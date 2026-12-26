package main

import (
	"context"
	"net/http"
	"strings"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/iterator"
)

// A deliberate confirmation from the signed-in operator, scoped to this action.
func approvedAction(w http.ResponseWriter, r *http.Request) bool {
	if r.Method != http.MethodPost || r.Header.Get("X-Approved") != r.URL.Path {
		http.Error(w, "Review and approve this action first.", http.StatusForbidden)
		return false
	}
	return true
}

func requireApproval(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if approvedAction(w, r) {
			next(w, r)
		}
	}
}

var marketingRoles = map[string]string{
	"Researcher":     "Summarize audience needs and gaps in the supplied evidence. List questions for further research.",
	"Strategist":     "Plan a campaign with a goal, audience, channels and milestones.",
	"Copywriter":     "Write ready-to-review social copy with a clear call to action.",
	"Designer brief": "Write a design brief covering layout, imagery, text and deliverables.",
	"Video brief":    "Write a video brief with a hook, shot list, voiceover and timing.",
	"Ads strategist": "Propose targeting, creative, budget constraints and a test plan. Never authorize spending.",
	"Analyst":        "Interpret the supplied metrics, identify missing data and recommend the next experiment.",
}

func (s *server) crmMarketing(w http.ResponseWriter, r *http.Request) {
	c := s.crmNeed(w, r)
	if c == nil {
		return
	}
	s.marketingCalendar(w, r, c, s.gemini)
}

func (s *server) marketingCalendar(w http.ResponseWriter, r *http.Request, c *crmReq, write func(context.Context, string) (string, error)) {
	if c.cid == "" || !c.can("reports", 'v') {
		c.deny(w, "use the calendar without company and report access")
		return
	}
	col := s.crmWS(c.wid).Collection("brands").Doc(c.cid).Collection("marketing")
	switch r.Method {
	case http.MethodGet:
		month, err := time.Parse("2006-01", r.URL.Query().Get("month"))
		if err != nil {
			http.Error(w, "Choose a calendar month.", 400)
			return
		}
		it := col.Where("date", ">=", month.Format(time.DateOnly)).Where("date", "<", month.AddDate(0, 1, 0).Format(time.DateOnly)).OrderBy("date", firestore.Asc).Documents(c.ctx)
		defer it.Stop()
		items := []map[string]any{}
		for {
			d, err := it.Next()
			if err == iterator.Done {
				break
			}
			if err != nil {
				http.Error(w, "Could not load calendar.", 500)
				return
			}
			x := d.Data()
			if matchesOffering(c.ctx, sv(x, "offering_id")) {
				items = append(items, x)
			}
		}
		jsonOut(w, map[string]any{"items": items, "roles": marketingRoles})
	case http.MethodPost:
		if !c.can("leads", 'e') {
			c.deny(w, "create marketing drafts")
			return
		}
		var in struct{ Role, Brief, Date string }
		if !readBody(w, r, &in, 24<<10) {
			return
		}
		task, ok := marketingRoles[in.Role]
		in.Brief = strings.TrimSpace(in.Brief)
		if _, err := time.Parse(time.DateOnly, in.Date); err != nil || !ok || in.Brief == "" || len([]rune(in.Brief)) > 4000 {
			http.Error(w, "Choose a role, a date and a brief of up to 4,000 characters.", 400)
			return
		}
		ctx, cancel := context.WithTimeout(c.ctx, 60*time.Second)
		defer cancel()
		draft, err := write(ctx, task+" Use only supplied facts. Never invent results, contacts or sources. No web searches or external actions. Return a concise plain text draft in the language of the brief.\nBrief:\n"+in.Brief)
		if err != nil || strings.TrimSpace(draft) == "" {
			http.Error(w, "Could not create a draft. Check your AI connection and try again.", 502)
			return
		}
		item := c.tag(map[string]any{"date": in.Date, "role": in.Role, "brief": in.Brief, "draft": draft, "offering_id": selected(c.ctx).IDs, "createdAt": time.Now()})
		if _, _, err := col.Add(c.ctx, item); err != nil {
			http.Error(w, "Could not save this draft.", 500)
			return
		}
		jsonOut(w, item)
	default:
		http.Error(w, "Method not allowed", 405)
	}
}
