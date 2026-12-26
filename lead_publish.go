package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/iterator"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

func registerLeadPages(mux *http.ServeMux, s *server) {
	mux.HandleFunc("/api/rag/page", s.pageEditor)
	mux.HandleFunc("/p/", s.hostedPage)
}

func (s *server) pageEditor(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	c, err := s.crmAuth(r)
	if err != nil {
		http.Error(w, "Sign in again.", 401)
		return
	}
	project := r.URL.Query().Get("id")
	if !flightKey.MatchString(project) {
		http.Error(w, "Choose a saved campaign.", 400)
		return
	}
	owner := c.uid
	if c.cid != "" {
		info, ok := s.companyInfo(c.ctx, c.uid, c.cid)
		if !ok {
			http.Error(w, "Company unavailable.", 403)
			return
		}
		owner = info.Owner
	}
	s.pageForCampaign(w, r, c, owner, project)
}

func (s *server) pageForCampaign(w http.ResponseWriter, r *http.Request, c *crmReq, owner, project string) {
	base := s.db.Collection("users").Doc(campaignOwner(owner, c.cid)).Collection("runadsgen").Doc(project)
	draft := base.Collection("landing").Doc("editor")
	var in struct {
		Op       string
		Revision int64
		Page     leadDesign
		Thanks   bool
	}
	if r.Method == "POST" {
		if !readBody(w, r, &in, 850<<10) {
			return
		}
		if in.Op != "pause" {
			if e := in.Page.validate(in.Op == "publish"); e != nil {
				http.Error(w, e.Error(), 400)
				return
			}
		}
		if in.Op == "preview" {
			html, e := (leadScreen{leadDesign: in.Page, Preview: true, Confirmation: in.Thanks}).html()
			if e != nil {
				http.Error(w, "Preview unavailable.", 500)
				return
			}
			jsonOut(w, map[string]any{"html": html})
			return
		}
		if in.Op != "draft" && in.Op != "publish" && in.Op != "pause" {
			http.Error(w, "Unknown page action.", 400)
			return
		}
	} else if r.Method != "GET" {
		http.Error(w, "Method not allowed.", 405)
		return
	}

	membership, err := c.load()
	if err != nil {
		http.Error(w, "Could not check CRM access. Retry.", 503)
		return
	}
	canPublish := membership == "ok" && c.can("integrations", 'e') && c.can("leads", 'c')
	if !canPublish && (owner != c.uid || membership != "none" || in.Op == "publish" || in.Op == "pause") {
		http.Error(w, "Open Lead sources to set up your CRM or ask the workspace owner for lead and integration access.", 403)
		return
	}
	doc, e := draft.Get(c.ctx)
	old := map[string]any{}
	if e == nil {
		old = doc.Data()
	} else if status.Code(e) != codes.NotFound {
		http.Error(w, "Cannot load your page.", 503)
		return
	}
	if wid := sv(old, "wid"); wid != "" && wid != c.wid {
		http.Error(w, "This page belongs to another CRM workspace.", 403)
		return
	}
	id := sv(old, "publicID")
	result := map[string]any{"id": id, "live": old["live"] == true, "revision": nv(old, "revision"), "canPublish": canPublish, "company": sv(c.ws, "name"), "edited": old["edited"] == true}
	if r.Method == "GET" {
		if r.URL.Query().Get("stats") != "1" && sv(old, "design") != "" {
			result["page"] = json.RawMessage(sv(old, "design"))
		}
		if id != "" {
			if st, e := s.db.Collection("campaign_counters").Doc(id).Get(c.ctx); e == nil {
				result["counts"] = st.Data()
			} else if status.Code(e) != codes.NotFound {
				http.Error(w, "Page stats unavailable.", 503)
				return
			}
		}
		jsonOut(w, result)
		return
	}
	if in.Op == "pause" && (id == "" || old["live"] != true) {
		http.Error(w, "This page is already offline.", 400)
		return
	}
	if id == "" {
		id = randHex(16)
	}
	live := s.db.Collection("campaign_pages").Doc(id)
	raw, _ := json.Marshal(in.Page)
	if len(raw) > 810000 {
		http.Error(w, "Use a smaller image or fewer questions.", 400)
		return
	}
	version := in.Revision + 1
	conflict := errors.New("Another editor has saved this page. Reload before making more changes.")
	invalid := errors.New("Save the campaign with a valid tracking tag before publishing.")
	err = s.db.RunTransaction(c.ctx, func(ctx context.Context, tx *firestore.Transaction) error {
		d, err := tx.Get(draft)
		if err != nil && status.Code(err) != codes.NotFound {
			return err
		}
		if err == nil && int64(nv(d.Data(), "revision")) != in.Revision || err != nil && in.Revision != 0 {
			return conflict
		}
		update := map[string]any{"revision": version, "updated": time.Now(), "publicID": id, "edited": in.Op == "draft"}
		if in.Op != "pause" {
			update["design"] = string(raw)
		}
		switch in.Op {
		case "publish":
			camp, err := tx.Get(base)
			var plan struct{ Tag string }
			if err != nil || json.Unmarshal([]byte(sv(camp.Data(), "state")), &plan) != nil || !pageTagPattern.MatchString(plan.Tag) {
				return invalid
			}
			update["live"] = true
			update["wid"] = c.wid
			if err := tx.Set(live, map[string]any{"wid": c.wid, "cid": c.cid, "owner": owner, "tag": plan.Tag, "offering_id": sv(camp.Data(), "offering_id"), "revision": version, "design": string(raw)}); err != nil {
				return err
			}
		case "pause":
			update["live"] = false
			if err := tx.Delete(live); err != nil {
				return err
			}
		}
		return tx.Set(draft, update, firestore.MergeAll)
	})
	if errors.Is(err, conflict) || errors.Is(err, invalid) {
		http.Error(w, err.Error(), 409)
		return
	}
	if err != nil {
		http.Error(w, "Could not save the page. Please retry.", 503)
		return
	}
	result["revision"] = version
	result["id"] = id
	result["edited"] = in.Op == "draft"
	if in.Op != "draft" {
		result["live"] = in.Op == "publish"
	}
	jsonOut(w, result)
}

