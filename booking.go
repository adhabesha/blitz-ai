package main

import (
	"context"
	"errors"
	"regexp"
	"sort"
	"strings"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/iterator"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

const slotLayout = "2006-01-02 15:04"

type bookingConfig struct {
	Slots    string `firestore:"slots"`
	Follow   string `firestore:"follow"`
	Reminder string `firestore:"reminder"`
}

func (s *server) bookingSettings(wid, cid string) *firestore.DocumentRef {
	return s.crmWS(wid).Collection("settings").Doc("booking_" + aiDocID(cid))
}

var approvedFormat = regexp.MustCompile(`^[a-z0-9_]+ [a-z]{2,3}(_[A-Z]{2})?$`)

func (b bookingConfig) valid() bool {
	for _, v := range []string{b.Follow, b.Reminder} {
		if v != "" && !approvedFormat.MatchString(v) {
			return false
		}
	}
	lines := strings.Split(b.Slots, "\n")
	if len(lines) > 200 {
		return false
	}
	for _, v := range lines {
		if v = strings.TrimSpace(v); v != "" {
			if _, err := time.Parse(slotLayout, v); err != nil {
				return false
			}
		}
	}
	return true
}

func (b bookingConfig) available(now time.Time) []string {
	var out []string
	for _, line := range strings.Split(b.Slots, "\n") {
		v := strings.TrimSpace(line)
		if t, err := time.Parse(slotLayout, v); err == nil && t.After(now) {
			out = append(out, v)
		}
	}
	sort.Strings(out)
	return out
}

type appointmentJob struct {
	Wid, Cid, Page, Sender, Mid, Slot string
	Due                               time.Time
	Rest                              []time.Time
}

func newAppointmentJob(e flowEvent, slot string, now time.Time) appointmentJob {
	j := appointmentJob{Wid: e.wid, Cid: e.company, Page: e.pageID, Sender: e.sender, Mid: e.mid, Slot: slot}
	var times []time.Time
	if slot == "" {
		for _, h := range []int{2, 24, 72, 168, 336} {
			times = append(times, now.Add(time.Duration(h)*time.Hour))
		}
	} else {
		at, _ := time.Parse(slotLayout, slot)
		for _, offset := range []time.Duration{24 * time.Hour, 2 * time.Hour, 15 * time.Minute} {
			if t := at.Add(-offset); t.After(now) {
				times = append(times, t)
			}
		}
	}
	if len(times) > 0 {
		j.Due, j.Rest = times[0], times[1:]
	}
	return j
}

func (s *server) jobRef(e flowEvent) *firestore.DocumentRef {
	return s.db.Collection("waAppointments").Doc(hid(e.wid, e.company, e.sender))
}
func (s *server) slotRef(e flowEvent, slot string) *firestore.DocumentRef {
	return s.bookingSettings(e.wid, e.company).Collection("reserved").Doc(slot)
}

func (s *server) offerSlot(ctx context.Context, e flowEvent, cv map[string]any, reply string) string {
	if at, _ := time.Parse(slotLayout, sv(cv, "booked")); at.After(time.Now()) {
		return reply
	}
	delete(cv, "booked")
	cv["salesAlert"] = "Hot lead · follow up"
	if at, _ := time.Parse(slotLayout, sv(cv, "offered")); at.After(time.Now()) {
		return reply
	}
	d, err := s.bookingSettings(e.wid, e.company).Get(ctx)
	var b bookingConfig
	if err != nil || d.DataTo(&b) != nil {
		return reply
	}
	for _, slot := range b.available(time.Now()) {
		if _, err := s.slotRef(e, slot).Get(ctx); status.Code(err) == codes.NotFound {
			cv["offered"] = slot
			return reply + "\n" + ifs(strings.ContainsAny(e.text, "ابتثجحخدذرزسشصضطظعغفقكلمنهوي"), "للحجز في "+slot+" UTC أرسل حجز.", "Reply BOOK to reserve "+slot+" UTC.")
		}
	}
	return reply
}

var slotUnavailable = errors.New("slot unavailable")

func (s *server) reserveSlot(ctx context.Context, e flowEvent, slot string) error {
	return s.db.RunTransaction(ctx, func(ctx context.Context, tx *firestore.Transaction) error {
		d, err := tx.Get(s.bookingSettings(e.wid, e.company))
		if err != nil {
			return err
		}
		var b bookingConfig
		if err = d.DataTo(&b); err != nil {
			return err
		}
		now := time.Now()
		slots := b.available(now)
		i := sort.SearchStrings(slots, slot)
		if i == len(slots) || slots[i] != slot {
			return slotUnavailable
		}
		p, err := readPolicy(tx, s.waContact(e))
		if err != nil {
			return err
		}
		if p["lastEvent"] != e.mid || p["blocked"] == true || p["optOut"] == true || timeOf(p["bookedAt"]).After(now) {
			return slotUnavailable
		}
		at, _ := time.Parse(slotLayout, slot)
		if err = tx.Create(s.slotRef(e, slot), map[string]any{"sender": e.sender, "leadId": e.leadID, "page": e.pageID, "createdAt": now}); err != nil {
			return err
		}
		if err = tx.Set(s.waContact(e), map[string]any{"bookedAt": at}, firestore.MergeAll); err != nil {
			return err
		}
		j := newAppointmentJob(e, slot, now)
		if b.Reminder == "" || j.Due.IsZero() {
			return tx.Delete(s.jobRef(e))
		}
		return tx.Set(s.jobRef(e), j)
	})
}

func (s *server) bookReply(ctx context.Context, e flowEvent, cv map[string]any) bool {
	slot := sv(cv, "offered")
	if slot == "" || (!strings.EqualFold(e.text, "BOOK") && e.text != "حجز") {
		return false
	}
	if on, _ := s.aiSettings(ctx, e.wid, e.company); !on {
		return false
	}
	err := s.reserveSlot(ctx, e, slot)
	delete(cv, "offered")
	reply := ifs(e.text == "حجز", "تم تأكيد الحجز: ", "Booking confirmed for ") + slot + " UTC."
	if err != nil {
		reply = ifs(e.text == "حجز", "تعذر الحجز. سيتواصل معك الفريق.", "We couldn't reserve that time. Our team will help.")
		pauseAgent(cv, "Check appointment availability.")
	} else {
		cv["booked"], cv["salesAlert"] = slot, "Booked · "+slot+" UTC"
	}
	if err := s.manualChat(ctx, e, reply); err != nil {
		pauseAgent(cv, err.Error())
	} else {
		logMsg(cv, "out", reply)
		cv["lastOutAt"] = time.Now()
	}
	return true
}

// A reply changes lastEvent even on another company number. Never restart a
// completed or interrupted campaign on the next qualification message.
func (s *server) startFollow(ctx context.Context, e flowEvent, cv map[string]any) {
	if sv(cv, "booked") != "" {
		return
	}
	err := s.db.RunTransaction(ctx, func(ctx context.Context, tx *firestore.Transaction) error {
		b, err := readPolicy(tx, s.bookingSettings(e.wid, e.company))
		if err != nil || sv(b, "follow") == "" {
			return err
		}
		p, err := readPolicy(tx, s.waContact(e))
		if err != nil {
			return err
		}
		if p["lastEvent"] != e.mid || p["optIn"] != true || p["optOut"] == true || p["blocked"] == true || p["started"] == true || timeOf(p["bookedAt"]).After(time.Now()) {
			return nil
		}
		if err = tx.Set(s.waContact(e), map[string]any{"started": true}, firestore.MergeAll); err != nil {
			return err
		}
		return tx.Set(s.jobRef(e), newAppointmentJob(e, "", time.Now()))
	})
	if err != nil {
		cv["salesAlert"] = "Hot lead · check follow-up settings"
	}
}

func (s *server) runAppointments(ctx context.Context) error {
	it := s.db.Collection("waAppointments").Where("Due", "<=", time.Now()).OrderBy("Due", firestore.Asc).Documents(ctx)
	defer it.Stop()
	var failure error
	for {
		d, err := it.Next()
		if err == iterator.Done {
			return failure
		}
		if err != nil {
			return err
		}
		if err = s.dispatchAppointment(ctx, d); err != nil {
			failure = err
		}
	}
}

// Claim before contacting Meta. Skip older missed steps after downtime.
func (s *server) dispatchAppointment(ctx context.Context, d *firestore.DocumentSnapshot) error {
	var j appointmentJob
	if err := d.DataTo(&j); err != nil {
		return err
	}
	e := flowEvent{wa: true, wid: j.Wid, company: j.Cid, pageID: j.Page, sender: j.Sender}
	ref := s.crmWS(j.Wid).Collection("convos").Doc(conversationID(e, "whatsapp"))
	var message string
	err := s.db.RunTransaction(ctx, func(ctx context.Context, tx *firestore.Transaction) error {
		message = ""
		current, err := tx.Get(d.Ref)
		if status.Code(err) == codes.NotFound {
			return nil
		}
		if err != nil {
			return err
		}
		now := time.Now()
		if !current.UpdateTime.Equal(d.UpdateTime) || j.Due.After(now) {
			return nil
		}
		p, err := readPolicy(tx, s.waContact(e))
		if err != nil {
			return err
		}
		cv, err := readPolicy(tx, ref)
		if err != nil {
			return err
		}
		cfg, err := readPolicy(tx, s.bookingSettings(j.Wid, j.Cid))
		if err != nil {
			return err
		}
		ai, err := readPolicy(tx, s.crmWS(j.Wid).Collection("settings").Doc(aiDocID(j.Cid)))
		if err != nil {
			return err
		}
		if j.Cid == "" || cv["cid"] != j.Cid || cv["senderId"] != j.Sender || cv["pageId"] != j.Page || cv["status"] == "human" || ai["on"] != true || p["optIn"] != true || p["optOut"] == true || p["blocked"] == true {
			return tx.Delete(d.Ref)
		}
		tmpl := sv(cfg, "follow")
		if j.Slot != "" {
			at := timeOf(p["bookedAt"])
			if !at.After(now) || at.UTC().Format(slotLayout) != j.Slot {
				return tx.Delete(d.Ref)
			}
			tmpl = sv(cfg, "reminder")
		} else if p["lastEvent"] != j.Mid || cv["lastMid"] != j.Mid || timeOf(p["bookedAt"]).After(now) {
			return tx.Delete(d.Ref)
		}
		if !approvedFormat.MatchString(tmpl) {
			return tx.Delete(d.Ref)
		}
		message = "/template " + tmpl
		next := j
		for len(next.Rest) > 0 {
			next.Due, next.Rest = next.Rest[0], next.Rest[1:]
			if next.Due.After(now) {
				return tx.Set(d.Ref, next)
			}
		}
		return tx.Delete(d.Ref)
	})
	if err != nil || message == "" {
		return err
	}
	wid, tok, err := s.crmPageToken(ctx, e.pageID, e.company)
	if err != nil || wid != e.wid || !strings.HasPrefix(tok, "wa:") || len(tok) <= 3 {
		err = errors.New("Reconnect WhatsApp to send scheduled messages.")
	} else {
		e.tok = tok
		err = s.manualChat(ctx, e, message)
	}
	sendErr := err
	return s.db.RunTransaction(ctx, func(ctx context.Context, tx *firestore.Transaction) error {
		doc, err := tx.Get(ref)
		if err != nil {
			return err
		}
		cv := doc.Data()
		if cv["cid"] != e.company {
			return nil
		}
		if sendErr != nil {
			return tx.Update(ref, []firestore.Update{{Path: "salesAlert", Value: "Scheduled WhatsApp message failed · check connection, template and limits"}, {Path: "updatedAt", Value: time.Now()}})
		}
		logMsg(cv, "out", message)
		return tx.Update(ref, []firestore.Update{{Path: "msgs", Value: cv["msgs"]}, {Path: "updatedAt", Value: time.Now()}, {Path: "lastOutAt", Value: time.Now()}})
	})
}
