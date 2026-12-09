#!/usr/bin/env bash
# Relocate Codex SQLite rollout_path/cwd inside a copied resume work directory before drop_caches.
set -euo pipefail
WORK=""
while [ $# -gt 0 ]; do
  case "$1" in
    --work) WORK="$2"; shift 2;;
    *) echo "prepare-resume.sh: unknown argument $1" >&2; exit 2;;
  esac
done
[ -n "$WORK" ] || { echo "usage: prepare-resume.sh --work DIR" >&2; exit 2; }
WORK="$(cd "$WORK" && pwd)"
exec node -e '
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const work = process.argv[1];
const codexHome = path.join(work, "codex_home");
const stateDb = path.join(codexHome, "state_5.sqlite");
const repoDir = path.join(work, "repo");
if (fs.existsSync(stateDb)) {
  const db = new DatabaseSync(stateDb);
  const rows = db.prepare("SELECT id, rollout_path FROM threads").all();
  for (const r of rows) {
    if (typeof r.rollout_path === "string") {
      const idx = r.rollout_path.indexOf("/sessions/");
      if (idx >= 0) {
        const updated = codexHome + r.rollout_path.slice(idx);
        db.prepare("UPDATE threads SET rollout_path = ?, cwd = ? WHERE id = ?").run(updated, repoDir, r.id);
      }
    }
  }
  db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
  db.close();
}
fs.writeFileSync(path.join(work, ".resume_prepared"), work + "\n");
' "$WORK"
