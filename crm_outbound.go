package main

import (
	"bytes"
	"context"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/iterator"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// LeadForge-style outbound: B2B prospect search, enrichment, staging ("All leads") and AI cold email drafts.

var apiClient = &http.Client{Timeout: 25 * time.Second}

func hid(parts ...string) string {
	h := sha1.Sum([]byte(strings.ToLower(strings.Join(parts, "|"))))
	return hex.EncodeToString(h[:])[:20]
}

var reEmailFind = regexp.MustCompile(`[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9\-]+(?:\.[a-zA-Z0-9\-]+)*\.[a-zA-Z]{2,}`)

type prospect struct {
	Name, Title, Company, Domain, Email, EmailStatus, Phone, LinkedIn, Location, Industry, Size, Source, EmailSource, PhoneSource string
}

func (p prospect) id() string {
	if p.Email != "" {
		return hid(p.Email)
	}
	return hid(p.Name, p.Domain, p.Company)
}

func (p prospect) doc(by string) map[string]any {
	return map[string]any{"name": clip(p.Name, 120), "title": clip(p.Title, 120), "company": clip(p.Company, 120), "domain": clip(p.Domain, 120),
		"email": strings.ToLower(clip(p.Email, 160)), "emailStatus": p.EmailStatus, "phone": clip(p.Phone, 40), "linkedin": clip(p.LinkedIn, 200),
		"location": clip(p.Location, 120), "industry": clip(p.Industry, 120), "size": clip(p.Size, 40), "source": p.Source, "emailSource": p.EmailSource, "phoneSource": p.PhoneSource,
		"promoted": false, "createdAt": time.Now(), "createdBy": by}
}

func cleanDomain(d string) string {
	d = strings.ToLower(strings.TrimSpace(d))
	d = strings.TrimPrefix(strings.TrimPrefix(d, "https://"), "http://")
	d = strings.TrimPrefix(d, "www.")
	if i := strings.IndexAny(d, "/?#"); i >= 0 {
		d = d[:i]
	}
	if !strings.Contains(d, ".") || strings.ContainsAny(d, " @") {
		return ""
	}
	return d
}

// ---------------------------------------------------------------- settings

type obSettings struct {
	Offer, FromName, Company, Address, ReplyTo string
	Tz                                         int
}

func outboundKey(cid string) string {
	if cid == "" {
		return "outbound"
	}
	return "outbound_" + cid
}
func obOf(ws map[string]any, cid string) obSettings {
	m, _ := ws[outboundKey(cid)].(map[string]any)
	return obSettings{Offer: sv(m, "offer"), FromName: sv(m, "fromName"), Company: sv(m, "company"), Address: firstNonEmptyStr(sv(m, "address"), env("COMPANY_ADDRESS")),
		ReplyTo: firstNonEmptyStr(sv(m, "replyTo"), env("REPLY_TO")), Tz: int(nv(m, "tz"))}
}

func (s *server) crmObSettings(w http.ResponseWriter, r *http.Request) {
	c := s.crmNeed(w, r)
	if c == nil {
		return
	}
	if !c.can("leads", 'v') {
		c.deny(w, "view outbound")
		return
	}
	if r.Method == http.MethodPost {
		if !c.can("integrations", 'e') {
			c.deny(w, "change outbound settings")
			return
		}
		var in struct {
			Offer, FromName, Company, Address, ReplyTo string
			Tz                                         int
		}
		if !readBody(w, r, &in, 20<<10) {
			return
		}
		if in.ReplyTo != "" && !reEmailOK.MatchString(in.ReplyTo) {
			http.Error(w, "The reply-to address is not valid.", 400)
			return
		}
		if in.Tz < -12 || in.Tz > 14 {
			in.Tz = 0
		}
		_, err := s.crmWS(c.wid).Set(c.ctx, map[string]any{outboundKey(c.cid): map[string]any{"offer": ctext(in.Offer, 1500), "fromName": clip(in.FromName, 80), "company": clip(in.Company, 120), "address": clip(in.Address, 200), "replyTo": clip(in.ReplyTo, 160), "tz": in.Tz}}, firestoreMerge())
		if err != nil {
			http.Error(w, "Could not save.", 500)
			return
		}
		jsonOut(w, map[string]bool{"ok": true})
		return
	}
	secret, err := readToken(c.ws, "inboundSecret")
	if err != nil {
		http.Error(w, "Cannot read webhook", 500)
		return
	}
	if secret == "" {
		secret = randHex(12)
		if err := s.saveHook(c.ctx, c.wid, "inboundSecret", secret); err != nil {
			http.Error(w, "Cannot save webhook", 500)
			return
		}
	}
	o := obOf(c.ws, c.cid)
	jsonOut(w, map[string]any{
		"offer": o.Offer, "fromName": o.FromName, "company": o.Company, "address": o.Address, "replyTo": o.ReplyTo, "tz": o.Tz,
		"inboundUrl": baseURL(r) + "/api/crm/inbound/" + c.wid + "/" + secret + ifs(c.cid != "", "?c="+c.cid, ""),
		"mailReady":  mailConfigured(), "smtp": smtpReady(), "baseUrl": env("BASE_URL") != "",
		"finder": len(finderProviders()) > 0, "web": env("GEMINI_API_KEY") != "",
		"apollo": env("APOLLO_API_KEY") != "", "hunter": env("HUNTER_API_KEY") != "", "ai": aiReady(),
	})
}

// ---------------------------------------------------------------- providers

func httpJSON(ctx context.Context, method, u string, hdr map[string]string, body any, out any) (int, error) {
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, u, rd)
	if err != nil {
		return 0, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	resp, err := apiClient.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if resp.StatusCode < 300 && out != nil {
		if e := json.Unmarshal(b, out); e != nil {
			return resp.StatusCode, e
		}
	}
	if resp.StatusCode >= 300 {
		return resp.StatusCode, fmt.Errorf("status %d: %s", resp.StatusCode, trunc(strings.ReplaceAll(string(b), "\n", " "), 160))
	}
	return resp.StatusCode, nil
}

type prospectQ struct {
	Titles   []string `json:"titles"`
	Industry string   `json:"industry"`
	Size     string   `json:"size"`
	Location string   `json:"location"`
	Keywords string   `json:"keywords"`
	Count    int      `json:"count"`
	Mode     string   `json:"mode"`
	Person   string   `json:"person,omitempty"`
}

func apolloRange(sz string) []string {
	sz = strings.ReplaceAll(strings.TrimSpace(sz), " ", "")
	switch {
	case sz == "":
		return nil
	case strings.HasSuffix(sz, "+"):
		return []string{strings.TrimSuffix(sz, "+") + ",100000"}
	case strings.Contains(sz, "-"):
		return []string{strings.Replace(sz, "-", ",", 1)}
	}
	return nil
}

func (s *server) apolloSearch(ctx context.Context, q prospectQ) ([]prospect, error) {
	key := env("APOLLO_API_KEY")
	hd := map[string]string{"X-Api-Key": key}
	body := map[string]any{"per_page": q.Count, "page": 1}
	if len(q.Titles) > 0 {
		body["person_titles"] = q.Titles
	}
	if q.Location != "" {
		body["person_locations"] = []string{q.Location}
	}
	if r := apolloRange(q.Size); r != nil {
		body["organization_num_employees_ranges"] = r
	}
	if kw := strings.TrimSpace(q.Industry + " " + q.Keywords); kw != "" {
		body["q_keywords"] = kw
	}
	var res struct {
		People []struct {
			ID, Title string
			FirstName string `json:"first_name"`
		} `json:"people"`
	}
	_, err := httpJSON(ctx, "POST", "https://api.apollo.io/api/v1/mixed_people/api_search", hd, body, &res)
	if err != nil {
		res.People = nil
		if _, err2 := httpJSON(ctx, "POST", "https://api.apollo.io/api/v1/mixed_people/search", hd, body, &res); err2 != nil {
			if strings.Contains(err.Error(), "401") || strings.Contains(err.Error(), "403") {
				return nil, errors.New("Apollo refused the key. Check APOLLO_API_KEY in Admin; API search needs a paid Apollo plan and a master API key. (" + trunc(err.Error(), 100) + ")")
			}
			return nil, errors.New("Apollo search failed: " + trunc(err.Error(), 140))
		}
	}
	type enr struct {
		Person struct {
			First       string `json:"first_name"`
			Last        string `json:"last_name"`
			Name        string `json:"name"`
			Email       string `json:"email"`
			EmailStatus string `json:"email_status"`
			Title       string `json:"title"`
			Linkedin    string `json:"linkedin_url"`
			City        string `json:"city"`
			State       string `json:"state"`
			Country     string `json:"country"`
			Phones      []struct {
				SanitizedNumber string `json:"sanitized_number"`
			} `json:"phone_numbers"`
			Organization struct {
				Name     string  `json:"name"`
				Website  string  `json:"website_url"`
				Domain   string  `json:"primary_domain"`
				Industry string  `json:"industry"`
				Employee float64 `json:"estimated_num_employees"`
			} `json:"organization"`
		} `json:"person"`
	}
	out := make([]prospect, len(res.People))
	okc := make([]bool, len(res.People))
	var wg sync.WaitGroup
	sem := make(chan struct{}, 4)
	for i, p := range res.People {
		if i >= q.Count {
			break
		}
		wg.Add(1)
		go func(i int, id string) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			var e enr
			if _, err := httpJSON(ctx, "POST", "https://api.apollo.io/api/v1/people/match", hd, map[string]any{"id": id, "reveal_personal_emails": false}, &e); err != nil {
				return
			}
			p := e.Person
			pr := prospect{Name: firstNonEmptyStr(p.Name, strings.TrimSpace(p.First+" "+p.Last)), Title: p.Title, Company: p.Organization.Name,
				Domain: cleanDomain(firstNonEmptyStr(p.Organization.Domain, p.Organization.Website)), LinkedIn: p.Linkedin, Industry: p.Organization.Industry, Source: "apollo",
				Location: strings.Trim(strings.Join([]string{p.City, p.State, p.Country}, ", "), ", ")}
			if p.Organization.Employee > 0 {
				pr.Size = fmt.Sprintf("%d", int(p.Organization.Employee))
			}
			if strings.Contains(p.Email, "@") && !strings.Contains(p.Email, "not_unlocked") {
				pr.Email = p.Email
				pr.EmailStatus = ifs(p.EmailStatus == "verified", "verified", firstNonEmptyStr(p.EmailStatus, "unverified"))
			}
			if len(p.Phones) > 0 {
				pr.Phone = p.Phones[0].SanitizedNumber
			}
			out[i], okc[i] = pr, pr.Name != ""
		}(i, p.ID)
	}
	wg.Wait()
	var rows []prospect
	for i, p := range out {
		if okc[i] {
			rows = append(rows, p)
		}
	}
	return rows, nil
}

