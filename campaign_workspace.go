package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/iterator"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

var flightKey = regexp.MustCompile(`^(state|[a-f0-9]{24})$`)

// Campaigns have their own namespace even if two companies reuse one social login.
func campaignOwner(uid, company string) string {
	if company != "" && !strings.HasSuffix(uid, "~"+company) {
		return uid + "~" + company
	}
	return uid
}

func (s *server) rgState(w http.ResponseWriter, r *http.Request) {
	uid, err := s.uid(r)
	if err != nil {
		http.Error(w, "unauthorized", 401)
		return
	}
	ctx := r.Context()
	owner := campaignOwner(uid, strings.TrimSpace(r.Header.Get("X-Company")))
	col := s.db.Collection("users").Doc(owner).Collection("runadsgen")
	q := r.URL.Query()
	w.Header().Set("Cache-Control", "no-store")
	if r.Method == "GET" && q.Get("list") == "1" {
		list := []map[string]any{}
		it := col.Select("name", "updatedAt", "offering_id").Documents(ctx)
		defer it.Stop()
		for {
			d, e := it.Next()
			if e == iterator.Done {
				break
			}
			if e != nil {
				http.Error(w, "Could not list campaigns. Retry.", 503)
				return
			}
			if flightKey.MatchString(d.Ref.ID) && sv(d.Data(), "offering_id") == selected(ctx).IDs {
				list = append(list, map[string]any{"id": d.Ref.ID, "name": sv(d.Data(), "name"), "updated": d.Data()["updatedAt"]})
			}
		}
		jsonOut(w, map[string]any{"items": list})
		return
	}
	key := firstNonEmptyStr(q.Get("id"), "state")
	if !flightKey.MatchString(key) {
		http.Error(w, "Invalid campaign.", 400)
		return
	}
	ref := col.Doc(key)
	switch r.Method {
	case "GET":
		doc, e := ref.Get(ctx)
		if status.Code(e) == codes.NotFound {
			jsonOut(w, map[string]any{"state": nil, "revision": 0})
			return
		}
		if e != nil {
			http.Error(w, "Could not load campaign. Retry.", 503)
			return
		}
		if sv(doc.Data(), "offering_id") != selected(ctx).IDs {
			http.Error(w, "Choose the original offerings to open this campaign.", 409)
			return
		}
		st := json.RawMessage(sv(doc.Data(), "state"))
		if !json.Valid(st) {
			http.Error(w, "Campaign data is unreadable.", 500)
			return
		}
		jsonOut(w, map[string]any{"state": st, "revision": nv(doc.Data(), "revision")})
	case "POST":
		var in struct {
			State    json.RawMessage
			Revision int64
		}
		var summary struct{ Brief *struct{ Name string } }
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 900<<10)).Decode(&in) != nil ||
			json.Unmarshal(in.State, &summary) != nil || summary.Brief == nil {
			http.Error(w, "Invalid or oversized campaign. Keep this plan under 900 KB.", 400)
			return
		}
		conflict := errors.New("This campaign changed in another tab. Reload before editing again.")
		err = s.db.RunTransaction(ctx, func(ctx context.Context, tx *firestore.Transaction) error {
			d, e := tx.Get(ref)
			var current int64
			if e == nil {
				if sv(d.Data(), "offering_id") != selected(ctx).IDs {
					return conflict
				}
				current, _ = d.Data()["revision"].(int64)
			} else if status.Code(e) != codes.NotFound {
				return e
			}
			if current != in.Revision {
				return conflict
			}
			return tx.Set(ref, map[string]any{"offering_id": selected(ctx).IDs, "state": string(in.State), "revision": current + 1, "updatedAt": time.Now(), "name": clip(strings.TrimSpace(summary.Brief.Name), 100)})
		})
		if errors.Is(err, conflict) {
			http.Error(w, conflict.Error(), 409)
			return
		}
		if err != nil {
			http.Error(w, "Campaign save failed. Retry.", 503)
			return
		}
		jsonOut(w, map[string]int64{"revision": in.Revision + 1})
	default:
		http.Error(w, "method not allowed", 405)
	}
}

type campaignDelivery struct {
	ID        string `json:"id"`
	Account   string `json:"account_id"`
	Name      string `json:"name"`
	Status    string `json:"effective_status"`
	Objective string `json:"objective"`
}

func campaignFigures(p perfRow) map[string]any {
	return map[string]any{
		"id": p.AdID, "name": p.AdName, "spend": atof(p.Spend), "impressions": atof(p.Impr),
		"clicks": atof(p.LinkClicks), "frequency": atof(p.Freq), "leads": pickAct(p.Actions, leadTypes),
		"purchases": pickAct(p.Actions, purchaseTypes), "revenue": pickAct(p.Values, purchaseTypes),
		"chats": pickAct(p.Actions, []string{"onsite_conversion.messaging_conversation_started_7d"}),
	}
}

