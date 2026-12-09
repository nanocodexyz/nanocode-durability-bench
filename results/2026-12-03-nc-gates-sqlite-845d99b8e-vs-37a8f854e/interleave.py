#!/usr/bin/env python3
import json,os,subprocess,sys,shutil,statistics as st,resource
reps=int(sys.argv[1]); n=sys.argv[2]; out=sys.argv[3]; specs=[]
for a in sys.argv[4:]:
    label,rest=a.split('=',1); parts=rest.split(':')
    specs.append((label,os.path.expanduser(parts[0]),parts[1],parts[2] if len(parts)>2 else None))
res={s[0]:[] for s in specs}
W=os.path.expanduser('~/fp/work')
for rep in range(reps):
    order=specs[rep%len(specs):]+specs[:rep%len(specs)]
    for label,b,arm,_ in order:
        d=f'{W}/{label}-{rep}'; shutil.rmtree(d,ignore_errors=True)
        r0=resource.getrusage(resource.RUSAGE_CHILDREN)
        p=subprocess.run([b,'--arm',arm,'--mode','run','--turns',n,'--work',d],capture_output=True,text=True)
        r1=resource.getrusage(resource.RUSAGE_CHILDREN)
        if p.returncode: print(label,'FAILED',p.stderr[-800:]); continue
        o=json.loads([l for l in p.stdout.splitlines() if l.startswith('{')][-1])
        o['cpu']=(r1.ru_utime-r0.ru_utime+r1.ru_stime-r0.ru_stime)*1000/int(n)
        o['vcs']=(r1.ru_nvcsw-r0.ru_nvcsw)/int(n)
        o['rep']=rep; o['label']=label
        res[label].append(o); shutil.rmtree(d,ignore_errors=True)
json.dump(res,open(out,'w'))
for label,b,arm,memlabel in specs:
    os_=res[label]; t=[o['turn_ms_mean'] for o in os_]
    if not t: continue
    mem={o['rep']:o for o in res.get(memlabel,[])} if memlabel else {}
    ov=[o['turn_ms_mean']-mem[o['rep']]['turn_ms_mean'] for o in os_ if o['rep'] in mem]
    cov=[o['cpu']-mem[o['rep']]['cpu'] for o in os_ if o['rep'] in mem]
    print(f"{label:10s} turn {st.median(t):.3f} p50 {st.median([o['turn_ms_p50'] for o in os_]):.3f} ov {st.median(ov) if ov else 0:.3f} cpu {st.median([o['cpu'] for o in os_]):.3f} cpu-ov {st.median(cov) if cov else 0:.3f} vcs {st.median([o['vcs'] for o in os_]):.2f}")
