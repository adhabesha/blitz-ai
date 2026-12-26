package main

// WhatsApp Business (Cloud API): messages arrive through the same Meta webhook and land in CRM Chats and Automations.

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

func waFailure(code int) string {
	switch code {
	case 131030:
		return "WhatsApp rejected this recipient (131030). For a test sender, add and verify the recipient in Metaâ€™s WhatsApp API Setup. For customer chats, check the registered business Phone Number ID in Lead sources."
	case 131047:
		return "The WhatsApp 24-hour reply window has closed (131047). Wait for a new message or use an approved template."
	case 190:
		return "WhatsApp rejected the access token (190). Reconnect this number under Lead sources."
	case 0:
		return "WhatsApp could not confirm this send. Check the conversation before retrying."
	default:
		return fmt.Sprintf("WhatsApp rejected the message (Meta error %d). Check the number and connection under Lead sources.", code)
	}
}

// Older automation failures contain a truncated Graph response rather than
// a complete JSON object. Translate those on read without rewriting history.
var waStoredCode = regexp.MustCompile(`(?:\(#|"code"\s*:\s*)([0-9]+)\b`)

func waChatError(cv map[string]any) string {
	msg := sv(cv, "lastError")
	if sv(cv, "status") == "human" {
		// Older manual replies did not clear the previous automation failure.
		return ""
	}
	if m := waStoredCode.FindStringSubmatch(msg); m != nil {
		code, _ := strconv.Atoi(m[1])
		return waFailure(code)
	}
	if strings.Contains(msg, "Recipient phone number not in allowed list") {
		return waFailure(131030)
	}
	if strings.HasPrefix(msg, "Message failed:") {
		return waFailure(0)
	}
	return msg
}

func waSend(ctx context.Context, tok, phoneID, to, text string) error {
	return waPost(ctx, tok, phoneID, map[string]any{
		"messaging_product": "whatsapp", "to": reDigits.ReplaceAllString(to, ""), "type": "text", "text": map[string]any{"body": text}})
}
func waPost(ctx context.Context, tok, phoneID string, payload map[string]any) error {
	b, _ := json.Marshal(payload)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://graph.facebook.com/v21.0/"+phoneID+"/messages", bytes.NewReader(b))
	if err != nil {
		return errors.New(waFailure(0))
	}
	req.Header.Set("Authorization", "Bearer "+tok)
	req.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return errors.New(waFailure(0))
	}
	defer resp.Body.Close()
	var result struct {
		Error    struct{ Code int }
		Messages []struct{ ID string }
	}
	if json.NewDecoder(io.LimitReader(resp.Body, 64<<10)).Decode(&result) != nil ||
		resp.StatusCode/100 != 2 || result.Error.Code != 0 || len(result.Messages) == 0 || result.Messages[0].ID == "" {
		return errors.New(waFailure(result.Error.Code))
	}
	return nil
}

func (s *server) crmWhatsApp(w http.ResponseWriter, r *http.Request) {
	c := s.crmNeed(w, r)
	if c == nil {
		return
	}
	if !c.can("integrations", 'v') {
		c.deny(w, "view WhatsApp")
		return
	}
	base := strings.TrimRight(env("BASE_URL"), "/")
	if base == "" {
		base = "https://" + r.Host
	}
	it := s.db.Collection("crm_pages").Where("wid", "==", c.wid).Documents(c.ctx)
	defer it.Stop()
	out := []map[string]any{}
	for {
		d, err := it.Next()
		if err != nil {
			break
		}
		if x := d.Data(); sv(x, "kind") == "whatsapp" && c.inCo(x) {
			out = append(out, map[string]any{"id": d.Ref.ID, "name": sv(x, "name"), "display": sv(x, "display")})
		}
	}
	jsonOut(w, map[string]any{"numbers": out, "webhookUrl": base + "/api/crm/meta/webhook", "verifyToken": metaVerifyToken(), "appSecretSet": env("FACEBOOK_APP_SECRET") != ""})
}

func (s *server) crmWhatsAppConnect(w http.ResponseWriter, r *http.Request) {
	c := s.crmNeed(w, r)
	if c == nil {
		return
	}
	if !c.can("integrations", 'e') {
		c.deny(w, "connect WhatsApp")
		return
	}
	var in struct{ PhoneID, Token string }
	if !readBody(w, r, &in, 4<<10) {
		return
	}
	in.PhoneID, in.Token = strings.TrimSpace(in.PhoneID), strings.TrimSpace(in.Token)
	if !regexp.MustCompile(`^\d{8,20}$`).MatchString(in.PhoneID) || len(in.Token) < 20 {
		http.Error(w, "Enter the Phone number ID (digits only) and the access token from the Meta WhatsApp setup page.", 400)
		return
	}
	if !c.canLinkPage(in.PhoneID) {
		http.Error(w, "Check whether this number is already linked to another company or workspace.", 400)
		return
	}
	var info struct {
		Display string `json:"display_phone_number"`
		Name    string `json:"verified_name"`
	}
	ctx, cancel := context.WithTimeout(c.ctx, 25*time.Second)
	defer cancel()
	if err := getJSON(ctx, "https://graph.facebook.com/v21.0/"+in.PhoneID+"?"+url.Values{"fields": {"display_phone_number,verified_name"}, "access_token": {in.Token}}.Encode(), &info); err != nil {
		http.Error(w, "Meta did not accept that Phone number ID and token: "+trunc(strings.ReplaceAll(err.Error(), in.Token, "***"), 160), 400)
		return
	}
	data := map[string]any{"wid": c.wid, "ownerUid": c.uid, "kind": "whatsapp", "cid": c.cid, "token": in.Token, "display": info.Display,
		"name": "WhatsApp " + firstNonEmptyStr(info.Display, info.Name)}
	if err := lockTokens(data, "token"); err != nil {
		http.Error(w, "Cannot store connection", 500)
		return
	}
	_, err := s.db.Collection("crm_pages").Doc(in.PhoneID).Set(c.ctx, data)
	if err != nil {
		http.Error(w, "Could not save.", 500)
		return
	}
	jsonOut(w, map[string]string{"display": info.Display})
}

