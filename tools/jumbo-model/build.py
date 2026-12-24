"""Sculpt -> rigged, textured GLB.

    python build.py            # both bodies, full quality
    python build.py --draft    # quick look

Needs: numpy scipy scikit-image fast-simplification xatlas pillow
Then run optimise.sh to compress the results into public/models.
"""
import argparse
import io
import json
import os
import struct
import time
from multiprocessing import Pool

import fast_simplification
import numpy as np
import xatlas
from PIL import Image
from scipy.ndimage import distance_transform_edt, map_coordinates
from skimage.measure import marching_cubes

from sculpt import F, Jumbo, noise, smoothstep, spline

HERE = os.path.dirname(os.path.abspath(__file__))
J = None


def pmap(fn, p, *rest, size=60000):
    """Run fn over point chunks on every core."""
    n = max(1, len(p) // size)
    jobs = [(fn, a) for a in zip(np.array_split(p, n), *[np.array_split(r, n) for r in rest])]
    with Pool(min(4, os.cpu_count())) as pool:
        out = pool.map(_call, jobs, chunksize=1)
    if isinstance(out[0], tuple):
        return tuple(np.concatenate(o) for o in zip(*out))
    return np.concatenate(out)


def _call(a):
    return a[0](*a[1])


def f_sdf(p): return J.sdf(p)
def f_grad(p): return J.grad(p)


# ------------------------------------------------------------------ geometry
def voxelise(h):
    lo = np.array([-1.18, -.03, -1.2], F)
    hi = np.array([1.18, 2.02, 1.5], F)
    n = np.ceil((hi - lo) / h).astype(int) + 1
    ax = [lo[i] + h * np.arange(n[i], dtype=F) for i in range(3)]
    # sample coarsely, then refine only the blocks the surface passes through
    B = 12
    m = -(-n // B)
    cen = np.stack(np.meshgrid(*[lo[i] + h * (B * np.arange(m[i]) + B / 2) for i in range(3)], indexing='ij'), -1).reshape(-1, 3).astype(F)
    dc = pmap(f_sdf, cen)
    vol = np.repeat(np.repeat(np.repeat(dc.reshape(m), B, 0), B, 1), B, 2)[:n[0], :n[1], :n[2]].astype(F)
    near = (np.abs(dc) < h * B * 1.35).reshape(m)
    mask = np.repeat(np.repeat(np.repeat(near, B, 0), B, 1), B, 2)[:n[0], :n[1], :n[2]]
    ijk = np.argwhere(mask)
    pts = np.stack([ax[i][ijk[:, i]] for i in range(3)], 1)
    vol[mask] = pmap(f_sdf, pts)
    return vol, lo


def mesh(h, tris):
    vol, lo = voxelise(h)
    v, f, _, _ = marching_cubes(vol, 0, spacing=(h, h, h))
    v = (v + lo).astype(F)
    f = f[:, ::-1]
    # keep only the biggest shell
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    e = np.concatenate([f[:, :2], f[:, 1:]])
    _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(v),) * 2), directed=False)
    big = np.bincount(lab).argmax()
    f = f[lab[f[:, 0]] == big]
    v, f = fast_simplification.simplify(v, f.astype(np.int32), target_count=tris, agg=2)
    used = np.unique(f)
    remap = np.zeros(len(v), int)
    remap[used] = np.arange(len(used))
    v, f = v[used].astype(F), remap[f]
    for _ in range(3):
        v = v - pmap(f_grad, v) * pmap(f_sdf, v)[:, None] * .8
    n = pmap(f_grad, v)
    # consistent outward winding
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    if ((fn * n[f[:, 0]]).sum(1)).mean() < 0:
        f = f[:, [0, 2, 1]]
    return v.astype(F), f, n.astype(F), vol, lo


