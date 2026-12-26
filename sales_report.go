package main

import (
	"context"
	"net/http"
	"strconv"
	"time"
)

type salesPeriod struct {
	from, end time.Time
	days      int
}

func reportPeriod(r *http.Request, now time.Time) (salesPeriod, bool) {
	q := r.URL.Query()
	days := 30
	if v := q.Get("days"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || (n != 0 && n != 1 && n != 7 && n != 30 && n != 90 && n != 365) {
			return salesPeriod{}, false
		}
		days = n
	}
	today := now.UTC().Truncate(24 * time.Hour)
	through := today
	if v := q.Get("through"); v != "" {
		d, err := time.Parse("2006-01-02", v)
		if err != nil || d.After(today) || d.Year() < 1970 {
			return salesPeriod{}, false
		}
		through = d
	}
	end := through.AddDate(0, 0, 1)
	from := time.Time{}
	if days > 0 {
		from = end.AddDate(0, 0, -days)
	}
	return salesPeriod{from, end, days}, true
}
func (p salesPeriod) contains(t time.Time) bool {
	return !t.IsZero() && !t.Before(p.from) && t.Before(p.end)
}

// Older converted deals inherit the offering from the visible lead.
func reportDeal(ctx context.Context, d map[string]any, visible map[string]bool) bool {
	if tag := sv(d, "offering_id"); tag != "" {
		return matchesOffering(ctx, tag)
	}
	return selected(ctx).IDs == "" || visible[sv(d, "leadId")]
}

func (c *crmReq) reportRecords(entities ...string) (map[string][]map[string]any, error) {
	records := map[string][]map[string]any{}
	for _, e := range entities {
		rows, err := c.readRecords(e, 0)
		if err != nil {
			return nil, err
		}
		records[e] = rows
	}
	return records, nil
}
