
import json,statistics as st,collections,sys
rows=[json.loads(l) for l in open(sys.argv[1])]
g=collections.defaultdict(list)
for r in rows:
    if 'turn_ms_mean' not in r: print('ERR',r.get('label'),r.get('arm'),r.get('turns'),r.get('error')); continue
    g[(r['label'],r['arm'],r['turns'])].append(r)
print('| label | arm | N | turn ms median (min-max) | CPU ms/turn median | request body B/turn | n |')
print('|---|---|---|---|---|---|---|')
for k in sorted(g, key=lambda k:(k[2],k[1],k[0])):
    v=g[k]; t=[x['turn_ms_mean'] for x in v]; c=[x['cpu_ms_per_turn'] for x in v]
    rb=v[0].get('request_body_bytes'); rbt = '%.0f'%(rb/k[2]) if rb else '-'
    print('| %s | %s | %d | %.3f (%.3f-%.3f) | %.3f | %s | %d |'%(k[0],k[1],k[2],st.median(t),min(t),max(t),st.median(c),rbt,len(v)))