# ----------------------------------------------------------------------- rig
def skeleton(j):
    H = j.H
    tk = [.08, .24, .40, .56, .72, .86]
    acc = np.linspace(0, 1, len(j.trunk))
    tp = [np.array([np.interp(t, acc, j.trunk[:, i]) for i in range(3)]) for t in tk]
    lt = [.05, .40, .72]
    lp = [np.array([np.interp(t, np.linspace(0, 1, len(j.tail)), j.tail[:, i]) for i in range(3)]) for t in lt]
    B = [('root', None, (0, 0, 0))]
    if j.four:
        B += [('hips', 'root', (0, .56, -.40)), ('spine', 'hips', (0, .62, -.05)), ('head', 'spine', (0, .98, .22))]
    else:
        B += [('hips', 'root', (0, .42, 0)), ('spine', 'hips', (0, .66, 0)), ('head', 'spine', (0, 1.03, -.03))]
    B += [('jaw', 'head', H + [0, -.30, .10])]
    par = 'head'
    for i, q in enumerate(tp):
        B.append((f'trunk{i}', par, q))
        par = f'trunk{i}'
    for s, m in (('L', 1), ('R', -1)):
        a = H + j.ear_at * [m, 1, 1]
        out = j.ear_R @ np.array([.28, 0, 0])
        B += [(f'ear{s}0', 'head', a), (f'ear{s}1', f'ear{s}0', a + out * [m, 1, 1])]
    for i, q in enumerate(lp):
        B.append((f'tail{i}', 'hips' if i == 0 else f'tail{i-1}', q))
    for k, pts in j.legs.items():
        top = np.array(pts[0]) - [0, .05, 0]
        par = 'hips' if (not j.four or k.startswith('hind')) else 'spine'
        B += [(f'{k}0', par, top), (f'{k}1', f'{k}0', np.array(pts[1]) - [0, .02, 0])]
    for k, pts in j.arms.items():
        B += [(f'{k}0', 'spine', pts[0]), (f'{k}1', f'{k}0', pts[1]), (f'{k}2', f'{k}1', pts[2])]
    names = [b[0] for b in B]
    return [(n, None if p is None else names.index(p), np.asarray(q, float)) for n, p, q in B], names


def f_weights(p):
    j = J
    bones, names = skeleton(j)
    parts = j.parts(p)
    keys = list(parts)
    D = np.stack([parts[k][0] for k in keys], 1)
    D = D - D.min(1, keepdims=True)
    W = np.exp(-(D / .042) ** 1.5)
    W /= W.sum(1, keepdims=True)
    out = np.zeros((len(p), len(names)), F)
    ix = {n: i for i, n in enumerate(names)}

    def along(w, t, cuts, width, chain_names, parent):
        c = [smoothstep(a - width, a + width, t) for a in cuts] + [np.zeros(len(t))]
        out[:, ix[parent]] += w * (1 - c[0])
        for i, nm in enumerate(chain_names):
            out[:, ix[nm]] += w * (c[i] - c[i + 1])

    for i, k in enumerate(keys):
        w, t = W[:, i], parts[k][1]
        if k == 'torso':
            if j.four:
                s = smoothstep(-.42, .10, p[:, 2])
            else:
                s = smoothstep(.40, .80, p[:, 1])
            out[:, ix['spine']] += w * s
            out[:, ix['hips']] += w * (1 - s)
        elif k == 'head':
            q = p - j.H
            jw = smoothstep(-.315, -.405, q[:, 1] - 1.2 * q[:, 0] ** 2) * smoothstep(.05, .22, q[:, 2])
            out[:, ix['jaw']] += w * jw
            out[:, ix['head']] += w * (1 - jw)
        elif k == 'trunk':
            along(w, t, [.08, .24, .40, .56, .72, .86], .085, [f'trunk{n}' for n in range(6)], 'head')
        elif k == 'tail':
            along(w, t, [.05, .40, .72], .16, [f'tail{n}' for n in range(3)], 'hips')
        elif k.startswith('ear'):
            u = j.ear_local(p)[0]
            c0, c1 = smoothstep(-.02, .10, u), smoothstep(.12, .42, u)
            out[:, ix['head']] += w * (1 - c0)
            out[:, ix[k + '0']] += w * (c0 - c0 * c1)
            out[:, ix[k + '1']] += w * c0 * c1
        elif k in j.legs:
            c = smoothstep(.36, .72, t)
            out[:, ix[k + '0']] += w * (1 - c)
            out[:, ix[k + '1']] += w * c
        else:
            c1, c2 = smoothstep(.24, .58, t), smoothstep(.66, .90, t)
            out[:, ix[k + '0']] += w * (1 - c1)
            out[:, ix[k + '1']] += w * (c1 - c2)
            out[:, ix[k + '2']] += w * c2
    return out


