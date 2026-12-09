import json,sys,os
v,r=sys.argv[1:]; h=os.path.expanduser('~/x/')
try: d=[json.loads(l) for l in open(h+f'{v}-r{r}/results.jsonl') if l.strip()][0]
except Exception as e: print(v,r,'NA',e); sys.exit()
p=h+f'{v}-r{r}.smaps.json'
s=json.load(open(p)) if os.path.exists(p) else {}
print(v,r,'peak',d.get('peak_rss_mb'),'heapT',d.get('heap_total_peak_mib'),'wasm',d.get('wasm_peak_mib'),'anonMB',round(s.get('Anonymous',0)/1024,1),'fileMB',round(s.get('Pss_File',0)/1024,1),'rssMB',round(s.get('Rss',0)/1024,1),'dnf' if d.get('dnf') else '')
