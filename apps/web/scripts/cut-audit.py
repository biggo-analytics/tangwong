#!/usr/bin/env python3
"""Cut audit for the furniture catalog (apps/web/scripts/decor-catalog.mjs + src/art/house + src/art/rooms).

For every sprite it finds the sprite's source rectangle in the original LimeZu sheet (a single is matched back to its
place in the theme sheet by pixels) and checks the crop edge: an opaque pixel on the crop's border that has an opaque
neighbour just OUTSIDE the crop means the object goes on past the crop (a cut). Writes a JSON report and contact sheets.

  python3 scripts/cut-audit.py [--out DIR] [--json report.json]
Needs: pillow, numpy, node; the packs under ~/claude/office/Tileset (LIMEZU_DIR to change).
Reviewed false positives live in scripts/decor/cut-accepted.json; the fixes (whole-object crops) in scripts/decor/fixes.json.
"""
import json, os, re, sys, glob, subprocess
import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.dirname(HERE)
TS = os.environ.get('LIMEZU_DIR', os.path.expanduser('~/claude/office/Tileset'))
MI = os.path.join(TS, 'moderninteriors-win/1_Interiors/16x16')
MO = os.path.join(TS, 'Modern_Office_Revamped_v1.2')
SINGLES = os.path.join(MI, 'Theme_Sorter_Singles')
OUT = os.path.expanduser('~/claude/office/tangwong-shots')
for i, a in enumerate(sys.argv):
    if a == '--out': OUT = sys.argv[i + 1]
os.makedirs(OUT, exist_ok=True)
ACCEPTED = json.load(open(os.path.join(HERE, 'decor/cut-accepted.json')))  # reviewed false positives: id -> why
FIXES_IDS = set(json.load(open(os.path.join(HERE, 'decor/fixes.json')))['rects'])
A = 8  # alpha above this counts as "there is something"

_img = {}
def load(p):
    if p not in _img: _img[p] = np.array(Image.open(p).convert('RGBA'))
    return _img[p]

SHEETS = {f: os.path.join(MI, 'Theme_Sorter', f) for f in os.listdir(os.path.join(MI, 'Theme_Sorter')) if f.endswith('.png')}
OFFICE_SHEET = os.path.join(MO, 'Modern_Office_16x16.png')

def theme_sheet(dirname):
    n = dirname.split('_')[0]
    for f, p in SHEETS.items():
        if f.split('_')[0] == n: return p
    return None

PAD = 80
def padded(p):
    k = ('pad', p)
    if k not in _img:
        s = load(p)
        _img[k] = np.pad(s, ((PAD, PAD), (PAD, PAD), (0, 0)))
    return _img[k]

def packed(p):
    k = ('pk', p)
    if k not in _img:
        S = padded(p).astype(np.uint32)
        _img[k] = (S[..., 0] << 24) | (S[..., 1] << 16) | (S[..., 2] << 8) | S[..., 3]
    return _img[k]

def match(sprite, sheet_path):
    """All (x, y) in sheet coordinates where the sprite's opaque pixels sit exactly on the sheet."""
    P = packed(sheet_path)
    h, w = sprite.shape[:2]
    sp = sprite.astype(np.uint32)
    spk = (sp[..., 0] << 24) | (sp[..., 1] << 16) | (sp[..., 2] << 8) | sp[..., 3]
    ys, xs = np.nonzero(sprite[..., 3] == 255)
    if len(xs) < 4: return []
    rng = np.random.default_rng(1)
    pick = rng.choice(len(xs), size=min(60, len(xs)), replace=False)
    H, W = P.shape
    # first sample: every place where that colour is
    i0 = pick[0]
    cy, cx = np.nonzero(P == spk[ys[i0], xs[i0]])
    cy = cy - ys[i0]; cx = cx - xs[i0]
    keep = (cy >= 0) & (cx >= 0) & (cy + h <= H) & (cx + w <= W)
    cy, cx = cy[keep], cx[keep]
    for i in pick[1:]:
        if not len(cy): return []
        keep = P[cy + ys[i], cx + xs[i]] == spk[ys[i], xs[i]]
        cy, cx = cy[keep], cx[keep]
    res = []
    for y, x in zip(cy, cx):
        reg = P[y:y + h, x:x + w]
        good = (reg[ys, xs] == spk[ys, xs]).mean()
        if good > 0.97: res.append((int(x) - PAD, int(y) - PAD))
    return res