def top4(w):
    idx = np.argsort(-w, 1)[:, :4]
    ww = np.take_along_axis(w, idx, 1)
    ww[ww < .01] = 0
    ww /= ww.sum(1, keepdims=True)
    idx[ww == 0] = 0
    return idx.astype(np.uint8), ww.astype(F)


# ---------------------------------------------------------------------- bake
def f_bake(p, n, t, b, ao):
    e = .0016
    h0, g = J.relief(p, n)
    hu, _ = J.relief(p + t * e, n)
    hv, _ = J.relief(p + b * e, n)
    nx, ny = -(hu - h0) / e, -(hv - h0) / e
    nm = np.stack([nx, ny, np.ones(len(p), F)], 1)
    nm /= np.linalg.norm(nm, axis=1, keepdims=True)
    return J.paint(p, n, g, ao).astype(F), nm.astype(F)


def bake(v, f, n, uv, size, vol, lo, h):
    px = uv * size
    pid = np.full((size, size), -1, np.int32)
    bar = np.zeros((size, size, 3), F)
    for ti, tri in enumerate(f):
        a, b, c = px[tri]
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c) - .5).astype(int)
        x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c) + .5).astype(int)
        x0, y0 = max(x0, 0), max(y0, 0)
        x1, y1 = min(x1, size - 1), min(y1, size - 1)
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9:
            continue
        w0 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den
        w1 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den
        w2 = 1 - w0 - w1
        m = (w0 >= -1e-3) & (w1 >= -1e-3) & (w2 >= -1e-3)
        if m.any():
            yy, xx = np.nonzero(m)
            pid[yy + y0, xx + x0] = ti
            bar[yy + y0, xx + x0] = np.stack([w0[m], w1[m], w2[m]], 1)
    on = pid >= 0
    tr, w = f[pid[on]], bar[on][:, :, None]
    P = (v[tr] * w).sum(1).astype(F)
    N = (n[tr] * w).sum(1)
    N = (N / np.linalg.norm(N, axis=1, keepdims=True)).astype(F)
    # surface directions in which u and v grow
    e1, e2 = v[tr[:, 1]] - v[tr[:, 0]], v[tr[:, 2]] - v[tr[:, 0]]
    d1, d2 = uv[tr[:, 1]] - uv[tr[:, 0]], uv[tr[:, 2]] - uv[tr[:, 0]]
    det = (d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1])
    det = np.where(np.abs(det) < 1e-12, 1e-12, det)[:, None]
    T = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det
    B = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / det
    T -= N * (T * N).sum(1, keepdims=True)
    B -= N * (B * N).sum(1, keepdims=True)
    T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9
    B /= np.linalg.norm(B, axis=1, keepdims=True) + 1e-9
    # ambient occlusion, stepping out along the normal through the voxel field
    occ = np.zeros(len(P), F)
    for s, k in ((.018, 1.0), (.045, .8), (.09, .55), (.16, .32)):
        d = map_coordinates(vol, ((P + N * s - lo) / h).T, order=1, mode='nearest')
        occ += k * np.clip(s - d, 0, s) / s
    ao = np.clip(1 - .52 * occ, .25, 1)
    col, nm = pmap(f_bake, P, N, T.astype(F), B.astype(F), ao.astype(F))
    nm[:, 1] *= -1  # glTF stores green pointing up the image

    def fill(vals, base):
        im = np.zeros((size, size, 3), F)
        im[on] = vals
        i = distance_transform_edt(~on, return_distances=False, return_indices=True)
        return im[i[0], i[1]]
    c = (fill(col, .7) * 255 + .5).astype(np.uint8)
    nn = (fill(nm * .5 + .5, .5) * 255 + .5).astype(np.uint8)
    return Image.fromarray(c), Image.fromarray(nn)


