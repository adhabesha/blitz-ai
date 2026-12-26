package main

import (
	"bytes"
	"context"

	"encoding/json"
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"strings"
	"time"
	"unicode"

	"cloud.google.com/go/firestore"
)

// waDo sends a request and returns the body of a 2xx answer.
func waDo(ctx context.Context, method, u, tok, ctype string, body io.Reader) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, method, u, body)
	if err != nil {
		return nil, err
	}
	if tok != "" {
		req.Header.Set("Authorization", "Bearer "+tok)
	}
	if ctype != "" {
		req.Header.Set("Content-Type", ctype)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(io.LimitReader(resp.Body, 10<<20))
	if err == nil && resp.StatusCode/100 != 2 {
		err = errors.New("request failed: " + resp.Status)
	}
	return b, err
}

func audioForm(field, mime string, audio []byte, extra map[string]string) (*bytes.Buffer, string) {
	buf := &bytes.Buffer{}
	w := multipart.NewWriter(buf)
	for k, v := range extra {
		w.WriteField(k, v)
	}
	h := textproto.MIMEHeader{}
	h.Set("Content-Disposition", `form-data; name="`+field+`"; filename="voice.ogg"`)
	h.Set("Content-Type", mime)
	p, _ := w.CreatePart(h)
	p.Write(audio)
	w.Close()
	return buf, w.FormDataContentType()
}

// Fetch the media only from the URL returned by Meta.
func waMedia(ctx context.Context, tok, mediaID string) ([]byte, string, error) {
	b, err := waDo(ctx, http.MethodGet, "https://graph.facebook.com/v21.0/"+mediaID, tok, "", nil)
	if err != nil {
		return nil, "", err
	}
	var info struct {
		URL  string `json:"url"`
		Mime string `json:"mime_type"`
	}
	if err := json.Unmarshal(b, &info); err != nil {
		return nil, "", err
	}
	data, err := waDo(ctx, http.MethodGet, info.URL, tok, "", nil)
	if err != nil {
		return nil, "", err
	}
	mime := strings.TrimSpace(strings.Split(info.Mime, ";")[0])
	return data, mime, nil
}

func (s *server) waTranscribe(ctx context.Context, tok, mediaID string) (string, error) {
	audio, mime, err := waMedia(ctx, tok, mediaID)
	if err != nil {
		return "", err
	}
	if base := strings.TrimRight(env("STT_URL"), "/"); base != "" {
		body, ct := audioForm("file", mime, audio, map[string]string{"model": firstNonEmptyStr(env("STT_MODEL"), "whisper-1")})
		out, err := waDo(ctx, http.MethodPost, base+"/v1/audio/transcriptions", "", ct, body)
		if err != nil {
			return "", err
		}
		var r struct{ Text string }
		err = json.Unmarshal(out, &r)
		return strings.TrimSpace(r.Text), err
	}
	return "", errors.New("no transcription service")
}

func waSpeak(ctx context.Context, tok, phoneID, to, voice, text string) error {
	b, _ := json.Marshal(map[string]string{"model": firstNonEmptyStr(env("TTS_MODEL"), "tts-1"), "voice": voice, "input": text, "response_format": "opus"})
	audio, err := waDo(ctx, http.MethodPost, strings.TrimRight(env("TTS_URL"), "/")+"/v1/audio/speech", "", "application/json", bytes.NewReader(b))
	if err != nil {
		return err
	}
	graph := "https://graph.facebook.com/v21.0/" + phoneID
	body, ct := audioForm("file", "audio/ogg", audio, map[string]string{"messaging_product": "whatsapp", "type": "audio/ogg"})
	out, err := waDo(ctx, http.MethodPost, graph+"/media", tok, ct, body)
	if err != nil {
		return err
	}
	var m struct{ ID string }
	if err := json.Unmarshal(out, &m); err != nil || m.ID == "" {
		return errors.New("voice upload failed")
	}
	b, _ = json.Marshal(map[string]any{"messaging_product": "whatsapp", "to": reDigits.ReplaceAllString(to, ""), "type": "audio", "audio": map[string]string{"id": m.ID}})
	_, err = waDo(ctx, http.MethodPost, graph+"/messages", tok, "application/json", bytes.NewReader(b))
	return err
}

// WhatsApp fails closed when the model cannot provide a safe answer.
func (s *server) aiAnswer(ctx context.Context, e flowEvent, info string, cv map[string]any) bool {
	result, err := s.agentReply(ctx, e, info, cv)
	if err != nil {
		cv["lastError"] = err.Error()
		if e.wa {
			pauseAgent(cv, err.Error())
			return true
		}
		return false
	}
	reply, handoff := result.Reply, result.Handoff
	hot := e.wa && e.company != "" && result.Rating == "hot" && !handoff
	if hot {
		reply = s.offerSlot(ctx, e, cv, reply)
	}
	if handoff {
		pauseAgent(cv, "")
	}
	if err = s.reserveWA(ctx, e, 0, false); err != nil {
		pauseAgent(cv, err.Error())
		return true
	}
	token := strings.TrimPrefix(e.tok, "wa:")
	spoken := false
	if e.wa && e.voice && env("TTS_URL") != "" {
		voice := firstNonEmptyStr(env("TTS_VOICE"), "alloy")
		if strings.IndexFunc(reply, func(c rune) bool { return unicode.Is(unicode.Arabic, c) }) >= 0 {
			voice = firstNonEmptyStr(env("TTS_VOICE_AR"), voice)
		}
		spoken = waSpeak(ctx, token, e.pageID, e.sender, voice, reply) == nil
	}
	if !spoken {
		if err := sendDM(ctx, e.tok, e.pageID, e.ig, e.sender, "", reply, "", ""); err != nil {
			flowSendFailed(cv, err)
			if handoff {
				pauseAgent(cv, sv(cv, "lastError"))
			}
			return true
		}
	}
	delete(cv, "lastError")
	logMsg(cv, "out", reply)
	if hot {
		s.startFollow(ctx, e, cv)
	}
	cv["lastOutAt"], cv["status"] = time.Now(), "open"
	if handoff {
		cv["status"], cv["humanAt"] = "human", time.Now()
	}
	return true
}

// Preserve voice notes for teams that have automatic replies turned off.
func (s *server) transcribeOnly(ctx context.Context, e flowEvent, cv map[string]any) error {
	raw, err := s.agentCall(ctx, e, `Transcribe this audio in its original language. Return only JSON {"text":"..."}.`)
	var result struct{ Text string }
	if err != nil || json.Unmarshal([]byte(cleanJSON(raw)), &result) != nil || result.Text == "" {
		return errors.New("Voice note needs review.")
	}
	msgs := cv["msgs"].([]any)
	msgs[len(msgs)-1].(map[string]any)["t"] = clip(result.Text, 600)
	if consentWord(result.Text) == "stop" {
		_, err = s.waContact(e).Set(ctx, map[string]any{"optOut": true, "optIn": false, "consentAt": e.at}, firestore.MergeAll)
	}
	return err
}