// ---------------------------------------------------------------- handlers

func (s *server) crmProspectSearch(w http.ResponseWriter, r *http.Request) {
	c := s.crmNeed(w, r)
	if c == nil {
		return
	}
	if !c.can("leads", 'c') {
		c.deny(w, "search for prospects")
		return
	}
	var q prospectQ
	if !readBody(w, r, &q, 20<<10) {
		return
	}
	if q.Count < 1 {
		q.Count = 10
	}
	if q.Count > 15 {
		q.Count = 15
	}
	var tl []string
	for _, t := range q.Titles {
		if t = clip(t, 60); t != "" && len(tl) < 8 {
			tl = append(tl, t)
		}
	}
	q.Titles = tl
	q.Industry, q.Location, q.Keywords, q.Size = clip(q.Industry, 100), clip(q.Location, 100), clip(q.Keywords, 150), clip(q.Size, 30)
	if q.Mode != "site" && q.Industry == "" && q.Keywords == "" && len(q.Titles) == 0 {
		http.Error(w, "Describe who you are looking for: an industry, keywords or job titles.", 400)
		return
	}
	col := s.crmWS(c.wid).Collection("prospects")
	{
		it := col.Select().Limit(501).Documents(c.ctx)
		n := 0
		for {
			if _, err := it.Next(); err != nil {
				break
			}
			n++
		}
		it.Stop()
		if n >= 500 {
			http.Error(w, "You have 500 prospects waiting. Move the good ones to My Leads and delete the rest, then search again.", 400)
			return
		}
	}
	mode := q.Mode
	if mode == "" || mode == "auto" {
		mode = ifs(len(finderProviders()) > 0, "ai", "site")
	}
	if mode != "site" && mode != "ai" && mode != "web" && mode != "apollo" {
		http.Error(w, "Choose an available search source.", 400)
		return
	}
	if mode == "apollo" && env("APOLLO_API_KEY") == "" {
		http.Error(w, "Connect Apollo to search for prospects.", 400)
		return
	}
	notes := []string{}
	ctx, cancel := context.WithTimeout(c.ctx, 110*time.Second)
	defer cancel()
	var rows []prospect
	var err error
	if mode == "apollo" {
		rows, err = s.apolloSearch(ctx, q)
	} else {
		if mode == "site" {
			d := cleanDomain(q.Keywords)
			if !finderDomain.MatchString(d) || len(d) > 120 {
				http.Error(w, "Enter a company website.", 400)
				return
			}
			rows = []prospect{{Name: clip(q.Person, 120), Company: d, Domain: d, Source: "public_website"}}
		} else {
			rows, err = s.findCompanies(ctx, q, mode)
			notes = append(notes, "Review AI suggestions before moving them to Leads.")
		}
		if err == nil {
			enrichPublic(ctx, rows)
			if mode == "site" && rows[0].Email == "" && rows[0].Phone == "" {
				rows = nil
				notes = append(notes, "No published business contact found on accessible pages.")
			}
		}
	}
	if err != nil {
		http.Error(w, err.Error(), 502)
		return
	}
	added, dup, noMail := 0, 0, 0
	for _, p := range rows {
		if p.Email != "" {
			p.Email = strings.ToLower(p.Email)
			if p.EmailStatus == "" {
				p.EmailStatus = "unverified"
			}
		} else {
			noMail++
			p.EmailStatus = "no email found"

		}
		if mode != "apollo" && p.Name == "" {
			p.Name = p.Company
		}
		ref := col.Doc(campaignOwner(p.id(), c.cid))
		if _, e := ref.Create(c.ctx, c.tag(p.doc(c.uid))); e != nil {
			if status.Code(e) != codes.AlreadyExists {
				http.Error(w, "Could not save all prospects. Refresh the list before retrying.", 500)
				return
			}
			dup++
		} else {
			added++
		}
	}
	if mode != "apollo" && len(rows) > 0 {
		notes = append(notes, fmt.Sprintf("%d published emails found.", len(rows)-noMail))
	}
	if noMail > 0 && mode == "apollo" {
		notes = append(notes, fmt.Sprintf("%d people have no email yet. Use Hunter with a name and company domain to look them up.", noMail))
	}
	jsonOut(w, map[string]any{"added": added, "duplicates": dup, "found": len(rows), "mode": mode, "notes": notes})
}

