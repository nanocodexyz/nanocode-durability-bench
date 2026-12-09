
import json,statistics as st,collections,sys
rows=[json.loads(l) for l in open(sys.argv[1])]
g=collections.defaultdict(list)
for r in rows: g[(r['label'],r['arm'],r['turns'])].append(r)
print('| variant | arm | N | turn ms median (min-max) | CPU ms/turn | written/turn | disk after close |')
print('|---|---|---|---|---|---|---|')
for k in sorted(g, key=lambda k:(k[2],k[1],k[0])):
    v=g[k]; t=[x['turn_ms_mean'] for x in v]; c=[x['cpu_ms_per_turn'] for x in v]
    print('| %s | %s | %d | %.3f (%.3f-%.3f) | %.3f | %.0f B | %d |'%(k[0],k[1],k[2],st.median(t),min(t),max(t),st.median(c),v[0]['write_bytes']/k[2],v[0]['disk_bytes_after_close']))
