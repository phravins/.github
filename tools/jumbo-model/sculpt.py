"""Signed-distance sculpt of Jumbo.

Everything that defines what Jumbo looks like lives here: proportions, skin
wrinkles and paint. `build.py` turns it into a rigged, textured GLB.

Axes: +Y up, +Z the way Jumbo faces, +X Jumbo's left. 1 unit is about half of
Jumbo's height. Proportions were measured from public/elephant-bouquet.png
(standing) and public/elephant-cake.png (on four legs).
"""
import numpy as np
from scipy.ndimage import map_coordinates

F = np.float32


# ---------------------------------------------------------------- primitives
def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def ellipsoid(p, c, r):
    q = p - np.asarray(c, F)
    r = np.asarray(r, F)
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / (r * r), axis=-1) + 1e-9
    return k0 * (k0 - 1) / k1


def chain(p, pts, rad):
    """Distance to a tapered tube through pts, and the 0..1 position along it."""
    pts = np.asarray(pts, F)
    rad = np.asarray(rad, F)
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    acc = np.concatenate([[0], np.cumsum(seg)])
    # planes that halve each joint, so position-along-the-tube never jumps
    tan = np.gradient(pts, axis=0)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    best = np.full(p.shape[0], 1e9, F)
    pick = np.full(p.shape[0], 1e9, F)
    bt = np.zeros(p.shape[0], F)
    last = len(pts) - 2
    for i in range(last + 1):
        a = (p - pts[i]) @ tan[i]
        b = (pts[i + 1] - p) @ tan[i + 1]
        t = np.where(a <= 0, 0, np.where(b <= 0, 1, a / (np.abs(a) + np.abs(b) + 1e-9)))
        d = np.linalg.norm(p - pts[i] - t[:, None] * (pts[i + 1] - pts[i]), axis=1) - (rad[i] + t * (rad[i + 1] - rad[i]))
        # only the segment whose slab holds the point may claim it
        out = ((a < 0) & (i > 0)) | ((b < 0) & (i < last))
        m = d + out * 1e3 < pick
        pick[m] = (d + out * 1e3)[m]
        best[m] = d[m]
        bt[m] = ((acc[i] + t * seg[i]) / acc[-1])[m]
    return best, bt


def spline(ctrl, n, closed=False):
    """Centripetal-ish Catmull-Rom through control points."""
    c = np.asarray(ctrl, float)
    m = len(c)
    out = []
    spans = m if closed else m - 1
    for i in range(spans):
        if closed:
            p0, p1, p2, p3 = c[(i - 1) % m], c[i], c[(i + 1) % m], c[(i + 2) % m]
        else:
            p0 = c[i - 1] if i > 0 else 2 * c[0] - c[1]
            p1, p2 = c[i], c[i + 1]
            p3 = c[i + 2] if i + 2 < m else 2 * c[-1] - c[-2]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    if not closed:
        out.append(c[-1])
    return np.array(out)


# --------------------------------------------------------------------- noise
def _hash(ix, iy, iz, seed):
    s = np.uint32(seed * 1274126177 & 0xFFFFFFFF)
    h = (ix.astype(np.uint32) * np.uint32(374761393) + iy.astype(np.uint32) * np.uint32(668265263)
         + iz.astype(np.uint32) * np.uint32(2147483647) + s)
    h = (h ^ (h >> np.uint32(13))) * np.uint32(1274126177)
    h = h ^ (h >> np.uint32(16))
    return (h & np.uint32(0xFFFF)).astype(F) / 65535.0


def noise(p, seed=0):
    """Value noise in 0..1."""
    i = np.floor(p).astype(np.int32)
    f = (p - i).astype(F)
    f = f * f * (3 - 2 * f)
    r = 0
    for dx in (0, 1):
        wx = f[:, 0] if dx else 1 - f[:, 0]
        for dy in (0, 1):
            wy = f[:, 1] if dy else 1 - f[:, 1]
            for dz in (0, 1):
                wz = f[:, 2] if dz else 1 - f[:, 2]
                r = r + wx * wy * wz * _hash(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz, seed)
    return r


# ----------------------------------------------------------------------- ear
EAR_OUTLINE = spline([
    (-.12, .22), (.02, .315), (.17, .37), (.33, .345), (.47, .245), (.555, .10), (.57, -.05),
    (.535, -.165), (.455, -.205), (.462, -.30), (.41, -.395), (.315, -.445), (.255, -.44),
    (.17, -.50), (.05, -.485), (-.05, -.40), (-.14, -.24), (-.16, .0)], 10, closed=True)