func (s *server) crmProspects(w http.ResponseWriter, r *http.Request) {
	c := s.crmNeed(w, r)
	if c == nil {
		return
	}
	if !c.can("leads", 'v') {
		c.deny(w, "view prospects")
		return
	}
	it := s.crmWS(c.wid).Collection("prospects").OrderBy("createdAt", firestore.Desc).Limit(500).Documents(c.ctx)
	defer it.Stop()
	out := []map[string]any{}
	for {
		d, err := it.Next()
		if err == iterator.Done || err != nil {
			break
		}
		x := d.Data()
		x["id"] = d.Ref.ID
		if c.inCo(x) {
			out = append(out, x)
		}
	}
	jsonOut(w, map[string]any{"items": out})
}

func (s *server) crmProspectLookup(w http.ResponseWriter, r *http.Request) {
	c := s.crmNeed(w, r)
	if c == nil {
		return
	}
	if !c.can("leads", 'c') {
		c.deny(w, "look up contacts")
		return
	}
	var in struct {
		Name, Domain, Title, Company string
		Save                         bool
	}
	if !readBody(w, r, &in, 10<<10) {
		return
	}
	dom := cleanDomain(in.Domain)
	parts := strings.Fields(strings.ToLower(in.Name))
	if dom == "" || len(parts) == 0 {
		http.Error(w, "Enter the person's full name and the company website.", 400)
		return
	}
	ctx, cancel := context.WithTimeout(c.ctx, 40*time.Second)
	defer cancel()
	type cand struct {
		Email  string `json:"email"`
		Status string `json:"status"`
	}
	var cands []cand
	note := ""
	if env("HUNTER_API_KEY") != "" {
		var res struct {
			Data struct {
				Email string `json:"email"`
				Score int    `json:"score"`
				Ver   struct {
					Status string `json:"status"`
				} `json:"verification"`
			} `json:"data"`
		}
		u := "https://api.hunter.io/v2/email-finder?domain=" + url.QueryEscape(dom) + "&full_name=" + url.QueryEscape(in.Name) + "&api_key=" + url.QueryEscape(env("HUNTER_API_KEY"))
		if _, err := httpJSON(ctx, "GET", u, nil, nil, &res); err == nil && res.Data.Email != "" {
			cands = append(cands, cand{res.Data.Email, firstNonEmptyStr(ifs(res.Data.Ver.Status == "valid", "verified", res.Data.Ver.Status), fmt.Sprintf("confidence %d%%", res.Data.Score))})
		} else if err != nil {
			note = "Hunter could not complete the lookup."
		}
	} else {
		http.Error(w, "Connect Hunter to look up email addresses.", 400)
		return
	}
	if len(cands) == 0 && note == "" {
		note = "Hunter found no address."
	}
	saved := false
	if in.Save && len(cands) > 0 {
		p := prospect{Name: clip(in.Name, 120), Title: in.Title, Company: firstNonEmptyStr(in.Company, dom), Domain: dom, Email: cands[0].Email, EmailStatus: cands[0].Status, Source: "hunter"}
		if _, err := s.crmWS(c.wid).Collection("prospects").Doc(campaignOwner(p.id(), c.cid)).Create(c.ctx, c.tag(p.doc(c.uid))); err == nil {
			saved = true
		}
	}
	jsonOut(w, map[string]any{"candidates": cands, "note": note, "saved": saved})
}

