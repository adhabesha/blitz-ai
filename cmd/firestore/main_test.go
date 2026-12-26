package main

import (
	pb "cloud.google.com/go/firestore/apiv1/admin/adminpb"
	"strings"
	"testing"
	"time"
)

func TestBackupPlan(t *testing.T) {
	project := "projects/demo"
	database := project + "/databases/(default)"
	plan := daily(database)
	if plan.Parent != database || plan.BackupSchedule.GetDailyRecurrence() == nil || plan.BackupSchedule.Retention.AsDuration() != 14*24*time.Hour {
		t.Fatal("invalid daily schedule")
	}
	b := &pb.Backup{Name: "snapshot", Database: database, State: pb.Backup_READY}
	backups := []*pb.Backup{b}
	req, err := restoreRequest(project, b.Name, backups)
	if err != nil || !strings.HasPrefix(req.DatabaseId, "ficx-check-") || req.Parent != project || req.Backup != b.Name {
		t.Fatal("unsafe restore")
	}
	if _, err := restoreRequest("projects/other", b.Name, backups); err == nil {
		t.Fatal("wrong project")
	}
	b.State = pb.Backup_CREATING
	if _, err := restoreRequest(project, b.Name, backups); err == nil {
		t.Fatal("incomplete backup")
	}
}