_G0, _G1, _GN = -.45, .85, 420


def _ear_grid():
    xs = np.linspace(_G0, _G1, _GN)
    U, V = np.meshgrid(xs, xs, indexing='ij')
    P = np.stack([U.ravel(), V.ravel()], 1)
    A = EAR_OUTLINE
    B = np.roll(A, -1, 0)
    best = np.full(len(P), 1e9)
    inside = np.zeros(len(P), bool)
    for a, b in zip(A, B):
        ab = b - a
        ap = P - a
        t = np.clip(ap @ ab / (ab @ ab), 0, 1)
        best = np.minimum(best, np.linalg.norm(ap - t[:, None] * ab, axis=1))
        c = ((a[1] > P[:, 1]) != (b[1] > P[:, 1]))
        with np.errstate(divide='ignore', invalid='ignore'):
            x = (b[0] - a[0]) * (P[:, 1] - a[1]) / (b[1] - a[1]) + a[0]
        inside ^= c & (P[:, 0] < x)
    return np.where(inside, -best, best).reshape(_GN, _GN).astype(F)


EAR_SDF = _ear_grid()


def ear_outline_dist(u, v):
    s = (_GN - 1) / (_G1 - _G0)
    cu, cv = np.clip(u, _G0, _G1), np.clip(v, _G0, _G1)
    d = map_coordinates(EAR_SDF, [(cu - _G0) * s, (cv - _G0) * s], order=1, mode='nearest')
    return d + np.hypot(u - cu, v - cv)


