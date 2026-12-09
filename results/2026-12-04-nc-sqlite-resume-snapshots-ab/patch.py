p='/home/ubuntu/ndb/nanocode-driver/src/main.rs'
s=open(p).read()
old='Host::Sqlite(sqlite) => Arc::new(SqlGates::sole(Arc::clone(sqlite)).await.map_err(|e| format!("gates: {e}"))?),'
assert s.count(old)==1
s=s.replace(old,'Host::Sqlite(sqlite) => Arc::new(SqlGates::sole(Arc::clone(sqlite)).await.map_err(|e| format!("gates: {e}"))?.with_snapshots()),')
open(p,'w').write(s)
