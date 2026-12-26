package main

import (
	"cloud.google.com/go/firestore"
	"context"
	"encoding/json"
	"net/http/httptest"
	"os"
	"testing"
)

func TestCompanyVisibility(t *testing.T) {
	for role := range crmPerms {
		c := crmReq{cid: "aaaaaaaa", role: role, uid: "alex", scope: "all"}
		for entity := range crmEnt {
			if !c.sees(entity, c.tag(map[string]any{})) {
				t.Fatal("own company hidden", role, entity)
			}
			for _, other := range []string{"bbbbbbbb", ""} {
				if c.sees(entity, map[string]any{"cid": other, "ownerUid": c.uid}) {
					t.Fatal("foreign record visible", role, entity)
				}
			}
		}
	}
	agent := crmReq{role: "agent", scope: crmDefScope["agent"], uid: "alex"}
	if !agent.can("leads", 'e') || agent.can("leads", 'd') || agent.can("integrations", 'v') || agent.can("team", 'e') || agent.sees("leads", map[string]any{"cid": "aaaaaaaa"}) || agent.sees("leads", map[string]any{"ownerUid": "other"}) {
		t.Fatal("agent permissions")
	}
}

func TestTokenProtection(t *testing.T) {
	t.Setenv("STATE_SECRET", "")
	t.Setenv("FIREBASE_CREDENTIALS", "")
	data := map[string]any{"access": "fixture"}
	if lockTokens(data, "access") == nil {
		t.Fatal("missing key")
	}
	t.Setenv("STATE_SECRET", randHex(32))
	if err := lockTokens(data, "access"); err != nil {
		t.Fatal(err)
	}
	if sv(data, "access") == "fixture" {
		t.Fatal("plaintext")
	}
	if got, err := readToken(data, "access"); err != nil || got != "fixture" {
		t.Fatal("round trip")
	}
	t.Setenv("STATE_SECRET", randHex(32))
	if _, err := readToken(data, "access"); err == nil {
		t.Fatal("wrong key accepted")
	}
}