func (s *server) crmProspectPromote(w http.ResponseWriter, r *http.Request) {
	c := s.crmNeed(w, r)
	if c == nil {
		return
	}
	if !c.can("leads", 'c') {
		c.deny(w, "add leads")
		return
	}
	var in struct {
		IDs      []string `json:"ids"`
		OwnerUID string   `json:"ownerUid"`
	}
	if !readBody(w, r, &in, 50<<10) {
		return
	}
	if len(in.IDs) == 0 || len(in.IDs) > 200 {
		http.Error(w, "Pick between 1 and 200 prospects.", 400)
		return
	}
	if !c.validOwner(in.OwnerUID) {
		http.Error(w, "That owner is not a member of this workspace.", 400)
		return
	}
	owner := in.OwnerUID
	if owner == "" {
		owner = c.uid
	}
	col := s.crmWS(c.wid).Collection("prospects")
	created, dup := 0, 0
	leadIDs := []string{}
	for _, id := range in.IDs {
		d, err := col.Doc(id).Get(c.ctx)
		if err != nil || !c.inCo(d.Data()) {
			continue
		}
		x := d.Data()
		f := map[string]any{"name": firstNonEmptyStr(sv(x, "name"), sv(x, "email")), "company": sv(x, "company"), "email": sv(x, "email"), "phone": sv(x, "phone"),
			"title": sv(x, "title"), "source": "outbound", "ownerUid": owner, "tags": []string{"outbound"}, "country": "", "city": sv(x, "location")}
		notes := []string{}
		for _, k := range [][2]string{{"source", "Prospect source"}, {"domain", "Website"}, {"linkedin", "LinkedIn"}, {"industry", "Industry"}, {"size", "Size"}, {"emailStatus", "Email status"}, {"emailSource", "Email source"}, {"phoneSource", "Phone source"}} {
			if v := sv(x, k[0]); v != "" {
				notes = append(notes, k[1]+": "+v)
			}
		}
		f["notes"] = strings.Join(notes, "\n")
		c.tag(f)
		lid, isDup, err := s.crmAddLead(c.ctx, c.wid, f, c.uid, "Prospected by outbound search")
		if err != nil {
			continue
		}
		if isDup {
			dup++
		} else {
			created++
		}
		leadIDs = append(leadIDs, lid)
		col.Doc(id).Set(c.ctx, map[string]any{"promoted": true, "leadId": lid}, firestoreMerge())
	}
	jsonOut(w, map[string]any{"created": created, "duplicates": dup, "leadIds": leadIDs})
}

