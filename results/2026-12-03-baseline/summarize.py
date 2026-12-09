#!/usr/bin/env python3
"""Medians of the tagged JSON lines run.sh writes, as the README's markdown table."""
import json, statistics, sys

rows = [json.loads(l) for l in open(sys.argv[1]) if l.strip()]
by = {}
for r in rows:
    by.setdefault(r['_tag'], []).append(r)

def med(tag, key):
    vals = [r[key] for r in by.get(tag, []) if isinstance(r.get(key), (int, float))]
    return statistics.median(vals) if vals else None

def fmt(v, unit='', digits=2):
    if v is None:
        return '-'
    if isinstance(v, float) and not v.is_integer():
        return f'{v:,.{digits}f}{unit}'
    return f'{int(v):,}{unit}'

arms = [
    ('Allen SQLite FULL', 'allen-full', 'allen-mem', 'allen-resume', 'allen-ro-lease'),
    ('nc RowStore NORMAL', 'nc-normal', 'nc-mem', 'nc-resume-%s-nn', 'nc-ro-nn'),
    ('nc RowStore FULL', 'nc-full', 'nc-mem', 'nc-resume-%s-nf', None),
    ('nc JSONL', 'nc-jsonl', 'nc-mem', 'nc-resume-%s-nj', 'nc-ro-nj'),
    ('nc gatelog NORMAL', 'nc-gatelog-normal', 'nc-mem', 'nc-resume-%s-gn', 'nc-ro-gn'),
    ('nc gatelog FULL', 'nc-gatelog-full', 'nc-mem', 'nc-resume-%s-gf', None),
]
def resume_tag(pattern, kind):
    if pattern == 'allen-resume':
        return 'allen-resume-' + kind
    return pattern % kind

lines = ['| | ' + ' | '.join(a[0] for a in arms) + ' |', '|---' * (len(arms) + 1) + '|']
def row(name, f):
    lines.append('| ' + name + ' | ' + ' | '.join(f(a) for a in arms) + ' |')

def per_turn(a, key, scale=1.0, unit='', digits=2):
    v = med(a[1], key); t = med(a[1], 'turns')
    return fmt(v * scale / t if v is not None and t else None, unit, digits)

row('overhead/turn (mean, durable - own mem)', lambda a: fmt((med(a[1], 'turn_ms_mean') - med(a[2], 'turn_ms_mean')) if med(a[1], 'turn_ms_mean') is not None and med(a[2], 'turn_ms_mean') is not None else None, ' ms', 3))
row('turn mean / p50 / p99 ms', lambda a: f"{fmt(med(a[1], 'turn_ms_mean'), '', 2)} / {fmt(med(a[1], 'turn_ms_p50'), '', 2)} / {fmt(med(a[1], 'turn_ms_p99'), '', 2)}")
row('own mem turn mean ms', lambda a: fmt(med(a[2], 'turn_ms_mean'), '', 2))
row('written/turn (write_bytes)', lambda a: per_turn(a, 'write_bytes', 1 / 1024, ' KiB', 1))
row('fsyncs / 1K turns', lambda a: per_turn(a, 'fsyncs', 1000, '', 0))
row('disk after close', lambda a: fmt(med(a[1], 'disk_bytes_after_close') / 1e6 if med(a[1], 'disk_bytes_after_close') is not None else None, ' MB', 2))
row('peak RSS, 1K-turn run (VmHWM)', lambda a: fmt(med(a[1], 'peak_rss_mb'), ' MB', 1))
row('main to ready (run)', lambda a: fmt(med(a[1], 'main_to_ready_ms'), ' ms', 2))
row('resume cold ms', lambda a: fmt(med(resume_tag(a[3], 'cold'), 'resume_ms'), ' ms', 1))
row('resume warm ms', lambda a: fmt(med(resume_tag(a[3], 'warm'), 'resume_ms'), ' ms', 1))
row('resume cold read_bytes / rchar', lambda a: f"{fmt(med(resume_tag(a[3], 'cold'), 'resume_read_bytes') / 1e6 if med(resume_tag(a[3], 'cold'), 'resume_read_bytes') is not None else None, ' MB')} / {fmt(med(resume_tag(a[3], 'cold'), 'resume_rchar') / 1e6 if med(resume_tag(a[3], 'cold'), 'resume_rchar') is not None else None, ' MB')}")
row('resume writes / fsyncs (warm)', lambda a: f"{fmt(med(resume_tag(a[3], 'warm'), 'write_bytes'), ' B')} / {fmt(med(resume_tag(a[3], 'warm'), 'fsyncs'))}")
def ro(a, key, unit='', scale=None, digits=2):
    if not a[4]:
        return '-'
    v = med(a[4], key)
    if v is not None and scale:
        v = v * scale
    return fmt(v, unit, digits)
row('read-only resume cold ms', lambda a: ro(a, 'resume_ms', ' ms', None, 1))
row('read-only writes (write_bytes / wchar)', lambda a: '-' if not a[4] else f"{fmt(med(a[4], 'write_bytes'), ' B')} / {fmt(med(a[4], 'wchar'), ' B')}")
row('read-only fsyncs', lambda a: ro(a, 'fsyncs'))
row('read-only files byte-identical', lambda a: '-' if not a[4] else str(all(r.get('files_identical') for r in by.get(a[4], []))).lower())
row('read-only rchar / cold read_bytes', lambda a: '-' if not a[4] else f"{fmt(med(a[4], 'resume_rchar') / 1e6, ' MB')} / {fmt(med(a[4], 'resume_read_bytes') / 1e6, ' MB')}")
print('\n'.join(lines))
print()
idle = [('Allen mem', 'allen-idle', 'main_to_first_ready_ms'), ('nc mem', 'nc-idle-mem', 'main_to_first_session_ready_ms'), ('nc gatelog', 'nc-idle-gatelog', 'main_to_first_session_ready_ms')]
print('| idle, 1,000 sessions | KiB/session | main to first session ready | writes | fsyncs |')
print('|---|---|---|---|---|')
for name, tag, key in idle:
    print(f"| {name} | {fmt(med(tag, 'kib_per_session'), '', 1)} | {fmt(med(tag, key), ' ms', 2)} | {fmt(med(tag, 'write_bytes'), ' B')} | {fmt(med(tag, 'fsyncs'))} |")
print()
extra = [('Allen read-only, no lease', 'allen-ro-nolease'), ('nc gatelog read-only, --sqlite-ro plain', 'nc-ro-gn-plain'), ('nc gatelog read-only, --render spliced', 'nc-ro-gn-spliced'), ('nc RowStore read-only warm', 'nc-ro-warm-nn'), ('nc gatelog read-only warm', 'nc-ro-warm-gn')]
print('| other read-only opens | ms | write_bytes | fsyncs | identical | rchar |')
print('|---|---|---|---|---|---|')
for name, tag in extra:
    if tag in by:
        print(f"| {name} | {fmt(med(tag, 'resume_ms'), '', 1)} | {fmt(med(tag, 'write_bytes'))} | {fmt(med(tag, 'fsyncs'))} | {str(all(r.get('files_identical') for r in by[tag])).lower()} | {fmt(med(tag, 'resume_rchar') / 1e6, ' MB')} |")
print()
print('| strace -f -c cross-check | fsync-family calls (strace) | in-process count |')
print('|---|---|---|')
for tag in sorted(t for t in by if t.startswith('strace-')):
    r = by[tag][0]
    print(f"| {tag[7:]} | {r.get('_strace_syncs')} | {r.get('fsyncs')} |")