# ------------------------------------------------------- nails, hair, tongue
class Bits:
    def __init__(self):
        self.v, self.n, self.c, self.f, self.j, self.o = [], [], [], [], [], 0

    def add(self, v, n, c, f, bone):
        self.v.append(v); self.n.append(n); self.f.append(np.asarray(f) + self.o)
        self.c.append(np.broadcast_to(np.asarray(c, F), (len(v), 3)))
        self.j.append(np.full(len(v), bone))
        self.o += len(v)

    def blob(self, c, r, col, bone, R=np.eye(3), nu=12, nv=8, tint=None):
        t, a = np.meshgrid(np.linspace(0, np.pi, nv), np.linspace(0, 2 * np.pi, nu + 1), indexing='ij')
        s = np.stack([np.sin(t) * np.cos(a), np.cos(t), np.sin(t) * np.sin(a)], -1).reshape(-1, 3)
        v = (s * r) @ np.asarray(R).T + c
        n = (s / r) @ np.asarray(R).T
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        f = []
        for i in range(nv - 1):
            for k in range(nu):
                q = i * (nu + 1) + k
                f += [(q, q + 1, q + nu + 1), (q + 1, q + nu + 2, q + nu + 1)]
        col = np.asarray(col, F) if tint is None else tint(s, np.asarray(col, F))
        self.add(v.astype(F), n.astype(F), col, f, bone)

    def strand(self, pts, rad, col, bone, flat=1.0, ns=6, face=(0, 0, 1), tip=None):
        pts = np.asarray(pts, float)
        d = np.gradient(pts, axis=0)
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        s = np.cross(d, face)
        s /= np.linalg.norm(s, axis=1, keepdims=True) + 1e-9
        u = np.cross(s, d)
        a = np.linspace(0, 2 * np.pi, ns, endpoint=False)
        V, N = [], []
        for i in range(len(pts)):
            r = max(rad[i], .0006)
            V.append(pts[i] + np.outer(np.cos(a) * r, s[i]) + np.outer(np.sin(a) * r * flat, u[i]))
            nn = np.outer(np.cos(a) * flat, s[i]) + np.outer(np.sin(a), u[i])
            N.append(nn / np.linalg.norm(nn, axis=1, keepdims=True))
        f = []
        for i in range(len(pts) - 1):
            for k in range(ns):
                p0, p1 = i * ns + k, i * ns + (k + 1) % ns
                f += [(p0, p0 + ns, p1), (p1, p0 + ns, p1 + ns)]
        c = np.asarray(col, F)
        if tip is not None:
            t = np.repeat(np.linspace(0, 1, len(pts)), ns)[:, None]
            c = c + (np.asarray(tip, F) - c) * t
        self.add(np.concatenate(V).astype(F), np.concatenate(N).astype(F), c, f, bone)


