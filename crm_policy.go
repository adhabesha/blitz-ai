package main

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

var humanRequest = regexp.MustCompile(`(?i)\b(human|real person|agent|complaint|complain|manager|discount|negotiate|best price|cheaper)\b|موظف|بشري|شكوى|خصم|تفاوض|مدير`)

func consentWord(t string) string {
	switch strings.ToLower(strings.Trim(strings.TrimSpace(t), " .!؟،")) {
	case "stop", "unsubscribe", "stop messages", "إيقاف", "توقف", "الغاء", "إلغاء":
		return "stop"
	case "start", "اشترك":
		return "start"
	}
	return ""
}

func (s *server) waContact(e flowEvent) *firestore.DocumentRef {
	return s.crmWS(e.wid).Collection("waContacts").Doc(aiDocID(e.company) + "_" + normPhone(e.sender))
}

func readPolicy(tx *firestore.Transaction, ref *firestore.DocumentRef) (map[string]any, error) {
	d, err := tx.Get(ref)
	if status.Code(err) == codes.NotFound {
		return map[string]any{}, nil
	}
	if err != nil {
		return nil, err
	}
	return d.Data(), nil
}

// Claim the event and apply consent before lead creation, downloads or inference.
func (s *server) acceptWA(ctx context.Context, e flowEvent) bool {
	if e.mid == "" || normPhone(e.sender) != e.sender || e.sender == "" {
		return false
	}
	ref := s.waContact(e)
	receipt := ref.Collection("events").Doc(fmt.Sprintf("%x", sha256.Sum256([]byte(e.pageID+"\x00"+e.mid))))
	ok := false
	err := s.db.RunTransaction(ctx, func(ctx context.Context, tx *firestore.Transaction) error {
		ok = false
		x, err := readPolicy(tx, ref)
		if err != nil {
			return err
		}
		if err = tx.Create(receipt, map[string]any{"at": time.Now()}); err != nil {
			return err
		}
		word := consentWord(e.text)
		x["lastEvent"] = e.mid
		if word != "" && !e.at.Before(timeOf(x["consentAt"])) {
			x["optOut"], x["optIn"], x["consentAt"] = word == "stop", word == "start", e.at
			if word == "stop" && e.company != "" {
				if err := tx.Delete(s.jobRef(e)); err != nil {
					return err
				}
			}
		}
		if x["blocked"] != true && x["optOut"] != true && time.Since(e.at) < 24*time.Hour && !e.at.After(time.Now().Add(time.Minute)) {
			if time.Since(timeOf(x["since"])) >= time.Minute {
				x["since"], x["count"] = time.Now(), int64(0)
			}
			n, _ := x["count"].(int64)
			t := strings.ToLower(e.text)
			if n < 12 && strings.Count(t, "http") < 4 && len(t) <= 8000 && (t == "" || t != sv(x, "last") || time.Since(timeOf(x["seen"])) > 5*time.Second) {
				ok = true
				x["count"], x["last"], x["seen"] = n+1, clip(t, 600), time.Now()
			}
		}
		if len(x) == 0 {
			return nil
		}
		return tx.Set(ref, x, firestore.MergeAll)
	})
	return err == nil && ok
}

func agentLimit(name string, fallback int64) int64 {
	v, err := strconv.ParseInt(env(name), 10, 64)
	if err != nil || v < 0 {
		return fallback
	}
	return v
}

// Daily UTC reservations are shared across all business numbers in a company.
func (s *server) reserveWA(ctx context.Context, e flowEvent, tokens int64, template bool) error {
	if !e.wa || e.wid == "" {
		return nil
	}
	usage := s.crmWS(e.wid).Collection("waUsage").Doc(aiDocID(e.company) + "_" + time.Now().UTC().Format("20060102"))
	return s.db.RunTransaction(ctx, func(ctx context.Context, tx *firestore.Transaction) error {
		p, err := readPolicy(tx, s.waContact(e))
		if err != nil {
			return err
		}
		if p["blocked"] == true || p["optOut"] == true {
			return errors.New("WhatsApp contact blocked or opted out.")
		}
		if template {
			if p["optIn"] != true {
				return errors.New("Templates require explicit opt-in (START).")
			}
		} else if time.Since(e.at) >= 24*time.Hour {
			return errors.New(waFailure(131047))
		}
		x, err := readPolicy(tx, usage)
		if err != nil {
			return err
		}
		m, _ := x["messages"].(int64)
		t, _ := x["tokens"].(int64)
		if m >= agentLimit("WA_DAILY_MESSAGES", 1000) || t+tokens > agentLimit("WA_DAILY_TOKENS", 2000000) {
			return errors.New("Daily WhatsApp usage limit reached. Check message and token limits.")
		}
		if tokens == 0 {
			m++
		}
		return tx.Set(usage, map[string]any{"messages": m, "tokens": t + tokens})
	})
}

func (s *server) manualChat(ctx context.Context, e flowEvent, text string) error {
	if !e.wa {
		return sendDM(ctx, e.tok, e.pageID, e.ig, e.sender, "", text, "", "")
	}
	parts := strings.Fields(text)
	template := len(parts) > 0 && parts[0] == "/template"
	if template && (len(parts) != 3 || !regexp.MustCompile(`^[a-z0-9_]+$`).MatchString(parts[1]) || !regexp.MustCompile(`^[a-z]{2,3}(_[A-Z]{2})?$`).MatchString(parts[2])) {
		return errors.New("Use /template name en_US for a Meta-approved template without variables.")
	}
	if err := s.reserveWA(ctx, e, 0, template); err != nil {
		return err
	}
	if template {
		return waPost(ctx, strings.TrimPrefix(e.tok, "wa:"), e.pageID, map[string]any{"messaging_product": "whatsapp", "to": e.sender, "type": "template", "template": map[string]any{"name": parts[1], "language": map[string]string{"code": parts[2]}}})
	}
	return waSend(ctx, strings.TrimPrefix(e.tok, "wa:"), e.pageID, e.sender, text)
}
