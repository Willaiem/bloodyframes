"""python tools/compare.py <folder with film.json> <Chrome recording made by record.mjs> [every n-th frame, default 25] [first frame] [last frame]
Compares the Blood engine with the recording of the same film, command by command, in screen pixels. Uses 8 processes."""
import sys, os, json, numpy as np
from collections import Counter
from multiprocessing import Pool
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import bf
N = ['END', 'FILL', 'STROKE', 'TEXT', 'IMAGE', 'SAVE', 'RESTORE', 'CLIP', 'LAYER']; SIZE = {0: 2, 1: 2, 2: 6, 3: 0, 4: 4, 5: 5, 6: 3}
def points(v, m):
    """verbs and coordinates of a path on the screen; rectangles and circles as corners"""
    out = []; kinds = []; i = 0; a, b, c, d, e, f = m; P = lambda x, y: out.extend((a * x + c * y + e, b * x + d * y + f))
    while i < len(v):
        k = int(v[i]); q = v[i + 1:i + 1 + SIZE[k]]; i += 1 + SIZE[k]; kinds.append(4 if k == 5 and q[4] == 0 else k)
        if k in (0, 1): P(*q)
        elif k == 2: P(*q[:2]); P(*q[2:4]); P(*q[4:])
        elif k in (4, 5): P(q[0], q[1]); P(q[0] + q[2], q[1] + q[3]); pass # corner radius: recorder.js forgets to scale it in growing bars, a browser and this engine do
        elif k == 6: P(q[0], q[1]); out.append(q[2] * a)
    return tuple(kinds), out
def parse(a, strings, images, paths):
    a = a.tolist(); i = 0; o = []
    def path(i):
        if a[i] >= 0: return i + 1, paths[int(a[i])]
        n = int(a[i + 1]); return i + 2 + n, a[i + 2:i + 2 + n]
    while i < len(a) and a[i] != 0:
        c = int(a[i])
        if c == 1: m = a[i + 2:i + 8]; j, p = path(i + 13); k, q = points(p, m); o.append((c, (a[i + 1], k), a[i + 8:i + 12] + [a[i + 12]], q))
        elif c == 2:
            n = int(a[i + 4]); e = i + 5 + n; m = a[e:e + 6]; j, p = path(e + 11); k, q = points(p, m); o.append((c, (a[i + 2], a[i + 3], n, k), a[e + 6:e + 11], [a[i + 1] * m[0]] + [x * m[0] for x in a[i + 5:e]] + q))
        elif c == 3: s = strings[int(a[i + 1])]; m = a[i + 9:i + 15]; j = i + 21; o.append((c, (s.strip(), a[i + 4], a[i + 6], a[i + 8]), a[i + 15:i + 19] + [a[j - 1]], [(m[0] * a[i + 2] + m[4]) if s[0] != ' ' else 0, m[3] * a[i + 3] + m[5], a[i + 5] * m[0], a[i + 7], a[i + 19]]))
        elif c == 4: m = a[i + 11:i + 17]; r = a[i + 6:i + 10]; j = i + 17; o.append((c, (images[int(a[i + 1])],), [a[i + 10]], a[i + 2:i + 6] + [m[0] * r[0] + m[4], m[3] * r[1] + m[5], r[2] * m[0], r[3] * m[3]]))
        elif c == 7: m = a[i + 3:i + 9]; j, p = path(i + 9); k, q = points(p, m); o.append((c, (a[i + 1], a[i + 2], k), [], q))
        elif c == 8: j = i + 2; o.append((c, (), [a[i + 1]], []) if a[i + 1] < .998 else (5, (), [], [])) # a layer this opaque is a plain SAVE
        else: j = i + 1; o.append((c, (), [], []))
        i = j
    # a SAVE without a clip of its own changes nothing: drop the pair. Neither does a fill that is fully covered by the map.
    keep = [True] * len(o); st = []
    for n, x in enumerate(o):
        if x[0] in (5, 8): st.append([n, x[0] == 8])
        elif x[0] == 7 and st: st[-1][1] = True
        elif x[0] == 6 and st:
            s = st.pop()
            if not s[1]: keep[s[0]] = keep[n] = False
    o = [x for n, x in enumerate(o) if keep[n]]
    o = [x for x in o if not (x[0] in (1, 2, 3) and x[2][3] < .002)] # invisible
    q = [] # neither does a clip or a layer with nothing drawn inside
    for x in o:
        if x[0] == 6:
            j = len(q) - 1
            while j >= 0 and q[j][0] == 7: j -= 1
            if j >= 0 and q[j][0] in (5, 8): del q[j:]; continue
        q.append(x)
    o = []; wait = 0 # a SAVE counts from its first clip
    for x in q:
        if x[0] == 5: wait += 1; continue
        if x[0] == 7: o += [(5, (), [], [])] * wait; wait = 0
        o.append(x)
    first = next((n for n, x in enumerate(o) if x[0] == 4), 0); return o[max(0, first - 1):]