def details(j, names):
    b = Bits()
    ix = {n: i for i, n in enumerate(names)}
    nail = np.array([.965, .905, .835])

    def on_surface(o, d):
        """March from inside along d until we leave the skin."""
        o, d = np.asarray(o, F), np.asarray(d, F) / np.linalg.norm(d)
        t = 0
        for _ in range(60):
            s = j.sdf((o + d * t)[None])[0]
            if s > -.0008:
                break
            t += max(-s * .8, .002)
        p = o + d * t
        return p, j.grad(p[None], .008)[0]

    def frame(n, up=(0, 1, 0)):
        x = np.cross(up, n); x /= np.linalg.norm(x)
        return np.stack([x, np.cross(n, x), n], 1)

    # toenails
    for k, pts in j.legs.items():
        x, _, z = pts[-1]
        for a in (-.62, 0, .62):
            p, n = on_surface((x, .070, z), (np.sin(a), -.02, np.cos(a)))
            b.blob(p - n * .008, (.053, .052, .022), nail, ix[k + '1'], frame(n), 14, 10)
    # fingernails
    for k, pts in j.arms.items():
        c, e = np.array(pts[-1]), np.array(pts[-1]) - np.array(pts[-2])
        e /= np.linalg.norm(e)
        side = np.cross(e, (0, 1, 0)); side /= np.linalg.norm(side)
        up = np.cross(side, e)
        for a in (-.62, 0, .62):
            p, n = on_surface(c, e * np.cos(a) + side * np.sin(a) + up * .12)
            b.blob(p - n * .006, (.036, .036, .018), nail, ix[k + '2'], frame(n), 12, 8)

    # hair: a fluffy cowlick that flops forward, then baby wisps
    H = j.H
    rng = np.random.default_rng(7)
    root, tipc = np.array([.79, .81, .86]), np.array([.97, .975, .99])
    tuft = [(-.02, .17, .03, .17, .19, .050), (.045, .15, .13, .16, .16, .043), (-.085, .14, -.13, .15, .16, .043),
            (.01, .21, -.05, .11, .21, .040), (-.055, .22, -.13, .085, .18, .036), (.075, .11, .20, .145, .08, .034),
            (-.12, .09, -.21, .115, .09, .032), (.02, .05, .09, .215, .03, .042), (-.05, .04, -.09, .20, .02, .038)]
    for x, z, dx, up, fw, r in tuft:
        p, n = on_surface(H + [0, .1, 0], (x, .5, z))
        up *= .74
        c = [p - n * .02, p + n * up * .55 + [dx * .25, 0, fw * .15], p + n * up * .85 + [dx * .7, 0, fw * .75],
             p + n * up * .62 + [dx * 1.15, 0, fw * 1.45]]
        s = spline(c, 5)
        t = np.linspace(0, 1, len(s))
        b.strand(s, r * np.sqrt(np.clip(1 - t, 0, 1)) * (.55 + .8 * t * (1 - t) * 2), root, ix['head'], .42, 7, (0, .5, 1), tipc)
    for _ in range(34):
        a, rr = rng.uniform(0, 2 * np.pi), np.sqrt(rng.uniform(.02, 1)) * .30
        p, n = on_surface(H + [0, .1, -.02], (np.cos(a) * rr, .42, np.sin(a) * rr))
        l = rng.uniform(.045, .10)
        w = rng.normal(0, .35, 3) + [0, .1, .25]
        s = spline([p - n * .005, p + n * l * .6 + w * l * .2, p + n * l * .9 + w * l * .7], 4)
        b.strand(s, np.linspace(.0034, .0004, len(s)), root * 1.02, ix['head'], 1, 4, (0, .3, 1), tipc)

    # tail tuft
    e = j.tail[-1]
    d = j.tail[-1] - j.tail[-3]
    d /= np.linalg.norm(d)
    for i in range(9):
        a = i / 9 * 2 * np.pi
        o = np.array([np.cos(a), 0, np.sin(a)]) * (.05 if i else 0)
        l = .15 + .03 * (i % 3)
        s = spline([e - d * .03, e + d * l * .45 + o * .9, e + d * l + o * .35], 5)
        t = np.linspace(0, 1, len(s))
        b.strand(s, .024 * np.sin(np.pi * (.12 + .88 * t)) ** .8, root * .9, ix['tail2'], .7, 6, (1, .1, 0), root * 1.1)

    # eyebrows
    for m in (1, -1):
        s = []
        for t in np.linspace(-1, 1, 11):
            p, n = on_surface(H, np.array([m * (.245 + .075 * t), .155 + .030 * (1 - t * t) - .012 * t, .40]))
            s.append(p + n * .003)
        t = np.linspace(-1, 1, 11)
        b.strand(s, .0082 * np.sqrt(np.clip(1 - t * t, 0, 1)) + .001, (.33, .36, .44), ix['head'], .55, 6, (0, 1, 0))

    # tongue
    def tint(s, c):
        g = np.exp(-(s[:, 0] / .14) ** 2)[:, None] * .16
        return c * (1 - g)
    b.blob(H + [0, -.428, .185], (.112, .034, .118), (.90, .33, .40), ix['jaw'], np.eye(3), 18, 12, tint)
    return b


