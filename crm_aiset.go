package main

import (
	"context"
	"net/http"
	"strings"
	"time"
)

func aiDocID(cid string) string {
	if cid == "" {
		return "ai"
	}
	return "ai_" + cid
}

// aiSettings returns the saved setup for a company.
// Each workspace has its own, so one customer's business details never reach another's.
func (s *server) aiSettings(ctx context.Context, wid, cid string) (bool, string) {
	if d, err := s.crmWS(wid).Collection("settings").Doc(aiDocID(cid)).Get(ctx); err == nil {
		x := d.Data()
		return x["on"] == true, sv(x, "info")
	}
	return false, ""
}

// crmAI serves the setup wizard: GET reads, POST saves or tries a question.
func (s *server) crmAI(w http.ResponseWriter, r *http.Request) {
	c := s.crmNeed(w, r)
	if c == nil {
		return
	}
	need := byte('v')
	if r.Method == http.MethodPost {
		need = 'e'
	}
	if !c.can("integrations", need) {
		c.deny(w, "set up the AI assistant")
		return
	}
	if r.Method != http.MethodPost {
		on, info := s.aiSettings(c.ctx, c.wid, c.cid)
		out := map[string]any{"on": on, "info": info, "ready": aiReady()}
		if d, err := s.bookingSettings(c.wid, c.cid).Get(c.ctx); err == nil {
			out["booking"] = d.Data()
		}
		if c.cid != "" && c.can("integrations", 'e') {
			if _, data, ok := s.coDoc(c.ctx, c.uid, c.cid); ok {
				out["companyId"], out["setup"] = c.cid, data["setup"]
				if data["setup"] != nil {
					out["setup"] = profile(data)
				}
				out["name"], out["website"] = data["name"], data["website"]
			}
		}
		jsonOut(w, out)
		return
	}
	var in struct {
		Booking             *bookingConfig
		CompanyID, DraftURL string
		Setup               *companySetup
		On, Generate        bool
		Info, Test, Sites   string
		History             []map[string]string
	}
	if !readBody(w, r, &in, 512<<10) {
		return
	}
	if in.CompanyID != c.cid && (in.CompanyID != "" || in.Setup != nil || in.Booking != nil) {
		http.Error(w, "Company changed. Reopen setup.", 409)
		return
	}
	if b := in.Booking; b != nil {
		if c.cid == "" || !b.valid() {
			http.Error(w, "Check the UTC dates and template names and languages.", 400)
			return
		}
		if _, err := s.bookingSettings(c.wid, c.cid).Set(c.ctx, b); err != nil {
			http.Error(w, "Could not save booking settings.", 500)
			return
		}
		jsonOut(w, map[string]bool{"ok": true})
		return
	}
	if in.DraftURL != "" {
		s.draftOffering(w, c, in.DraftURL)
		return
	}
	if in.Setup != nil {
		s.saveCompanySetup(w, c, in.Setup)
		return
	}
	in.Info, in.Test = strings.TrimSpace(in.Info), strings.TrimSpace(in.Test)
	if in.Generate {
		draft, err := s.aiDraft(c, in.Sites, in.Info)
		if err != nil {
			http.Error(w, err.Error(), 502)
			return
		}
		jsonOut(w, map[string]string{"info": draft})
		return
	}
	if in.Info == "" {
		http.Error(w, "Write your business information first.", 400)
		return
	}
	if in.Test != "" {
		if consentWord(in.Test) == "stop" || humanRequest.MatchString(in.Test) {
			jsonOut(w, agentResult{Reply: ifs(consentWord(in.Test) == "stop", "Opted out. No reply sent.", "Paused for a team member."), Handoff: true})
			return
		}
		cv := map[string]any{}
		for _, m := range in.History {
			if m["d"] == "out" {
				cv["lastOutAt"] = time.Now()
			}
			logMsg(cv, m["d"], m["t"])
		}
		logMsg(cv, "in", in.Test)
		result, err := s.agentReply(c.ctx, flowEvent{owner: c.uid, company: c.cid, text: in.Test}, in.Info, cv)
		if err != nil {
			http.Error(w, err.Error(), 502)
			return
		}
		jsonOut(w, result)
		return
	}
	if _, err := s.crmWS(c.wid).Collection("settings").Doc(aiDocID(c.cid)).Set(c.ctx, map[string]any{"on": in.On, "info": in.Info}); err != nil {
		http.Error(w, "Could not save.", 500)
		return
	}
	jsonOut(w, map[string]bool{"ok": true})
}