func (s *server) crmProspectDelete(w http.ResponseWriter, r *http.Request) {
	c := s.crmNeed(w, r)
	if c == nil {
		return
	}
	if !c.can("leads", 'e') {
		c.deny(w, "delete prospects")
		return
	}
	var in struct {
		IDs []string `json:"ids"`
	}
	if !readBody(w, r, &in, 50<<10) {
		return
	}
	n := 0
	for i, id := range in.IDs {
		if i >= 500 || id == "" || strings.Contains(id, "/") {
			continue
		}
		if !c.ownsRecord("prospects", id) {
			continue
		}
		if _, err := s.crmWS(c.wid).Collection("prospects").Doc(id).Delete(c.ctx); err == nil {
			n++
		}
	}
	jsonOut(w, map[string]int{"deleted": n})
}

func (s *server) crmProspectEdit(w http.ResponseWriter, r *http.Request) {
	c := s.crmNeed(w, r)
	if c == nil {
		return
	}
	if !c.can("leads", 'e') {
		c.deny(w, "edit prospects")
		return
	}
	var in struct {
		ID, Name, Title, Company, Email, Phone string
	}
	if !readBody(w, r, &in, 10<<10) {
		return
	}
	if in.ID == "" || strings.Contains(in.ID, "/") {
		http.Error(w, "bad request", 400)
		return
	}
	em := strings.ToLower(strings.TrimSpace(in.Email))
	if em != "" && !reEmailOK.MatchString(em) {
		http.Error(w, "That email address is not valid.", 400)
		return
	}
	up := map[string]any{"name": clip(in.Name, 120), "title": clip(in.Title, 120), "company": clip(in.Company, 120), "email": em, "phone": clip(in.Phone, 40)}
	if em != "" {
		up["emailStatus"] = "entered by hand"
	}
	if !c.ownsRecord("prospects", in.ID) {
		http.Error(w, "Not found", 404)
		return
	}
	if _, err := s.crmWS(c.wid).Collection("prospects").Doc(in.ID).Set(c.ctx, up, firestoreMerge()); err != nil {
		http.Error(w, "Could not save.", 500)
		return
	}
	jsonOut(w, map[string]bool{"ok": true})
}

