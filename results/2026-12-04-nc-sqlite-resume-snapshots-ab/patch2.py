p='/home/ubuntu/ndb/nanocode-driver/src/main.rs'
s=open(p).read()
for h in ('sqlite','lite'):
    old='SqlGates::sole(Arc::clone(%s)).await.map_err(|e| format!("gates: {e}"))?)'%h
    assert s.count(old)==1,h
    s=s.replace(old,'SqlGates::sole(Arc::clone(%s)).await.map_err(|e| format!("gates: {e}"))?.with_snapshots())'%h)
open(p,'w').write(s)