def same_land(x, y): # the rectangle around the faded land is larger in the Blood engine
    return x[0] == 1 and x[1] == y[1] and len(x[1][1]) > 1 and x[1][1][0] == 4 and x[1][0] == 1
def work(a):
    d, rec, frames = a; film = bf.Film(d); t = json.load(open(d + '/tables.json', encoding='utf-8')); sc = json.load(open(rec + '/scene.json')); T = [json.load(open(f'{rec}/w{w}.json', encoding='utf-8')) for w in range(sc['workers'])]; fd = [open(f'{rec}/w{w}.f32', 'rb') for w in range(sc['workers'])]
    first = sc.get('first', 0); bad = Counter(); worst = {}; tot = 0
    for k in frames:
        w, p, n = sc['index'][k]; fd[w].seek(p * 4); A = parse(np.frombuffer(fd[w].read(n * 4), np.float32), T[w]['strings'], T[w]['images'], T[w]['paths']); B = parse(film.frame((k + first) / 60), t['strings'], t['images'], film.paths)
        def note(kind, size, info):
            bad[kind] += 1
            if size > worst.get(kind, (-1,))[0]: worst[kind] = (round(size, 4), f'frame {k}', info)
        if [x[:2] for x in A] != [x[:2] for x in B]:
            l = next((i for i, (x, y) in enumerate(zip(A, B)) if x[:2] != y[:2]), min(len(A), len(B))); show = lambda q: (N[q[l][0]], str(q[l][1])[:70], [round(z, 2) for z in q[l][3][:5]]) if l < len(q) else None
            note('FRAME WITH OTHER COMMANDS', 0, (len(A), len(B), 'at', l, show(A), show(B))); continue
        for x, y in zip(A, B):
            tot += 1; u, v = (x[3][4:], y[3][4:]) if same_land(x, y) else (x[3], y[3])
            dp = max(map(lambda p, q: abs(p - q), u, v), default=0); dc = max(map(lambda p, q: abs(p - q), x[2], y[2]), default=0)
            if dp > .05: note(N[x[0]] + ' position > ' + ('1' if dp > 1 else '0.05') + ' px', dp, (str(x[1])[:60], [round(z, 2) for z in u[:6]], [round(z, 2) for z in v[:6]]))
            if dc > .004: note(N[x[0]] + ' colour', dc, (str(x[1])[:60], [round(z, 3) for z in x[2]], [round(z, 3) for z in y[2]]))
    return tot, bad, worst, len(frames)
if __name__ == '__main__':
    d, rec = sys.argv[1:3]; step = int(sys.argv[3]) if len(sys.argv) > 3 else 25; a, b = [int(x) for x in sys.argv[4:6]] or [0, 10**9]; F = list(range(a, min(b, json.load(open(rec + '/scene.json'))['frames']), step)); P = 8
    with Pool(P) as p: R = p.map(work, [(d, rec, F[i::P]) for i in range(P)])
    bad = sum((r[1] for r in R), Counter()); print(sum(r[3] for r in R), 'frames,', sum(r[0] for r in R), 'commands compared; different:', dict(bad) or 'none')
    for k in bad: print('  ', k, max((r[2][k] for r in R if k in r[2]), key=lambda w: w[0]))
    sys.exit(bool(bad))