// crmFindEmail tries to find a missing email for a staged prospect using Hunter.
func (s *server) crmProspectFind(w http.ResponseWriter, r *http.Request) {
	c := s.crmNeed(w, r)
	if c == nil {
		return
	}
	if !c.can("leads", 'e') {
		c.deny(w, "edit prospects")
		return
	}
	var in struct{ ID string }
	if !readBody(w, r, &in, 2<<10) || in.ID == "" || strings.Contains(in.ID, "/") {
		return
	}
	ref := s.crmWS(c.wid).Collection("prospects").Doc(in.ID)
	d, err := ref.Get(c.ctx)
	if err != nil || !c.inCo(d.Data()) {
		http.Error(w, "Not found", 404)
		return
	}
	x := d.Data()
	dom := cleanDomain(sv(x, "domain"))
	if dom == "" {
		http.Error(w, "This prospect has no company website to search.", 400)
		return
	}
	ctx, cancel := context.WithTimeout(c.ctx, 45*time.Second)
	defer cancel()
	email, status := "", ""
	if env("HUNTER_API_KEY") == "" {
		http.Error(w, "Connect Hunter to look up email addresses.", 400)
		return
	}
	if sv(x, "name") != "" && !strings.HasPrefix(sv(x, "name"), "Team inbox") {
		var res struct {
			Data struct {
				Email string `json:"email"`
				Score int    `json:"score"`
			} `json:"data"`
		}
		u := "https://api.hunter.io/v2/email-finder?domain=" + url.QueryEscape(dom) + "&full_name=" + url.QueryEscape(sv(x, "name")) + "&api_key=" + url.QueryEscape(env("HUNTER_API_KEY"))
		if _, e := httpJSON(ctx, "GET", u, nil, nil, &res); e == nil && res.Data.Email != "" {
			email, status = res.Data.Email, fmt.Sprintf("confidence %d%%", res.Data.Score)
		}
	}
	if email == "" {
		jsonOut(w, map[string]any{"found": false})
		return
	}
	ref.Set(c.ctx, map[string]any{"email": email, "emailStatus": status}, firestoreMerge())
	jsonOut(w, map[string]any{"found": true, "email": email, "status": status})
}

