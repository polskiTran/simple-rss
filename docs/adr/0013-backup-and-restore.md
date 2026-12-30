# Back up with VACUUM INTO and restore only into an empty directory

Copying a live database and its write-ahead log separately can capture different points in time. A SQLite snapshot avoids that race. A failed backup must leave no apparently finished file and must never replace an earlier backup.

Restoring over live state risks losing it if validation fails. A stray WAL or shared-memory file can also belong to a different database. Validate the staged copy before publishing it. The CLI runs backup and restore before the step that opens and migrates the live database for other commands, since opening a missing path creates a file.

Command results go to stdout and logs to stderr, so a report can be piped to `jq`.

See the [restore procedure](../DEPLOYMENT.md#restoring) and [backup and restore tests](../../tests/server/backup-restore.test.ts).