func TestCompanyFirestore(t *testing.T) {
	if os.Getenv("FIRESTORE_EMULATOR_HOST") != "127.0.0.1:8787" {
		t.Skip("Firestore emulator only")
	}
	ctx := context.Background()
	db, err := firestore.NewClient(ctx, "demo-ficx-"+randHex(5))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	t.Setenv("STATE_SECRET", randHex(32))
	s := server{db: db}
	owner, wid, a, b := "user", "team", "aaaaaaaa", "bbbbbbbb"
	ws := s.crmWS(wid)
	priv := db.Collection("users").Doc(owner).Collection("private")
	put := func(ref *firestore.DocumentRef, data map[string]any) {
		if _, err := ref.Set(ctx, data); err != nil {
			t.Fatal(err)
		}
	}
	put(ws, map[string]any{"hookSecret": "hook", "inboundSecret": "mail"})
	put(priv.Doc("crm"), map[string]any{"wid": wid})
	put(ws.Collection("members").Doc(owner), map[string]any{"role": "owner"})
	for _, cid := range []string{a, b} {
		put(ws.Collection("brands").Doc(cid), map[string]any{"owner": owner, "useMain": true})
		if s.connectionOwner(ctx, campaignOwner(owner, cid)) != owner {
			t.Fatal("shared login lost")
		}
		if _, dup, err := s.crmAddLead(ctx, wid, map[string]any{"cid": cid, "email": "same@example.test", "name": cid}, owner, ""); err != nil || dup {
			t.Fatal("cross-company duplicate", err)
		}
	}
	if campaignOwner(owner, a) == campaignOwner(owner, b) {
		t.Fatal("shared record namespace")
	}
	seed, err := os.ReadFile("docs/seed/topform.company.json")
	if err != nil {
		t.Fatal(err)
	}
	var setup companySetup
	if err := json.Unmarshal(seed, &setup); err != nil {
		t.Fatal(err)
	}
	setup.Step = 1
	response := httptest.NewRecorder()
	s.saveCompanySetup(response, &crmReq{ctx: ctx, uid: owner, cid: a}, &setup)
	if response.Code != 200 {
		t.Fatal(response.Body.String())
	}
	_, first, _ := s.coDoc(ctx, owner, a)
	_, second, _ := s.coDoc(ctx, owner, b)
	saved := first["setup"].(map[string]any)
	if first["name"] != setup.Company.Name || first["useMain"] != true || second["setup"] != nil ||
		saved["step"] != float64(1) || len(saved["offerings"].([]any)) != len(setup.Offerings) {
		t.Fatal("company setup was lost or crossed companies")
	}
	items := choices(first)
	if len(items) == 0 {
		t.Fatal("missing active offerings")
	}
	req := httptest.NewRequest("POST", "/", nil)
	req.Header.Set("X-Offerings", items[0].ID)
	if selectOfferings(req, first) != nil || selectOfferings(req, second) == nil {
		t.Fatal("invalid company selection")
	}
	lid, _, err := s.crmAddLead(req.Context(), wid, map[string]any{"cid": a, "name": "Tagged"}, owner, "")
	if err != nil {
		t.Fatal(err)
	}
	tagged, err := ws.Collection("leads").Doc(lid).Get(ctx)
	if err != nil || sv(tagged.Data(), "offering_id") != items[0].ID {
		t.Fatal("lead offering lost", err)
	}
	id, _ := s.applyReply(ctx, wid, b, "same@example.test", "interested", "reply", true)
	lead, err := ws.Collection("leads").Doc(id).Get(ctx)
	if err != nil || sv(lead.Data(), "cid") != b {
		t.Fatal("reply crossed companies")
	}
	put(ws.Collection("settings").Doc("ai"), map[string]any{"on": true, "info": "workspace"})
	if on, info := s.aiSettings(ctx, wid, a); on || info != "" {
		t.Fatal("AI setup crossed companies")
	}
	member := ws.Collection("members").Doc("agent")
	put(db.Collection("users").Doc("agent").Collection("private").Doc("crm"), map[string]any{"wid": wid})
	put(member, map[string]any{"role": "agent", "agentCompany": a, "scope": "all"})
	c := crmReq{s: &s, ctx: ctx, uid: "agent"}
	if state, err := c.load(); err != nil || state != "ok" || c.cid != a {
		t.Fatal("missing header did not enforce assignment", state, err)
	}
	if rows := c.list("leads"); len(rows) != 2 || sv(rows[0], "cid") != a || sv(rows[1], "cid") != a {
		t.Fatal("wrong leads", len(rows))
	}
	c.ctx = req.Context()
	if rows := c.list("leads"); len(rows) != 1 || sv(rows[0], "id") != lid {
		t.Fatal("wrong offering filter")
	}
	c.ctx = ctx
	c.cid = b
	if state, _ := c.load(); state == "ok" {
		t.Fatal("switched outside assignment")
	}
	if _, ok := s.companyInfo(ctx, "agent", a); ok {
		t.Fatal("agent can use owner credentials")
	}
	put(member, map[string]any{"role": "admin"})
	if _, ok := s.companyInfo(ctx, "agent", a); !ok {
		t.Fatal("admin denied")
	}
	put(member, map[string]any{"role": "admin", "status": "disabled"})
	if _, ok := s.companyInfo(ctx, "agent", a); ok {
		t.Fatal("revoked access cached")
	}
	put(priv.Doc("google"), map[string]any{"refreshToken": "google"})
	put(priv.Doc("social_test"), map[string]any{"access": "access", "refresh": "refresh"})
	put(db.Collection("crm_pages").Doc("123"), map[string]any{"kind": "whatsapp", "token": "wa", "wid": wid})
	if _, err := migrateTokens(ctx, db, true); err == nil {
		t.Fatal("check accepted plaintext")
	}
	for _, check := range []bool{false, false, true} {
		if n, err := migrateTokens(ctx, db, check); err != nil || n != 4 {
			t.Fatal("migration", n, err)
		}
	}
	if _, _, err := s.crmPageToken(ctx, "123", a); err == nil {
		t.Fatal("foreign WhatsApp number accepted")
	}
	if _, tok, err := s.crmPageToken(ctx, "123"); err != nil || tok != "wa:wa" {
		t.Fatal("WhatsApp migration")
	}
	if err := s.saveHook(ctx, wid, "inboundSecret", "new"); err != nil {
		t.Fatal(err)
	}
	doc, err := ws.Get(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if v, err := readToken(doc.Data(), "hookSecret"); err != nil || v != "hook" {
		t.Fatal("existing link lost")
	}
}
