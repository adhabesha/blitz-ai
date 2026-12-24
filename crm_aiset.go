package main

import (
	"context"
	"net/http"
	"strings"
)

func aiDocID(cid string) string {
	if cid == "" {
		return "ai"
	}
	return "ai_" + cid
}

// aiSettings returns the saved setup for a company, falling back to the workspace one.
// Each workspace has its own, so one customer's business details never reach another's.
func (s *server) aiSettings(ctx context.Context, wid, cid string) (bool, string) {
	for _, id := range []string{aiDocID(cid), "ai"} {
		if d, err := s.crmWS(wid).Collection("settings").Doc(id).Get(ctx); err == nil {
			x := d.Data()
			return x["on"] == true, sv(x, "info")
		}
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
		jsonOut(w, map[string]any{"on": on, "info": info, "ready": aiReady()})
		return
	}
	var in struct {
		On, Generate      bool
		Info, Test, Sites string
	}
	if !readBody(w, r, &in, 40<<10) {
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
		reply, handoff, err := s.aiReply(c.ctx, in.Info, []any{map[string]any{"d": "in", "t": in.Test}})
		if err != nil {
			http.Error(w, "The AI did not answer. Ask your admin to check the AI key.", 502)
			return
		}
		jsonOut(w, map[string]any{"reply": reply, "handoff": handoff})
		return
	}
	if _, err := s.crmWS(c.wid).Collection("settings").Doc(aiDocID(c.cid)).Set(c.ctx, map[string]any{"on": in.On, "info": in.Info}); err != nil {
		http.Error(w, "Could not save.", 500)
		return
	}
	jsonOut(w, map[string]bool{"ok": true})
}
