// Administrative commands run separately from the web service.
package main

import (
	"context"
	"crypto/rand"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	admin "cloud.google.com/go/firestore/apiv1/admin"
	pb "cloud.google.com/go/firestore/apiv1/admin/adminpb"
	"google.golang.org/api/option"
	"google.golang.org/protobuf/types/known/durationpb"
)

func daily(database string) *pb.CreateBackupScheduleRequest {
	return &pb.CreateBackupScheduleRequest{Parent: database, BackupSchedule: &pb.BackupSchedule{
		Retention:  durationpb.New(14 * 24 * time.Hour),
		Recurrence: &pb.BackupSchedule_DailyRecurrence{DailyRecurrence: &pb.DailyRecurrence{}},
	}}
}

func restoreRequest(project, name string, backups []*pb.Backup) (*pb.RestoreDatabaseRequest, error) {
	for _, b := range backups {
		if b.Name == name && b.Database == project+"/databases/(default)" && b.State == pb.Backup_READY {
			return &pb.RestoreDatabaseRequest{Parent: project, Backup: name, DatabaseId: "ficx-check-" + strings.ToLower(rand.Text()[:12])}, nil
		}
	}
	return nil, fmt.Errorf("select a ready backup of this project's default database")
}

func main() {
	id := os.Getenv("FIREBASE_PROJECT_ID")
	if id == "" || os.Getenv("FIRESTORE_EMULATOR_HOST") != "" || len(os.Args) < 2 {
		log.Fatal("Set FIREBASE_PROJECT_ID outside the emulator and specify list, schedule or restore BACKUP")
	}
	project := "projects/" + id
	database := project + "/databases/(default)"
	ctx := context.Background()
	client, err := admin.NewFirestoreAdminClient(ctx, option.WithCredentialsJSON([]byte(os.Getenv("FIREBASE_CREDENTIALS"))))
	if err != nil {
		log.Fatal(err)
	}
	defer client.Close()
	switch os.Args[1] {
	case "schedule":
		result, err := client.CreateBackupSchedule(ctx, daily(database))
		if err != nil {
			log.Fatal(err)
		}
		fmt.Println(result.Name)
	case "list", "restore":
		backups, err := client.ListBackups(ctx, &pb.ListBackupsRequest{Parent: project + "/locations/-"})
		if err != nil {
			log.Fatal(err)
		}
		if os.Args[1] == "restore" {
			if len(os.Args) != 3 {
				log.Fatal("provide a full backup name")
			}
			req, err := restoreRequest(project, os.Args[2], backups.Backups)
			if err != nil {
				log.Fatal(err)
			}
			op, err := client.RestoreDatabase(ctx, req)
			if err != nil {
				log.Fatal(err)
			}
			fmt.Println("Restoring to", req.DatabaseId)
			if _, err := op.Wait(ctx); err != nil {
				log.Fatal(err)
			}
			return
		}
		for _, b := range backups.Backups {
			if b.Database == database {
				fmt.Println(b.Name, b.State, b.SnapshotTime.AsTime())
			}
		}
		schedules, err := client.ListBackupSchedules(ctx, &pb.ListBackupSchedulesRequest{Parent: database})
		if err != nil {
			log.Fatal(err)
		}
		for _, s := range schedules.BackupSchedules {
			fmt.Println(s.Name, s.Recurrence, s.Retention.AsDuration())
		}
	default:
		log.Fatal("use list, schedule or restore BACKUP")
	}
}
