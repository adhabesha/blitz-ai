# Firestore operations

Keep Render pointed at the same Firebase project. Firebase Auth handles email accounts, password storage and reset. Firestore backups cover database documents. Keep Auth recovery and the encryption key separate from the database backup.

## Before deploying

Use the existing FIREBASE_PROJECT_ID and FIREBASE_CREDENTIALS environment variables. Preserve the exact STATE_SECRET used for Admin settings. If unset, the existing key depends on the exact FIREBASE_CREDENTIALS string. Keep that value in a secure secret store and plan a key migration before changing it. Never put these values in Git.

From the repository root with credentials authorized to manage backups, check existing [Firestore backup schedules](https://firebase.google.com/docs/firestore/backups). Backups and test restores can incur charges.

```powershell
go run ./cmd/firestore list
# Only if a daily schedule is missing
go run ./cmd/firestore schedule
go run ./cmd/firestore list
```

The command requests daily backups with 14 days of retention. Confirm a ready backup for the default database before migrating. Restrict access to older backups because they may contain legacy credentials.

## Migrate once

Deploy the updated code to all instances before migrating. From the repository root in a trusted environment with the same secrets, run each command and check the exit status.

```powershell
go run . migrate-tokens
go run . check-tokens
```

The first command encrypts legacy Google, social, WhatsApp and webhook credentials in place. It can be rerun after a concurrent update. The second reads and verifies encrypted fields without writing. Both exit before serving requests or starting jobs. Keep the reported count for restore comparisons. Older app versions cannot read the encrypted fields.

## Test recovery

Choose a ready post-migration backup from the list command. Restore into a new database and wait for completion. Set RESTORE_DATABASE to the generated name printed by the restore command.

```powershell
go run ./cmd/firestore restore 'projects/PROJECT/locations/LOCATION/backups/BACKUP'
$env:RESTORE_DATABASE = 'ficx-check-REPLACE'
go run . check-tokens
Remove-Item Env:RESTORE_DATABASE
```

Compare the count with the backup date, then inspect two known company records and lead counts in the restored database. A zero count alone does not verify recovery. Keep the app on the original database during this drill. Retire the test database after review.

## Company access

Invite an agent from the selected team company. Outside a company, an agent invitation covers untagged CRM records only. Owners and admins can still use the workspace overview. Earlier untagged records, reports and settings remain in their original account. A shared login reuses provider credentials only. Configure company-specific AI and outreach settings and use the company-specific inbound URL for new forwarding rules.
