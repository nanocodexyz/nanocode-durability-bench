#!/usr/bin/env python3
# watch.py OUT: poll workerd smaps_rollup every 100 ms until SIGTERM; write max of each field (kB)
import sys,os,time,json,signal,glob
out=sys.argv[1]; mx={}
def dump(*a):
    json.dump(mx,open(out,'w')); sys.exit(0)
signal.signal(signal.SIGTERM,dump)
while True:
    for p in glob.glob('/proc/[0-9]*/comm'):
        try:
            if open(p).read().strip()!='workerd': continue
            d=os.path.dirname(p)
            for l in open(d+'/smaps_rollup'):
                k,_,v=l.partition(':'); v=v.split()
                if v and v[-1]=='kB': mx[k]=max(mx.get(k,0),int(v[0]))
        except Exception: pass
    time.sleep(0.1)