// The public URL only contains an opaque page ID. Ignore incoming workspace,
// company and campaign identifiers; attribution comes from the published record.
func (s *server) hostedPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'self'; img-src data: 'self'; form-action 'self'; base-uri 'none'")
	parts := strings.Split(strings.TrimPrefix(r.URL.Path, "/p/"), "/")
	id := parts[0]
	thanks := len(parts) == 2 && parts[1] == "thank-you"
	if !pageIDPattern.MatchString(id) || (len(parts) != 1 && !thanks) {
		http.NotFound(w, r)
		return
	}
	if r.Method != "GET" && r.Method != "HEAD" && (r.Method != "POST" || thanks) {
		http.Error(w, "Method not allowed.", 405)
		return
	}
	if r.Method == "POST" && hookLimited("page:"+clientIP(r), 12) {
		http.Error(w, "Please wait a minute before retrying.", 429)
		return
	}
	ctx := r.Context()
	ref := s.db.Collection("campaign_pages").Doc(id)
	snap, err := ref.Get(ctx)
	if status.Code(err) == codes.NotFound {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		http.Error(w, "Page temporarily unavailable.", 503)
		return
	}
	data := snap.Data()
	cid, wid := sv(data, "cid"), sv(data, "wid")
	if cid != "" {
		_, ownErr := s.db.Collection("users").Doc(sv(data, "owner")).Collection("companies").Doc(cid).Get(ctx)
		if ownErr != nil {
			if _, e := s.crmWS(wid).Collection("brands").Doc(cid).Get(ctx); e != nil {
				http.NotFound(w, r)
				return
			}
		}
	}
	screen := leadScreen{Path: "/p/" + id, Tag: sv(data, "tag"), Version: strconv.FormatInt(int64(nv(data, "revision")), 10), Receipt: randHex(16), Confirmation: thanks}
	if json.Unmarshal([]byte(sv(data, "design")), &screen.leadDesign) != nil {
		http.Error(w, "Page unavailable.", 503)
		return
	}
	if r.Method == "HEAD" {
		w.WriteHeader(200)
		return
	}
	counts := s.db.Collection("campaign_counters").Doc(id)
	if thanks {
		receipt := r.URL.Query().Get("ref")
		if !pageIDPattern.MatchString(receipt) {
			http.NotFound(w, r)
			return
		}
		if _, e := counts.Collection("received").Doc(receipt).Get(ctx); e != nil {
			http.NotFound(w, r)
			return
		}
	} else if r.Method == "POST" {
		r.Body = http.MaxBytesReader(w, r.Body, 96<<10)
		if r.ParseForm() != nil || r.PostForm.Get("fax") != "" || !pageIDPattern.MatchString(r.PostForm.Get("receipt")) {
			http.Error(w, "Check your details and try again.", 400)
			return
		}
		screen.Values = r.PostForm
		screen.Receipt = r.PostForm.Get("receipt")
		lead, answers, validation := screen.answers(r.PostForm)
		if screen.Version != r.PostForm.Get("version") {
			screen.Error = "This page changed. Review your answers and send them again."
		} else if validation != nil {
			screen.Error = validation.Error()
		} else {
			tagLead(lead, r.PostForm, data, id)
			if err := s.savePageResponse(ctx, snap, counts, screen.Receipt, lead, answers); err != nil {
				screen.Error = "We could not save your details. Please try again."
			} else {
				http.Redirect(w, r, screen.Path+"/thank-you?ref="+screen.Receipt, http.StatusSeeOther)
				return
			}
		}
	} else {
		screen.Values = url.Values{}
		for _, k := range []string{"utm_source", "utm_medium", "utm_content"} {
			screen.Values.Set(k, clip(r.URL.Query().Get(k), 160))
		}
		if !hookLimited("view:"+id+":"+clientIP(r), 30) {
			counts.Set(ctx, map[string]any{"views": firestore.Increment(1)}, firestore.MergeAll)
		}
	}
	html, err := screen.html()
	if err != nil {
		http.Error(w, "Could not display this page.", 500)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	if screen.Error != "" {
		w.WriteHeader(http.StatusUnprocessableEntity)
	}
	w.Write([]byte(html))
}