def rot(ax, a):
    c, s = np.cos(a), np.sin(a)
    return np.array({'x': [[1, 0, 0], [0, c, -s], [0, s, c]],
                     'y': [[c, 0, s], [0, 1, 0], [-s, 0, c]],
                     'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[ax], F)


class Jumbo:
    """The sculpt. `four` picks the on-all-fours body, otherwise he stands."""

    def __init__(self, four=False):
        self.four = four
        self.H = np.array([0, 1.36, .40] if four else [0, 1.44, 0], F)  # head centre
        H = self.H
        self.ear_at = np.array([.445, .02, -.06], F)
        # outer edge swept back a little and leaning up, like the drawings
        self.ear_R = rot('y', .30) @ rot('z', .05) @ rot('x', -.06)

        tr = np.array([(0, -.09, .33), (0, -.135, .50), (0, -.225, .645), (0, -.335, .745),
                       (0, -.435, .825), (0, -.50, .925), (0, -.505, 1.03)]) + H
        self.trunk = spline(tr, 5)
        self.trunk_r = np.interp(np.linspace(0, 1, len(self.trunk)),
                                 [0, .15, .35, .55, .75, .92, 1],
                                 [.185, .165, .134, .112, .096, .087, .09])
        self.trunk_tip = tr[-1]
        d = self.trunk[-1] - self.trunk[-2]
        self.trunk_dir = (d / np.linalg.norm(d)).astype(F)
        # wrinkle ring positions along the trunk, tighter towards the tip
        self.rings = np.array([.20, .275, .345, .415, .48, .545, .605, .665, .72, .775, .83, .88], F)

        if four:
            self.legs = {
                'legL': [(.225, .50, .24), (.235, .30, .26), (.235, .13, .27)],
                'legR': [(-.225, .50, .24), (-.235, .30, .26), (-.235, .13, .27)],
                'hindL': [(.215, .50, -.42), (.235, .30, -.44), (.235, .13, -.43)],
                'hindR': [(-.215, .50, -.42), (-.235, .30, -.44), (-.235, .13, -.43)]}
            self.leg_r = [.185, .165, .165]
            self.arms = {}
            tl = [(0, .66, -.70), (0, .62, -.83), (0, .52, -.91), (0, .45, -.99), (0, .46, -1.08)]
        else:
            self.legs = {'legL': [(.21, .40, -.01), (.225, .24, 0), (.23, .12, .015)],
                         'legR': [(-.21, .40, -.01), (-.225, .24, 0), (-.23, .12, .015)]}
            self.leg_r = [.195, .175, .172]
            self.arms = {'armL': [(.27, .87, .04), (.45, .775, .17), (.535, .69, .37), (.54, .665, .44)],
                         'armR': [(-.27, .87, .04), (-.45, .775, .17), (-.535, .69, .37), (-.54, .665, .44)]}
            tl = [(0, .42, -.33), (0, .37, -.47), (0, .36, -.60), (0, .42, -.70), (0, .52, -.74)]
        self.arm_r = [.145, .135, .125, .118]
        self.tail = spline(tl, 5)
        self.tail_r = np.interp(np.linspace(0, 1, len(self.tail)), [0, .3, 1], [.06, .036, .024])

        self.eye = np.array([.238, -.070, .428], F) + H
        self.blush = np.array([.325, -.235, .36], F) + H

    # -- parts ------------------------------------------------------------
    def head(self, p):
        q = p - self.H
        qa = q.copy()
        qa[:, 0] = np.abs(qa[:, 0])
        d = ellipsoid(q, (0, .02, -.02), (.522, .478, .485))
        d = smin(d, ellipsoid(qa, (.185, -.225, .115), (.272, .236, .285)), .17)
        d = smin(d, ellipsoid(q, (0, -.33, .20), (.235, .155, .205)), .12)
        # gentle brow dome so the forehead catches the light
        d = smin(d, ellipsoid(q, (0, .13, .16), (.36, .30, .315)), .16)
        return d

    def ear_local(self, p):
        q = p - self.H
        q = np.stack([np.abs(q[:, 0]), q[:, 1], q[:, 2]], 1) - self.ear_at
        l = q @ self.ear_R
        u, v, w = l[:, 0], l[:, 1], l[:, 2]
        d2 = ear_outline_dist(u, v)
        top = smoothstep(-.15, .28, v + .25 * (u - .3))
        cup = .62 * np.maximum(u - .20, 0) ** 2 + .20 * v * v * smoothstep(0, .35, u) - .02
        ruffle = .020 * np.sin(v * 17 + 1.2) * smoothstep(-.20, -.02, d2) * smoothstep(.10, -.10, v)
        return u, v, w - cup - ruffle, d2, top

    def ear(self, p):
        u, v, w, d2, top = self.ear_local(p)
        q0, q1 = d2 + .036, np.abs(w) - .008
        d = np.minimum(np.maximum(q0, q1), 0) + np.hypot(np.maximum(q0, 0), np.maximum(q1, 0)) - .019
        rr = .025 + .022 * top
        rim = np.hypot(d2 + rr, w - .006 - .012 * top) - rr
        d = smin(d, rim, .035)
        # thicker towards the head so it grows out of the skull
        root = ellipsoid(np.stack([u, v, w], 1), (-.02, -.02, -.02), (.16, .27, .05))
        return smin(d, root, .06)

    def mouth_cut(self, p):
        q = p - self.H
        x = np.abs(q[:, 0])
        up = -.335 + 1.75 * x * x
        lo = -.452 + 4.35 * x * x
        s = np.sqrt(1 + (7.0 * x) ** 2)
        d = np.maximum(q[:, 1] - up, (lo - q[:, 1]) / s)
        return smax(d, .16 - q[:, 2], .04)

    def body(self, p):
        if self.four:
            d = ellipsoid(p, (0, .60, -.18), (.415, .345, .56))
            d = smin(d, ellipsoid(p, (0, .72, .16), (.335, .36, .31)), .2)
        else:
            d = ellipsoid(p, (0, .545, .005), (.445, .350, .395))
            d = smin(d, ellipsoid(p, (0, .80, -.01), (.325, .30, .285)), .22)
        return d

    def leg(self, p, k):
        pts = self.legs[k]
        d, t = chain(p, spline(pts, 3), np.interp(np.linspace(0, 1, 7), [0, .5, 1], self.leg_r))
        x, _, z = pts[-1]
        foot = ellipsoid(p, (x, .085, z + .035), (.192, .125, .205))
        d = smin(d, foot, .07)
        return smax(d, -p[:, 1], .035), t

    def arm(self, p, k):
        pts = self.arms[k]
        d, t = chain(p, spline(pts, 3), np.interp(np.linspace(0, 1, 10), [0, .33, .66, 1], self.arm_r))
        return d, t

    def trunk_part(self, p):
        d, t = chain(p, self.trunk, self.trunk_r)
        # flat snout with a nostril hollow
        s = (p - self.trunk_tip) @ self.trunk_dir
        d = smax(d, s - .012, .03)
        hole = ellipsoid(p, self.trunk_tip + self.trunk_dir * .03, (.046, .046, .062))
        return smax(d, -hole, .022), t

    # -- whole ------------------------------------------------------------
    def parts(self, p):
        """name -> (distance, position along part or None)."""
        out = {'torso': (self.body(p), None), 'head': (self.head(p), None),
               'trunk': self.trunk_part(p), 'tail': chain(p, self.tail, self.tail_r)}
        e = self.ear(p)
        far = np.full(len(p), 9, F)
        out['earL'] = (np.where(p[:, 0] > 0, e, far), None)
        out['earR'] = (np.where(p[:, 0] < 0, e, far), None)
        for k in self.legs:
            out[k] = self.leg(p, k)
        for k in self.arms:
            out[k] = self.arm(p, k)
        return out

    def sdf(self, p, parts=None):
        a = {k: v[0] for k, v in (parts or self.parts(p)).items()}
        # open the smile before the trunk goes on, so it hangs in front of it
        head = smax(a['head'], -self.mouth_cut(p), .024)
        head = smin(head, np.minimum(a['earL'], a['earR']), .05)
        head = smin(head, a['trunk'], .075)
        # shallow sockets for the eyeballs
        pe = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)
        head = smax(head, -ellipsoid(pe, self.eye + np.array([.004, 0, .02], F), (.110, .134, .07)), .02)
        b = a['torso']
        for k in self.legs:
            b = smin(b, a[k], .06)
        for k in self.arms:
            b = smin(b, a[k], .075)
        b = smin(b, a['tail'], .05)
        return smin(b, head, .05)

    def grad(self, p, e=.004):
        o = np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], F)
        g = sum(k * self.sdf(p + k * e)[:, None] for k in o)
        return g / (np.linalg.norm(g, axis=1, keepdims=True) + 1e-9)

    # -- skin relief ------------------------------------------------------
    def relief(self, p, n):
        """(height, groove 0..1): wrinkles carved into the skin."""
        q = p - self.H
        t_d, t = self.trunk_part(p)
        on_trunk = smoothstep(.05, .0, t_d) * smoothstep(.10, .20, t)
        groove = np.zeros(len(p), F)
        # trunk rings: crisp on top, fading underneath
        wob = (noise(p * 9, 3) - .5) * .022
        for i, r in enumerate(self.rings):
            w = .0100 - .002 * r
            g = np.exp(-((t + wob - r) / w) ** 2)
            side = smoothstep(-.75, .15, n[:, 1] + .35 * n[:, 2] * (t < .75) + .5 * (t > .72))
            groove = np.maximum(groove, g * side * on_trunk * (.75 + .25 * (i % 2)))
        # knee and elbow creases
        for k, pts in {**self.legs, **self.arms}.items():
            d, tt = (self.leg if k in self.legs else self.arm)(p, k)
            on = smoothstep(.03, 0, d)
            cs = (.50, .62, .70) if k in self.legs else (.36, .45, .54)
            c = np.asarray(pts[-1], F)
            front = smoothstep(.1, .75, n[:, 2]) if k in self.legs else smoothstep(-.3, .5, n[:, 1])
            curve = .9 * (p[:, 0] - c[0]) ** 2 * (1 if k in self.legs else 0)
            for j, cc in enumerate(cs):
                g = np.exp(-((tt + curve * 2.2 + wob - cc) / .016) ** 2)
                groove = np.maximum(groove, g * on * front * (.62 if j == 1 else .42))
        # two soft folds under the chin
        torso = smoothstep(.04, 0, self.body(p))
        for y0, a0 in ((self.H[1] - .545, .5), (self.H[1] - .605, .3)):
            yy = p[:, 1] - y0 - .10 * p[:, 0] ** 2 + .35 * wob
            groove = np.maximum(groove, np.exp(-(yy / .010) ** 2) * torso * a0 * smoothstep(.0, .5, n[:, 2]))

        # fine elephant-skin crackle, faint on the face and ears so he stays soft
        ear = np.minimum(self.ear(p), 9)
        on_ear = smoothstep(.03, 0, ear) * smoothstep(.50, .56, np.abs(q[:, 0]))
        face = smoothstep(.06, 0, self.head(p))
        amt = 1 - .62 * face * (1 - on_trunk) - .55 * on_ear
        warp = p + .02 * (noise(p * 13, 21)[:, None] - .5)
        r1 = 1 - np.abs(2 * noise(warp * np.array([46, 60, 46], F), 11) - 1)
        r2 = 1 - np.abs(2 * noise(warp * np.array([96, 88, 96], F), 12) - 1)
        crack = smoothstep(.80, 1, r1) * .65 + smoothstep(.78, 1, r2) * .35
        crack *= np.clip(amt, .1, 1)

        h = -.0072 * groove - .00062 * crack + .0010 * (noise(p * 120, 31) - .5) * amt
        if on_ear.any():
            u, v, w, d2, top = self.ear_local(p)
            ang = np.arctan2(v + .02, u + .12)
            ridge = np.sin(ang * 11 + 2 * noise(p * 5, 40))
            h = h + on_ear * .0035 * ridge * smoothstep(.10, .35, u) * smoothstep(0, -.12, d2)
        return h, np.clip(groove + .20 * crack, 0, 1)

    # -- paint ------------------------------------------------------------
    def paint(self, p, n, groove, ao):
        """Linear-ish albedo in sRGB 0..1."""
        q = p - self.H
        ax = np.abs(q[:, 0])
        grey = np.array([.690, .712, .765], F)
        light = np.array([.800, .815, .850], F)
        dark = np.array([.520, .545, .620], F)
        mix = lambda a, b, t: a + (b - a) * t[:, None]

        up = smoothstep(-.6, .9, n[:, 1])
        c = mix(np.broadcast_to(grey, p.shape), np.broadcast_to(light, p.shape), .62 * up)
        c = c * (1 + .075 * (noise(p * 7, 50)[:, None] - .5) + .05 * (noise(p * 26, 51)[:, None] - .5))
        c = mix(c, np.broadcast_to(dark, p.shape), .30 * smoothstep(.16, 0, p[:, 1]))
        c = mix(c, np.broadcast_to(dark * .86, p.shape), .62 * groove)

        # pink inside of the ear, deeper by the rim like the artwork
        u, v, w, d2, top = self.ear_local(p)
        inset = .050 + .062 * top
        front = smoothstep(-.012, .010, w)
        on = smoothstep(.05, .02, self.ear(p)) * front
        pink = on * smoothstep(-inset + .010, -inset - .012, d2) * smoothstep(.035, .075, ax - .43 + .25 * np.abs(v))
        deep, soft = np.array([.925, .545, .560], F), np.array([.985, .745, .745], F)
        depth = smoothstep(-.30, -.05, d2 + .06 * top)
        ang = np.arctan2(v + .02, u + .12)
        streak = .5 + .5 * np.sin(ang * 11 + 2 * noise(p * 5, 40))
        ec = mix(np.broadcast_to(soft, p.shape), np.broadcast_to(deep, p.shape), np.clip(.22 + .66 * depth + .22 * streak * (.4 + .6 * top), 0, 1))
        c = mix(c, ec, pink)

        # blushing cheeks
        b = (np.stack([ax, q[:, 1], q[:, 2]], 1) + self.H * np.array([0, 1, 1], F) - self.blush) / np.array([.125, .082, .16], F)
        bl = np.exp(-1.35 * (b * b).sum(1) ** 1.25)
        c = mix(c, np.broadcast_to(np.array([1.0, .50, .52], F), p.shape), .80 * bl)

        # mouth and nostril
        m = self.mouth_cut(p)
        inside = (smoothstep(.006, -.004, m) * smoothstep(-.004, -.016, self.head(p))
                  * smoothstep(.0, .012, self.trunk_part(p)[0]) * smoothstep(.10, .16, q[:, 2]))
        c = mix(c, np.broadcast_to(np.array([.50, .085, .11], F), p.shape), inside)
        s = np.linalg.norm(p - (self.trunk_tip + self.trunk_dir * .0), axis=1)
        c = mix(c, np.broadcast_to(np.array([.33, .20, .22], F), p.shape), smoothstep(.052, .034, s))

        a = np.clip(ao, 0, 1)[:, None]
        # shadowed creases go cool blue-grey rather than black
        c = c * (a + (1 - a) * np.array([.60, .61, .69], F))
        return np.clip(c, 0, 1)