def dark(px):
    """the pack's outline colour (and its darker shades): an object's edge, not its inside"""
    return max(int(px[0]), int(px[1]), int(px[2])) < 125

def shadow(px):
    """the floor shadow the pack draws under objects (a flat colour on the sheets): never part of an object"""
    return px[3] < 255 or (px[0], px[1], px[2]) == (167, 151, 150)

def solid(px):
    return px[3] > A and not shadow(px)

_fft = {}
def match_mask(sprite, sheet_path, need=0.9):
    """Fallback when the single's colours differ a little from the sheet (re-exported pack versions): match the
    outline of solid pixels. Returns [(x, y, iou)] best first."""
    S = load(sheet_path)
    k = sheet_path
    if k not in _fft:
        M = ((S[..., 3] > 200) & ~((S[..., 0] == 167) & (S[..., 1] == 151) & (S[..., 2] == 150))).astype(np.float64)
        H, W = M.shape
        sz = (H + 128, W + 128)
        Mp = np.zeros(sz); Mp[64:64 + H, 64:64 + W] = M
        ii = np.pad(Mp.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
        _fft[k] = (sz, np.fft.rfft2(Mp), ii)
    sz, FM, ii = _fft[k]
    T = ((sprite[..., 3] > 200) & ~((sprite[..., 0] == 167) & (sprite[..., 1] == 151) & (sprite[..., 2] == 150))).astype(np.float64)
    h, w = T.shape
    n = T.sum()
    if n < 20 or h > sz[0] - 70 or w > sz[1] - 70: return []
    Tp = np.zeros(sz); Tp[:h, :w] = T
    inter = np.fft.irfft2(FM * np.conj(np.fft.rfft2(Tp)), s=sz)  # inter[y, x] = sum M[y+j, x+i] T[j, i]
    Hh, Ww = sz[0] - h + 1, sz[1] - w + 1
    loc = ii[h:h + Hh, w:w + Ww] - ii[0:Hh, w:w + Ww] - ii[h:h + Hh, 0:Ww] + ii[0:Hh, 0:Ww]
    iou = inter[:Hh, :Ww] / np.maximum(n + loc - inter[:Hh, :Ww], 1)
    y, x = np.unravel_index(np.argmax(iou), iou.shape)
    if iou[y, x] < need: return []
    # refine: the exact offset within +-4 px where the most solid pixels have the sheet's colour
    ys, xs = np.nonzero(sprite[..., 3] == 255)
    best = (-1, 0, 0)
    for dy in range(-4, 5):
        for dx in range(-4, 5):
            X, Y = int(x) - 64 + dx, int(y) - 64 + dy
            if X < 0 or Y < 0 or X + w > S.shape[1] or Y + h > S.shape[0]: continue
            sc = (S[Y + ys, X + xs, :3] == sprite[ys, xs, :3]).all(-1).mean()
            if sc > best[0]: best = (sc, X, Y)
    if best[0] < 0: return [(int(x) - 64, int(y) - 64, float(iou[y, x]))]
    return [(best[1], best[2], float(iou[y, x]))]

def edges(sheet_path, x, y, w, h):
    """Which sides of the crop (x,y,w,h) of the sheet have the object going on outside: {side: count}.
    Counts border pixels that are opaque, are not outline (an object's own edge is outlined), and have an opaque
    pixel just outside the crop. A neighbouring object that merely stands next to the crop has its own outline there."""
    S = padded(sheet_path)
    X, Y = x + PAD, y + PAD
    out = {}
    for side in 'LRTB':
        n = 0
        if side in 'LR':
            cx = X if side == 'L' else X + w - 1
            ox = X - 1 if side == 'L' else X + w
            for j in range(h):
                p = S[Y + j, cx]
                if not shadow(p) and not dark(p) and any(solid(S[Y + j + d, ox]) for d in (-1, 0, 1)): n += 1
        else:
            cy = Y if side == 'T' else Y + h - 1
            oy = Y - 1 if side == 'T' else Y + h
            for i in range(w):
                p = S[cy, X + i]
                if not shadow(p) and not dark(p) and any(solid(S[oy, X + i + d]) for d in (-1, 0, 1)): n += 1
        if n >= 2: out[side] = n
    return out

def soft_edges(sheet_path, x, y, w, h):
    """Second, softer test (review list, not a verdict): sides where a run of >= 4 OUTLINE pixels on the crop border has
    an opaque pixel straight outside it. edges() skips outline pixels (an object's own edge is outlined), so a cut that
    runs through an outline (the photo frame of a PC set sliced at the right edge) slips past it. A neighbour that
    touches the object gives the same signal, so this only lists candidates."""
    S = padded(sheet_path)
    X, Y = x + PAD, y + PAD
    out = {}
    for side in 'LR':
        cx = X if side == 'L' else X + w - 1
        ox = X - 1 if side == 'L' else X + w
        n = sum(1 for j in range(h) if dark(S[Y + j, cx]) and not shadow(S[Y + j, cx]) and solid(S[Y + j, ox]))
        if n >= 4: out[side] = n
    return out

def touch(sprite):
    a = sprite[..., 3] > A
    return {'L': int(a[:, 0].sum()), 'R': int(a[:, -1].sum()), 'T': int(a[0].sum()), 'B': int(a[-1].sum())}

def tight(sprite):
    a = sprite[..., 3] > 0
    ys, xs = np.nonzero(a)
    return xs.min(), ys.min(), xs.max() - xs.min() + 1, ys.max() - ys.min() + 1

def resolve(src):
    """-> (kind, sprite array, sheet path or None, crop rect in sheet or None, label)"""
    if src.startswith('t:'):
        d, n = src[2:].split('#')
        files = [f for f in os.listdir(os.path.join(SINGLES, d)) if re.search(r'_0*%s\.png$' % n, f)]
        p = os.path.join(SINGLES, d, files[0])
        return 'single', load(p), theme_sheet(d), None, d + '#' + n
    if src.startswith('sheet:'):
        f, r = src[6:].split('#'); x, y, w, h = map(int, r.split(','))
        sp = os.path.join(MI, 'Theme_Sorter', f)
        return 'rect', load(sp)[y:y + h, x:x + w], sp, (x, y, w, h), f + '#' + r
    if src.startswith('office:'):
        f, _, r = src[7:].partition('#')
        if r:
            x, y, w, h = map(int, r.split(','))
            return 'rect', load(OFFICE_SHEET)[y:y + h, x:x + w], OFFICE_SHEET, (x, y, w, h), 'office:' + f + '#' + r
        p = os.path.join(MO, f)
        return 'single', load(p), OFFICE_SHEET, None, 'office:' + os.path.basename(f)
    p = os.path.join(SINGLES, src)
    return 'single', load(p), theme_sheet(src.split('/')[0]), None, src

def audit_sprite(kind, sprite, sheet, rect):
    """-> dict(status, sheet, box, edges, touch)"""
    r = {'touch': touch(sprite)}
    if kind == 'rect':
        r['sheet'] = os.path.basename(sheet); r['box'] = list(rect)
        r['edges'] = edges(sheet, *rect)
        r['status'] = 'cut?' if r['edges'] else 'ok'
        return r
    # a single: find its place in the theme sheet (then in every sheet)
    cands = [sheet] if sheet else []
    cands += [p for p in list(SHEETS.values()) + [OFFICE_SHEET] if p != sheet]
    for sp in cands:
        if sp is None: continue
        hits = match(sprite, sp)
        if hits:
            tx, ty, tw, th = tight(sprite)  # a single sits on a bigger canvas: judge the object's own box
            r['sheet'] = os.path.basename(sp); r['box'] = [hits[0][0] + int(tx), hits[0][1] + int(ty), int(tw), int(th)]; r['hits'] = len(hits)
            # judge on every hit: the object only counts as cut when it goes on at every place it is found
            es = [edges(sp, hx + int(tx), hy + int(ty), int(tw), int(th)) for hx, hy in hits]
            r['edges'] = es[0] if all(es) else {}
            r['status'] = 'cut?' if r['edges'] else 'ok'
            return r
    # colours differ from the sheet: match by shape in the theme's sheet
    for sp in ([sheet] if sheet else []) + [p for p in list(SHEETS.values()) + [OFFICE_SHEET] if p != sheet]:
        hits = match_mask(sprite, sp)
        if hits:
            hx, hy, iou = hits[0]
            tx, ty, tw, th = tight(sprite)
            r['sheet'] = os.path.basename(sp); r['box'] = [hx + int(tx), hy + int(ty), int(tw), int(th)]; r['approx'] = round(iou, 3)
            r['edges'] = {}   # shape-only match: good enough to show, not to judge
            r['status'] = 'approx'
            return r
    r['status'] = 'nomatch'; r['edges'] = {}
    return r

def own_open(sprite):
    """The sprite on its own: sides of its box where the edge is not outlined (a cut shows its inside there)."""
    tx, ty, tw, th = [int(v) for v in tight(sprite)]
    t = sprite[ty:ty + th, tx:tx + tw]
    def open_n(line): return sum(1 for p in line if not shadow(p) and not dark(p))
    own = {'L': open_n(t[:, 0]), 'R': open_n(t[:, -1]), 'T': open_n(t[0]), 'B': open_n(t[-1])}
    return {k: v for k, v in own.items() if v >= 3}

def main():
    decor = json.loads(subprocess.check_output(['node', '-e', "import('./scripts/decor-catalog.mjs').then(m=>console.log(JSON.stringify(m.DECOR)))"], cwd=WEB))
    jobs = []  # (id, view, src)
    for d in decor:
        jobs.append((d['id'], 0, d['src']))
        for i, t in enumerate(d.get('turns', [])): jobs.append((d['id'], i + 1, t))
    # house pieces and old meeting-room pieces: match the trimmed png back to the sheets
    extra = []
    for p in sorted(glob.glob(os.path.join(WEB, 'src/art/house/*.png')) + glob.glob(os.path.join(WEB, 'src/art/rooms/*.png'))):
        extra.append(p)
    results = []
    for i, (id_, view, src) in enumerate(jobs):
        kind, sprite, sheet, rect, label = resolve(src)
        r = audit_sprite(kind, sprite, sheet, rect)
        r.update(id=id_, view=view, src=src, label=label, kind=kind, size=[sprite.shape[1], sprite.shape[0]])
        r['own_open'] = own_open(sprite)
        if r.get('sheet') and r['status'] == 'ok': r['soft'] = soft_edges(sheet_path(r['sheet']), *r['box'])
        acc = ACCEPTED.get(id_ if view == 0 else '%s#%d' % (id_, view))
        if r['status'] == 'cut?' and acc: r['status'] = 'accepted'; r['reason'] = acc
        if r['status'] in ('cut?', 'accepted'): r['grow'] = grow(sheet_path(r['sheet']), r['box'])
        results.append(r)
        if i % 300 == 0: print(i, len(jobs), file=sys.stderr)
    for p in extra:
        sprite = load(p)
        t = tight(sprite)
        sp = sprite[t[1]:t[1] + t[3], t[0]:t[0] + t[2]]
        r = audit_sprite('single', sp, None, None)
        r.update(id='file:' + os.path.relpath(p, WEB), view=0, src=p, label=os.path.relpath(p, WEB), kind='file', size=[sp.shape[1], sp.shape[0]])
        r['own_open'] = own_open(sprite)
        acc = ACCEPTED.get(id_ if view == 0 else '%s#%d' % (id_, view))
        if r['status'] == 'cut?' and acc: r['status'] = 'accepted'; r['reason'] = acc
        if r['status'] == 'cut?' and ACCEPTED.get(r['id']): r['status'] = 'accepted'; r['reason'] = ACCEPTED[r['id']]
        if r['status'] in ('cut?', 'accepted'): r['grow'] = grow(sheet_path(r['sheet']), r['box'])
        results.append(r)
    json.dump(results, open(os.path.join(OUT, 'cut-audit.json'), 'w'), indent=1)
    # contact sheets: every sprite still flagged-and-accepted (red = the crop, green = what the connected pixels cover)
    acc = [r for r in results if r['status'] in ('cut?', 'accepted') and 'sheet' in r]
    for n in range(0, len(acc), 12): contact(acc[n:n + 12], os.path.join(OUT, 'cut-audit-%02d.png' % (n // 12 + 1)), cols=3, z=4, ctx=12)
    # and the fixed ones: the new crop (red) in its sheet
    fixed = []
    for r in results:
        if r['id'] in FIXES_IDS and r['kind'] == 'rect' and r['view'] == 0:
            r2 = dict(r); r2['grow'] = r['box']; r2['edges'] = {}; fixed.append(r2)
    for n in range(0, len(fixed), 12): contact(fixed[n:n + 12], os.path.join(OUT, 'cut-audit-fixed-%02d.png' % (n // 12 + 1)), cols=3, z=4, ctx=12)
    from collections import Counter
    print(Counter(r['status'] for r in results))
    softs = sorted({r['id'] for r in results if r.get('soft')})
    print('review (outline runs straight on through a side edge, may be a touching neighbour):', len(softs), ', '.join(softs))
    return results


def grow(sheet_path, box, reach=80):
    """The connected solid pixels (8-neighbour, shadow ignored) that the object's box touches: where the whole object
    ends, as a box (x, y, w, h). Neighbouring objects stuck to it come along, so it is only a proposal."""
    S = padded(sheet_path)
    x, y, w, h = box
    X0, Y0 = x - reach + PAD, y - reach + PAD
    W, H = w + 2 * reach, h + 2 * reach
    win = S[Y0:Y0 + H, X0:X0 + W]
    solidm = (win[..., 3] > A) & ~((win[..., 0] == 167) & (win[..., 1] == 151) & (win[..., 2] == 150))
    seed = np.zeros_like(solidm); seed[reach:reach + h, reach:reach + w] = solidm[reach:reach + h, reach:reach + w]
    cur = seed
    for _ in range(400):
        nxt = cur.copy()
        nxt[1:] |= cur[:-1]; nxt[:-1] |= cur[1:]; nxt[:, 1:] |= cur[:, :-1]; nxt[:, :-1] |= cur[:, 1:]
        nxt[1:, 1:] |= cur[:-1, :-1]; nxt[:-1, :-1] |= cur[1:, 1:]; nxt[1:, :-1] |= cur[:-1, 1:]; nxt[:-1, 1:] |= cur[1:, :-1]
        nxt &= solidm
        if (nxt == cur).all(): break
        cur = nxt
    ys, xs = np.nonzero(cur)
    return [int(xs.min()) + x - reach, int(ys.min()) + y - reach, int(xs.max() - xs.min() + 1), int(ys.max() - ys.min() + 1)]

# ---- contact sheets --------------------------------------------------------------------------------------------
def sheet_path(name):
    return OFFICE_SHEET if name == 'Modern_Office_16x16.png' else SHEETS.get(name)

def cell(r, z=4, ctx=20, cw=None):
    sp = sheet_path(r['sheet'])
    x, y, w, h = r['box']
    S = load(sp)
    g = r.get('grow') or r['box']
    X0, Y0 = max(0, min(x, g[0]) - ctx), max(0, min(y, g[1]) - ctx)
    X1, Y1 = min(S.shape[1], max(x + w, g[0] + g[2]) + ctx), min(S.shape[0], max(y + h, g[1] + g[3]) + ctx)
    im = Image.fromarray(S[Y0:Y1, X0:X1]).convert('RGBA')
    bg = Image.new('RGBA', im.size, (205, 205, 215, 255)); bg.alpha_composite(im)
    bg = bg.resize((bg.width * z, bg.height * z), 0)
    d = ImageDraw.Draw(bg)
    g = r.get('grow')
    if g and g != r['box']:
        d.rectangle([(g[0] - X0) * z, (g[1] - Y0) * z, (g[0] - X0 + g[2]) * z - 1, (g[1] - Y0 + g[3]) * z - 1], outline=(0, 170, 0, 255))
    d.rectangle([(x - X0) * z, (y - Y0) * z, (x - X0 + w) * z - 1, (y - Y0 + h) * z - 1], outline=(255, 0, 0, 255))
    return bg

def contact(rs, name, cols=4, z=3, ctx=10):
    cells = [cell(r, z, ctx) for r in rs]
    cw = max(c.width for c in cells) + 8; ch = max(c.height for c in cells) + 20
    rows = (len(cells) + cols - 1) // cols
    im = Image.new('RGB', (cw * cols, ch * rows), (255, 255, 255)); d = ImageDraw.Draw(im)
    for k, (c, r) in enumerate(zip(cells, rs)):
        x = (k % cols) * cw; y = (k // cols) * ch
        im.paste(c.convert('RGB'), (x + 4, y + 16))
        d.text((x + 4, y + 2), '%s v%d %s %s' % (r['id'][:22], r['view'], ''.join(sorted(r['edges'])), r['sheet'][:8]), fill=(0, 0, 0))
    im.save(name)


if __name__ == '__main__':
    main()