# ----------------------------------------------------------------------- glb
def write_glb(path, name, body, bits, bones, images, sockets):
    bufs, views, accs = [], [], []

    def view(data, target=None):
        off = sum(len(x) for x in bufs)
        data += b'\0' * (-len(data) % 4)
        bufs.append(data)
        v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(data)}
        if target:
            v['target'] = target
        views.append(v)
        return len(views) - 1

    CT = {np.dtype('f4'): 5126, np.dtype('u1'): 5121, np.dtype('u2'): 5123, np.dtype('u4'): 5125}

    def acc(a, typ, target=34962, mm=False):
        a = np.ascontiguousarray(a)
        d = {'bufferView': view(a.tobytes(), target), 'componentType': CT[a.dtype], 'count': len(a) if typ != 'SCALAR' else a.size, 'type': typ}
        if mm:
            d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
        accs.append(d)
        return len(accs) - 1

    def idx(f):
        f = np.asarray(f).ravel()
        return acc(f.astype('u2' if f.max() < 65535 else 'u4'), 'SCALAR', 34963)

    prims = [{'attributes': {'POSITION': acc(body['v'], 'VEC3', mm=True), 'NORMAL': acc(body['n'], 'VEC3'),
                             'TEXCOORD_0': acc(body['uv'].astype(F), 'VEC2'), 'JOINTS_0': acc(body['j'], 'VEC4'),
                             'WEIGHTS_0': acc(body['w'], 'VEC4')}, 'indices': idx(body['f']), 'material': 0}]
    bv, bn = np.concatenate(bits.v), np.concatenate(bits.n)
    bj = np.zeros((len(bv), 4), np.uint8)
    bj[:, 0] = np.concatenate(bits.j)
    bw = np.zeros((len(bv), 4), F)
    bw[:, 0] = 1
    lin = np.concatenate(bits.c).clip(0, 1) ** 2.2
    prims2 = [{'attributes': {'POSITION': acc(bv, 'VEC3', mm=True), 'NORMAL': acc(bn, 'VEC3'),
                              'COLOR_0': acc(lin.astype(F), 'VEC3'), 'JOINTS_0': acc(bj, 'VEC4'),
                              'WEIGHTS_0': acc(bw, 'VEC4')}, 'indices': idx(np.concatenate(bits.f)), 'material': 1}]
    pos = np.array([b[2] for b in bones])
    ibm = np.tile(np.eye(4, dtype=F), (len(bones), 1, 1))
    ibm[:, 3, :3] = -pos
    ibm_acc = acc(ibm.reshape(-1, 16), 'MAT4', None)

    nodes = []
    for n, p, q in bones:
        rel = q - (pos[p] if p is not None else 0)
        nodes.append({'name': n, 'translation': [round(float(x), 5) for x in rel], 'children': []})
    for i, (n, p, q) in enumerate(bones):
        if p is not None:
            nodes[p]['children'].append(i)
    names = [b[0] for b in bones]
    for sn, par, q in sockets:
        k = names.index(par)
        nodes[k]['children'].append(len(nodes))
        nodes.append({'name': sn, 'translation': [round(float(x), 5) for x in np.asarray(q) - pos[k]]})
    for x in nodes:
        if not x.get('children'):
            x.pop('children', None)
    mi = len(nodes)
    nodes += [{'name': 'skin', 'mesh': 0, 'skin': 0}, {'name': 'details', 'mesh': 1, 'skin': 0}]
    top = len(nodes)
    nodes.append({'name': name, 'children': [0, mi, mi + 1]})
    imgs = [{'name': n, 'bufferView': view(d), 'mimeType': 'image/png'} for n, d in zip(('color', 'normal'), images)]
    g = {'asset': {'version': '2.0', 'generator': 'jumbo-model'}, 'scene': 0, 'scenes': [{'nodes': [top]}], 'nodes': nodes,
         'meshes': [{'name': 'skin', 'primitives': prims}, {'name': 'details', 'primitives': prims2}],
         'skins': [{'joints': list(range(len(bones))), 'inverseBindMatrices': ibm_acc, 'skeleton': 0}],
         'materials': [{'name': 'skin', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': .72}, 'normalTexture': {'index': 1}},
                       {'name': 'details', 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': .45}}],
         'textures': [{'name': 'color', 'source': 0, 'sampler': 0}, {'name': 'normal', 'source': 1, 'sampler': 0}], 'images': imgs,
         'samplers': [{'magFilter': 9729, 'minFilter': 9987}],
         'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': sum(len(x) for x in bufs)}]}
    js = json.dumps(g, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    bb = b''.join(bufs)
    with open(path, 'wb') as o:
        o.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bb)))
        o.write(struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bb), 0x004E4942) + bb)