func validCampaignRange(from, to string) bool {
	a, e1 := time.Parse("2006-01-02", from)
	b, e2 := time.Parse("2006-01-02", to)
	return e1 == nil && e2 == nil && !b.Before(a) && b.Sub(a) < 93*24*time.Hour
}

// Load one account and one campaign explicitly. Never fall back to the first account.
func (s *server) rgPerformance(w http.ResponseWriter, r *http.Request) {
	if r.Method != "GET" {
		http.Error(w, "method not allowed", 405)
		return
	}
	uid, err := s.uid(r)
	if err != nil {
		http.Error(w, "unauthorized", 401)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	ctx, cancel := context.WithTimeout(r.Context(), 50*time.Second)
	defer cancel()
	q := r.URL.Query()
	acct := strings.TrimPrefix(q.Get("account"), "act_")
	id, from, to := q.Get("id"), q.Get("from"), q.Get("to")
	if !reAct.MatchString(acct) || (id != "" && (!reAct.MatchString(id) || !validCampaignRange(from, to))) {
		http.Error(w, "Select an account and a date range of up to 93 days.", 400)
		return
	}
	accounts, tok, err := s.adsAccounts(ctx, uid)
	if err != nil {
		http.Error(w, "Connect a Meta ad account with permission to read insights.", 400)
		return
	}
	var currency string
	for _, a := range accounts {
		if strings.TrimPrefix(a.ID, "act_") == acct {
			currency = a.Currency
		}
	}
	if currency == "" {
		http.Error(w, "Choose an ad account available to this workspace.", 403)
		return
	}
	get := func(path, fields string, params url.Values, dest any) error {
		params.Set("fields", fields)
		params.Set("access_token", tok)
		return getJSON(ctx, gv+path+"?"+params.Encode(), dest)
	}
	const info = "id,account_id,name,effective_status,objective"
	if id == "" {
		var list struct{ Data []campaignDelivery }
		if get("act_"+acct+"/campaigns", info, url.Values{"limit": {"200"}}, &list) != nil {
			http.Error(w, "Could not load Meta campaigns. Check ad account access.", 502)
			return
		}
		jsonOut(w, map[string]any{"campaigns": list.Data, "currency": currency})
		return
	}
	var campaign campaignDelivery
	if get(id, info, url.Values{}, &campaign) != nil || campaign.Account != acct || campaign.ID != id {
		http.Error(w, "Campaign unavailable for this account.", 404)
		return
	}
	if ad := q.Get("ad"); ad != "" {
		var detail struct {
			Account  string `json:"account_id"`
			Campaign string `json:"campaign_id"`
			Creative struct{ Title, Body string }
		}
		if !reAct.MatchString(ad) || get(ad, "account_id,campaign_id,creative{title,body}", url.Values{}, &detail) != nil ||
			detail.Account != acct || detail.Campaign != id {
			http.Error(w, "This ad's copy could not be read.", 404)
			return
		}
		jsonOut(w, map[string]string{"title": clip(detail.Creative.Title, 150), "body": clip(detail.Creative.Body, 1200)})
		return
	}
	dates, _ := json.Marshal(map[string]string{"since": from, "until": to})
	const metrics = "spend,impressions,inline_link_clicks,frequency,actions,action_values"
	var totals, ads struct{ Data []perfRow }
	p := url.Values{"level": {"campaign"}, "time_range": {string(dates)}}
	if get(id+"/insights", metrics, p, &totals) != nil {
		http.Error(w, "Meta did not return insights. Check dates and ads_read access.", 502)
		return
	}
	out := map[string]any{"campaign": campaign, "currency": currency, "from": from, "to": to}
	if len(totals.Data) > 0 {
		out["total"] = campaignFigures(totals.Data[0])
		p.Set("level", "ad")
		p.Set("limit", "200")
		if get(id+"/insights", "ad_id,ad_name,"+metrics, p, &ads) == nil {
			items := make([]map[string]any, 0, len(ads.Data))
			for _, row := range ads.Data {
				items = append(items, campaignFigures(row))
			}
			out["ads"] = items
		}
	}
	jsonOut(w, out)
}

func (c *crmReq) canLinkPage(id string) bool {
	d, err := c.s.db.Collection("crm_pages").Doc(id).Get(c.ctx)
	if err != nil {
		return status.Code(err) == codes.NotFound
	}
	return sv(d.Data(), "wid") == c.wid && sv(d.Data(), "cid") == c.cid
}

var messageCampaign = regexp.MustCompile(`(?i)\[ficx:([a-z0-9_-]{1,80})\]`)

func campaignInMessage(text string) string {
	if match := messageCampaign.FindStringSubmatch(text); len(match) > 1 {
		return strings.ToLower(match[1])
	}
	return ""
}
