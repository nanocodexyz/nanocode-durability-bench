import json,statistics as st,collections,sys
rows=[json.loads(l) for l in open(sys.argv[1])]
g=collections.defaultdict(list)
for r in rows:
    if 'turn_ms_mean' not in r: print('ERR',r.get('label'),r.get('arm'),r.get('turns'),r.get('error')); continue
    g[(r['label'],r['arm'],r['turns'])].append(r)
print('| label | arm | N | turn ms median (min-max) | CPU ms/turn median | written/turn | disk after close | peak RSS MB | n |')
print('|---|---|---|---|---|---|---|---|---|')
for k in sorted(g, key=lambda k:(k[2],k[1],k[0])):
    v=g[k]; t=[x['turn_ms_mean'] for x in v]; c=[x['cpu_ms_per_turn'] for x in v]
    wb=st.median([x.get('write_bytes') or 0 for x in v])/k[2]; dk=st.median([x.get('disk_bytes_after_close') or 0 for x in v]); rss=st.median([x.get('peak_rss_mb') or 0 for x in v])
    print('| %s | %s | %d | %.3f (%.3f-%.3f) | %.3f | %s | %s | %.1f | %d |'%(k[0],k[1],k[2],st.median(t),min(t),max(t),st.median(c),('%.0f B'%wb) if wb else '-',('%d'%dk) if dk else '-',rss,len(v)))
