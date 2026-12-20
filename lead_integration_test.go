package main

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"strings"
	"testing"

	"cloud.google.com/go/firestore"
)

// This test never connects to a real account or database.
func TestLandingPageToCRM(t *testing.T) {
	if os.Getenv("FIRESTORE_EMULATOR_HOST") != "127.0.0.1:8787" {
		t.Skip("Firestore emulator only")
	}
	ctx := context.Background()
	db, err := firestore.NewClient(ctx, "demo-ficx-pages")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := &server{db: db}
	uid, brand, wid := randHex(10), randHex(10), randHex(10)
	user, ws := db.Collection("users").Doc(uid), s.crmWS(wid)
	set := func(ref *firestore.DocumentRef, data map[string]any) {
		if _, err := ref.Set(ctx, data); err != nil {
			t.Fatal(err)
		}
	}
	set(user.Collection("companies").Doc(brand), map[string]any{"name": "Studio"})
	set(user.Collection("private").Doc("crm"), map[string]any{"wid": wid})
	set(ws, map[string]any{"name": "Studio"})
	member := ws.Collection("members").Doc(uid)
	set(member, map[string]any{"role": "marketing"})
	set(db.Collection("users").Doc(campaignOwner(uid, brand)).Collection("runadsgen").Doc("state"), map[string]any{"state": `{"tag":"summer"}`})
	design := sampleDesign()
	editor := func(op string, version, expect int) string {
		t.Helper()
		b, _ := json.Marshal(map[string]any{"op": op, "page": design, "revision": version})
		r := httptest.NewRequest("POST", "/api/rag/page?id=state", bytes.NewReader(b))
		w := httptest.NewRecorder()
		s.pageForCampaign(w, r, &crmReq{s: s, ctx: ctx, r: r, uid: uid, cid: brand}, uid, "state")
		if w.Code != expect {
			t.Fatalf("%s got %d %s", op, w.Code, w.Body.String())
		}
		var res struct{ ID string }
		json.Unmarshal(w.Body.Bytes(), &res)
		return res.ID
	}
	visit := func(path string, form url.Values, expect int) *httptest.ResponseRecorder {
		t.Helper()
		method := "GET"
		if form != nil { method = "POST" }
		r := httptest.NewRequest(method, path, strings.NewReader(form.Encode()))
		r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		w := httptest.NewRecorder()
		s.hostedPage(w, r)
		if w.Code != expect {
			t.Fatalf("expected %d, got %d: %s", expect,w.Code, w.Body.String())
		}
		return w
	}
	id := editor("draft", 0, 200)
	path := "/p/" + id
	visit(path, nil, 404)
	if editor("publish", 1, 200) != id { t.Fatal("URL changed") }
	editor("publish", 1, 409)
	design.Headline = "A revised headline"
	editor("draft", 2, 200)
	page := visit(path+"?utm_source=meta", nil, 200)
	if strings.Contains(page.Body.String(), design.Headline) || !strings.Contains(page.Body.String(), "Bring your idea to life") {
		t.Fatal("an unpublished draft leaked")
	}
	visit(path+"/thank-you", nil, 404)
	form:=url.Values{"receipt":{randHex(16)},"version":{"2"},"answer_contact":{"visitor@example.com"},"answer_quantity":{"1.5"},"answer_service":{"Repair"},"answer_agree":{"Yes"},"cid":{"other"},"utm_source":{"meta"},"utm_content":{"test-ad"}}
	form.Set("answer_contact","invalid")
	visit(path,form,422)
	form.Set("answer_contact","visitor@example.com")
	redirect:=visit(path,form,303).Header().Get("Location")
	visit(path,form,303)
	thanks:=visit(redirect,nil,200)
	if !strings.Contains(thanks.Body.String(),design.Thanks){t.Fatal("missing confirmation")}
	form.Set("receipt",randHex(16))
	visit(path,form,303)
	leads,err:=ws.Collection("leads").Documents(ctx).GetAll()
	if err!=nil||len(leads)!=1{t.Fatalf("expected one lead, got %d: %v",len(leads),err)}
	lead:=leads[0].Data()
	if sv(lead,"cid")!=brand||sv(lead,"utmSource")!="meta"||sv(lead,"campaign")!="summer"||!strings.Contains(sv(lead,"notes"),"Repair"){t.Fatal(lead)}
	counts,err:=db.Collection("campaign_counters").Doc(id).Get(ctx)
	if err!=nil||nv(counts.Data(),"newLeads")!=1||nv(counts.Data(),"submissions")!=2||nv(counts.Data(),"views")!=1{t.Fatal("wrong counters",err)}
	if editor("publish",3,200)!=id{t.Fatal("published URL changed")}
	if !strings.Contains(visit(path,nil,200).Body.String(),design.Headline){t.Fatal("republish did not update landing page")}
	editor("pause",4,200)
	visit(path,nil,404)
	set(member,map[string]any{"role":"viewer"})
	editor("publish",5,403)
	if os.Getenv("FICX_BROWSER") == "1" {
		set(member, map[string]any{"role": "marketing"})
		key:=randHex(12)
		set(db.Collection("users").Doc(campaignOwner(uid, brand)).Collection("runadsgen").Doc(key), map[string]any{"state": `{"tag":"summer"}`})
		mux := http.NewServeMux()
		mux.HandleFunc("/p/", s.hostedPage)
		mux.Handle("/runadsgen/",http.FileServer(http.FS(rgFS)))
		mux.HandleFunc("/api/rag/page",func(w http.ResponseWriter, r *http.Request){
			s.pageForCampaign(w,r,&crmReq{s:s,ctx:r.Context(),r:r,uid:uid,cid:brand},uid,key)
		})
		fixture:=httptest.NewServer(mux)
		defer fixture.Close()
		cmd:=exec.Command("node","tests/campaign.mjs")
		cmd.Env=append(os.Environ(),"FICX_TEST_ORIGIN="+fixture.URL)
		if output,err:=cmd.CombinedOutput();err!=nil{
			t.Fatalf("Chrome failed: %v\n%s",err,output)
		} else { t.Log(string(output)) }
	}
}