def build(four, out, draft):
    global J
    t0 = time.time()
    J = Jumbo(four)
    h, tris, size = (.016, 14000, 1024) if draft else (.0105, 21000, 2048)
    v, f, n, vol, lo = mesh(h, tris)
    print(f'  mesh {len(v)} verts {len(f)} tris  {time.time()-t0:.0f}s', flush=True)
    at = xatlas.Atlas()
    at.add_mesh(v, f.astype(np.uint32), n)
    co, po = xatlas.ChartOptions(), xatlas.PackOptions()
    co.max_iterations = 2
    co.normal_seam_weight = 1.0
    po.resolution, po.padding, po.bilinear = size, 6, True
    at.generate(co, po)
    vm, fi, uv = at[0]
    print(f'  uv {at.chart_count} charts, {at.utilization if np.isscalar(at.utilization) else at.utilization[0]:.0%} used  {time.time()-t0:.0f}s', flush=True)
    v, n, f = v[vm], n[vm], fi.astype(int)
    col, nm = bake(v, f, n, uv, size, vol, lo, h)
    print(f'  baked  {time.time()-t0:.0f}s', flush=True)
    bones, names = skeleton(J)
    ji, jw = top4(pmap(f_weights, v))
    bits = details(J, names)
    H = J.H
    sockets = [('eyeL', 'head', J.eye), ('eyeR', 'head', J.eye * [-1, 1, 1]), ('hat', 'head', H + [0, .455, -.02]),
               ('trunkTip', 'trunk5', J.trunk_tip), ('mouth', 'head', H + [0, -.40, .44])]
    for k, p in J.arms.items():
        sockets.append((k.replace('arm', 'hand'), k + '2', np.array(p[-1])))
    if four:
        for s in 'LR':
            sockets.append((f'hoof{s}', f'leg{s}1', np.array(J.legs['leg' + s][-1]) * [1, 0, 1]))
    pngs = []
    for im in (col, nm):
        o = io.BytesIO()
        im.save(o, 'PNG', compress_level=1)
        pngs.append(o.getvalue())
    write_glb(out, os.path.basename(out)[:-4], {'v': v, 'f': f, 'n': n, 'uv': uv, 'j': ji, 'w': jw}, bits, bones, pngs, sockets)
    print(f'  {out} {os.path.getsize(out)/1e6:.1f} MB, details {bits.o} verts  {time.time()-t0:.0f}s', flush=True)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--draft', action='store_true')
    ap.add_argument('--only', choices=['stand', 'four'])
    ap.add_argument('--out', default=os.path.join(HERE, 'out'))
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    for nm, four in (('stand', False), ('four', True)):
        if a.only in (None, nm):
            print('jumbo-' + nm, flush=True)
            build(four, os.path.join(a.out, f'jumbo-{nm}.glb'), a.draft)