func (s *server) crmWhatsAppRemove(w http.ResponseWriter, r *http.Request) {
	c := s.crmNeed(w, r)
	if c == nil {
		return
	}
	if !c.can("integrations", 'd') {
		c.deny(w, "remove WhatsApp")
		return
	}
	var in struct{ ID string }
	if !readBody(w, r, &in, 1<<10) || in.ID == "" || strings.Contains(in.ID, "/") {
		return
	}
	ref := s.db.Collection("crm_pages").Doc(in.ID)
	if d, err := ref.Get(c.ctx); err == nil && sv(d.Data(), "wid") == c.wid && c.inCo(d.Data()) && sv(d.Data(), "kind") == "whatsapp" {
		ref.Delete(c.ctx)
	}
	jsonOut(w, map[string]bool{"ok": true})
}

// waEvents handles webhook events of the whatsapp_business_account object.
func (s *server) waEvents(body []byte) {
	var ev struct {
		Entry []struct {
			Changes []struct {
				Field string `json:"field"`
				Value struct {
					Metadata struct {
						PhoneID string `json:"phone_number_id"`
					} `json:"metadata"`
					Contacts []struct {
						WaID    string `json:"wa_id"`
						Profile struct {
							Name string `json:"name"`
						} `json:"profile"`
					} `json:"contacts"`
					Messages []struct {
						From, ID, Type, Timestamp string
						Image, Document           struct{ ID, Caption string }
						Text                      struct {
							Body string `json:"body"`
						} `json:"text"`
						Audio struct {
							ID string `json:"id"`
						} `json:"audio"`
					} `json:"messages"`
				} `json:"value"`
			} `json:"changes"`
		} `json:"entry"`
	}
	if json.Unmarshal(body, &ev) != nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Second)
	defer cancel()
	for _, en := range ev.Entry {
		for _, ch := range en.Changes {
			if ch.Field != "messages" || len(ch.Value.Messages) == 0 {
				continue
			}
			pid := ch.Value.Metadata.PhoneID
			d, err := s.db.Collection("crm_pages").Doc(pid).Get(ctx)
			if err != nil || sv(d.Data(), "kind") != "whatsapp" {
				s.hookLog(ctx, "", "whatsapp event", "Received for phone number ID "+pid+" but no workspace has it connected. Add it under Lead sources > WhatsApp.")
				continue
			}
			token, err := readToken(d.Data(), "token")
			if err != nil || token == "" {
				continue
			}
			wid, tok := sv(d.Data(), "wid"), "wa:"+token
			for _, m := range ch.Value.Messages {
				name := ""
				for _, c := range ch.Value.Contacts {
					if c.WaID == m.From {
						name = c.Profile.Name
					}
				}
				name = firstNonEmptyStr(name, "+"+m.From)
				text := strings.TrimSpace(m.Text.Body)
				text = firstNonEmptyStr(text, m.Image.Caption, m.Document.Caption)
				stamp, err := strconv.ParseInt(m.Timestamp, 10, 64)
				if err != nil {
					continue
				}
				e := flowEvent{company: sv(d.Data(), "cid"), owner: sv(d.Data(), "ownerUid"), wid: wid, tok: tok, pageID: pid, wa: true, sender: m.From, name: name, text: text, mid: m.ID, at: time.Unix(stamp, 0)}
				if !s.acceptWA(ctx, e) {
					continue
				}
				s.hookLog(ctx, campaignOwner(wid, e.company), "whatsapp event", "Message from "+name+" ("+m.Type+")")
				switch m.Type {
				case "image":
					e.media, text = m.Image.ID, m.Image.Caption
				case "document":
					e.media, text = m.Document.ID, m.Document.Caption
				case "audio":
					e.voice = true
					if env("STT_URL") != "" {
						text, err = s.waTranscribe(ctx, token, m.Audio.ID)
						if err != nil || text == "" {
							e.media = m.Audio.ID
						}
					} else {
						e.media = m.Audio.ID
					}
				}
				if text == "" {
					text = "[" + firstNonEmptyStr(m.Type, "message") + "]"
				}
				f := map[string]any{"name": clip(name, 120), "phone": "+" + m.From, "cid": sv(d.Data(), "cid"), "source": "wa_dm", "sourceRef": "wa_dm:" + m.From}
				if label := campaignInMessage(text); label != "" {
					f["campaign"] = label
					if _, part, ok := strings.Cut(text, "[offers:"); ok {
						if ids, _, closed := strings.Cut(part, "]"); closed && offeringIDs.MatchString(ids) {
							f["offering_id"] = ids
						}
					}
				}
				e.leadID = s.crmInboundID(ctx, wid, f, "WhatsApp: "+ctext(text, 500))
				e.text, e.offers = text, sv(f, "offering_id")
				if e.leadID != "" {
					s.crmFlow(ctx, e)
				}
			}
		}
	}
}
