#!/usr/bin/env python3
"""merge.py [--drop BOX/DIR:driver ...] OUTROOT BOX/DIR... : one results dir from several bench.sh result dirs
(shards on different boxes). Writes OUTROOT/<date>-<driver-sha7...>/{results.jsonl,pins.json,shards/<box>/<dir>/}.
A driver built at two versions keeps both pins (the second as <driver>@<sha7>)."""
import json, os, re, shutil, sys
args = sys.argv[1:]
drop = {}
while args and args[0] == "--drop":
    d, _, drv = args[1].partition(":"); drop.setdefault(d.rstrip("/"), set()).add(drv); args = args[2:]
outroot, dirs = args[0], [d.rstrip("/") for d in args[1:]]
lines, drivers, shards, dates = [], {}, [], []
sha7 = lambda v: (re.search(r"[0-9a-f]{7,}", str(v)) or re.search(r".+", str(v))).group(0)[:7]
for d in dirs:
    key = "/".join(d.split("/")[-2:])
    p = json.load(open(os.path.join(d, "pins.json")))
    dates.append(p["date"])
    for k, v in p.get("drivers", {}).items():
        if k in drivers and str(drivers[k].get("version")) != str(v.get("version")):
            k = "%s@%s" % (k, sha7(v.get("version")))
        drivers.setdefault(k, v)
    skip = drop.get(key, set())
    got = [l for l in open(os.path.join(d, "results.jsonl")) if l.strip() and json.loads(l).get("driver") not in skip]
    shards.append({"dir": key, "box": p["host"].get("box"), "host": p["host"], "command": p["command"], "date": p["date"],
                   "toolchain": p.get("toolchain"), "bench_sha": p.get("bench_sha"), "lines": len(got), "dropped_drivers": sorted(skip)})
    lines += got
seen = ["%s-%s" % (k.replace("-driver", "").split("@")[0], sha7(drivers[k].get("version"))) for k in sorted(drivers)]
name = min(dates)[:10] + "-" + "-".join(dict.fromkeys(seen))
out = os.path.join(outroot, name)
os.makedirs(out, exist_ok=False)
open(os.path.join(out, "results.jsonl"), "w").writelines(lines)
json.dump({"date": min(dates), "dates": dates, "drivers": drivers, "shards": shards,
           "commands": ["%s: %s" % (s["box"], s["command"]) for s in shards]}, open(os.path.join(out, "pins.json"), "w"), indent=1)
for d in dirs:
    shutil.copytree(d, os.path.join(out, "shards", *d.split("/")[-2:]), ignore=shutil.ignore_patterns("results.jsonl", "SCOREBOARD.md"))
print(out)
