package main

import (
	"context"
	"errors"
	"os"
	"strings"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/iterator"
)

// Unversioned documents predate field encryption. Never treat a failed
// decryption as a provider credential.
func lockTokens(data map[string]any, fields ...string) error {
	if os.Getenv("STATE_SECRET") == "" && os.Getenv("FIREBASE_CREDENTIALS") == "" {
		return errors.New("missing encryption key")
	}
	for _, field := range fields {
		if value := sv(data, field); value != "" {
			encrypted, err := seal(value)
			if err != nil {
				return err
			}
			data[field] = encrypted
		}
	}
	data["tokenFormat"] = "v1"
	return nil
}

func readToken(data map[string]any, field string) (string, error) {
	value := sv(data, field)
	if _, ok := data["tokenFormat"]; !ok || value == "" {
		return value, nil
	}
	if sv(data, "tokenFormat") != "v1" {
		return "", errors.New("unknown token format")
	}
	return unseal(value)
}

// A repeatable offline migration. Use a snapshot precondition so reconnecting
// during migration cannot overwrite newer credentials.
func migrateTokens(ctx context.Context, db *firestore.Client, checkOnly bool) (int, error) {
	count := 0
	for _, group := range []string{"private", "crm_pages", "crm_workspaces"} {
		it := db.CollectionGroup(group).Documents(ctx)
		defer it.Stop()
		for {
			doc, err := it.Next()
			if err == iterator.Done {
				break
			}
			if err != nil {
				return count, err
			}
			data := doc.Data()
			var fields []string
			switch {
			case group == "crm_workspaces":
				fields = []string{"hookSecret", "inboundSecret"}
			case group == "crm_pages" && sv(data, "kind") == "whatsapp":
				fields = []string{"token"}
			case group == "private" && doc.Ref.ID == "google":
				fields = []string{"refreshToken"}
			case group == "private" && strings.HasPrefix(doc.Ref.ID, "social_"):
				fields = []string{"access", "refresh"}
			default:
				continue
			}
			if _, ok := data["tokenFormat"]; ok {
				for _, key := range fields {
					if _, err := readToken(data, key); err != nil {
						return count, err
					}
				}
			} else {
				if checkOnly {
					return count, errors.New("unencrypted token document")
				}
				if err := lockTokens(data, fields...); err != nil {
					return count, err
				}
				updates := []firestore.Update{{Path: "tokenFormat", Value: "v1"}}
				for _, key := range fields {
					if sv(data, key) != "" {
						updates = append(updates, firestore.Update{Path: key, Value: data[key]})
					}
				}
				if _, err := doc.Ref.Update(ctx, updates, firestore.LastUpdateTime(doc.UpdateTime)); err != nil {
					return count, err
				}
			}
			count++
		}
	}
	return count, nil
}

// Rotate one secret without leaving the other field unencrypted on old workspaces.
func (s *server) saveHook(ctx context.Context, wid, key, value string) error {
	ref := s.crmWS(wid)
	return s.db.RunTransaction(ctx, func(ctx context.Context, tx *firestore.Transaction) error {
		snap, err := tx.Get(ref)
		if err != nil {
			return err
		}
		data := map[string]any{}
		for _, field := range []string{"hookSecret", "inboundSecret"} {
			v, err := readToken(snap.Data(), field)
			if err != nil {
				return err
			}
			if v != "" {
				data[field] = v
			}
		}
		data[key] = value
		if err := lockTokens(data, "hookSecret", "inboundSecret"); err != nil {
			return err
		}
		return tx.Set(ref, data, firestore.MergeAll)
	})
}