func tagLead(lead map[string]any, v url.Values, data map[string]any, id string) {
	lead["offering_id"] = sv(data, "offering_id")
	lead["cid"], lead["campaign"] = sv(data, "cid"), sv(data, "tag")
	lead["utmSource"] = clip(v.Get("utm_source"), 80)
	lead["utmMedium"] = clip(v.Get("utm_medium"), 80)
	lead["adName"] = clip(v.Get("utm_content"), 160)
	lead["landingPages"] = []string{id}
}

// Resolve contacts and record answers in the same transaction as the receipt.
// Refreshing the confirmation or resubmitting a completed form never adds another lead.
func (s *server) savePageResponse(ctx context.Context, page *firestore.DocumentSnapshot, counts *firestore.DocumentRef, receipt string, lead map[string]any, answers string) error {
	meta := page.Data()
	wid := sv(meta, "wid")
	ws := s.crmWS(wid)
	contacts := ws.Collection("leads")
	received := counts.Collection("received").Doc(receipt)
	owner := s.crmPickOwner(ctx, wid)
	if phone := normPhone(sv(lead, "phone")); phone != "" {
		lead["phoneKey"] = phone
	}
	return s.db.RunTransaction(ctx, func(ctx context.Context, tx *firestore.Transaction) error {
		if _, err := tx.Get(received); err == nil {
			return nil
		} else if status.Code(err) != codes.NotFound {
			return err
		}
		current, err := tx.Get(page.Ref)
		if err != nil || !current.UpdateTime.Equal(page.UpdateTime) {
			return errors.New("page changed")
		}
		if _, err := tx.Get(ws); err != nil {
			return err
		}
		var existing *firestore.DocumentSnapshot
		for _, field := range []string{"email", "phoneKey"} {
			value := sv(lead, field)
			if value == "" {
				continue
			}
			it := tx.Documents(contacts.Where(field, "==", value))
			for {
				d, e := it.Next()
				if e == iterator.Done {
					break
				}
				if e != nil {
					it.Stop()
					return e
				}
				if sv(d.Data(), "cid") == sv(meta, "cid") {
					existing = d
					break
				}
			}
			it.Stop()
			if existing != nil {
				break
			}
		}
		now := time.Now()
		increments := map[string]any{"submissions": firestore.Increment(1)}
		contact := contacts.NewDoc()
		kind := "created"
		if existing == nil {
			lead["ownerUid"], lead["status"], lead["tags"] = owner, "new", []string{}
			lead["createdAt"], lead["updatedAt"], lead["createdBy"] = now, now, ""
			if err := tx.Create(contact, lead); err != nil {
				return err
			}
			increments["newLeads"] = firestore.Increment(1)
		} else {
			kind = "note"
			contact = existing.Ref
			owner = sv(existing.Data(), "ownerUid")
			if err := tx.Set(contact, map[string]any{"landingPages": firestore.ArrayUnion(page.Ref.ID), "updatedAt": now}, firestore.MergeAll); err != nil {
				return err
			}
		}
		note := "Landing page · " + sv(meta, "tag") + " · " + sv(lead, "utmSource") + " · " + sv(lead, "adName") + "\n" + answers
		if err := tx.Create(ws.Collection("activities").NewDoc(), map[string]any{
			"relType": "leads", "relId": contact.ID, "relName": sv(lead, "name"), "type": kind, "text": note,
			"ownerUid": owner, "byUid": "", "at": now, "cid": sv(meta, "cid"),
		}); err != nil {
			return err
		}
		if err := tx.Set(counts, increments, firestore.MergeAll); err != nil {
			return err
		}
		return tx.Create(received, map[string]any{"at": now})
	})
}