// ---------------------------------------------------------------- AI cold email

type draftOut struct {
	Subject   string   `json:"subject"`
	Body      string   `json:"body"`
	Followups []string `json:"followups"`
}

func (s *server) crmOutreachDraft(w http.ResponseWriter, r *http.Request) {
	c := s.crmNeed(w, r)
	if c == nil {
		return
	}
	if !c.can("leads", 'v') {
		c.deny(w, "draft emails")
		return
	}
	var in struct {
		LeadID, Name, Title, Company, Domain, Notes, Offer, Tone string
		Template                                                 bool
	}
	if !readBody(w, r, &in, 20<<10) {
		return
	}
	if !aiReady() {
		http.Error(w, "AI is not set up (add an AI key in Admin).", 400)
		return
	}
	if in.LeadID != "" {
		if d, err := s.crmWS(c.wid).Collection("leads").Doc(in.LeadID).Get(c.ctx); err == nil && c.sees("leads", d.Data()) {
			x := d.Data()
			in.Name, in.Title, in.Company, in.Notes = firstNonEmptyStr(in.Name, sv(x, "name")), firstNonEmptyStr(in.Title, sv(x, "title")), firstNonEmptyStr(in.Company, sv(x, "company")), firstNonEmptyStr(in.Notes, sv(x, "notes"))
		}
	}
	o := obOf(c.ws, c.cid)
	offer := firstNonEmptyStr(clip(in.Offer, 800), o.Offer)
	if offer == "" {
		http.Error(w, "Describe what you sell first (Outbound > Settings > What you offer).", 400)
		return
	}
	sender := firstNonEmptyStr(o.FromName, "the sender")
	who := fmt.Sprintf("Recipient: %s, %s at %s. Notes: %s", clip(in.Name, 80), clip(in.Title, 80), clip(in.Company, 80), ctext(in.Notes, 500))
	if in.Template {
		who = "Write a reusable TEMPLATE. Use the placeholders {{first_name}}, {{company}} and {{title}} where the recipient's details belong, and sign as {{sender}}. Do not invent facts about the recipient."
	}
	prompt := fmt.Sprintf(`You write high-performing B2B cold emails. Sender: %s from %s. What they sell: %s
%s
Tone: %s.
Rules: first email under 90 words, plain text, one specific opening line that shows you looked at them (only use facts given above; otherwise stay general, never invent), one clear benefit, one low-friction question as the call to action, no hype, no emojis, no attachments, no "I hope this finds you well". Subject under 7 words, lowercase style, no clickbait. Then write 2 short follow-ups (under 60 words each) that add new value, not "just checking in". Do not add a signature block or unsubscribe text; sign with the sender name only.
Return JSON only: {"subject":"","body":"","followups":["",""]}`, sender, firstNonEmptyStr(o.Company, "their company"), offer, who, firstNonEmptyStr(clip(in.Tone, 40), "friendly and direct"))
	ctx, cancel := context.WithTimeout(c.ctx, 40*time.Second)
	defer cancel()
	txt, err := s.gemini(ctx, prompt)
	if err != nil {
		http.Error(w, "The AI could not write the email: "+trunc(err.Error(), 100), 502)
		return
	}
	var d draftOut
	if json.Unmarshal([]byte(cleanJSON(txt)), &d) != nil || d.Body == "" {
		http.Error(w, "The AI answer could not be read. Try again.", 502)
		return
	}
	if d.Followups == nil {
		d.Followups = []string{}
	}
	jsonOut(w, d)
}
