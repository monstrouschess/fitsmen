"""Generates the FITSMEN exercise demonstration videos. Original artwork: a stick-figure skeleton animated by simple
forward/inverse kinematics, so there is no third-party footage and nothing to license.
Usage: python3 tools/make_demo_videos.py [--sheet]   (needs: pip install pillow numpy imageio imageio-ffmpeg)
Output: assets/videos/<id>.mp4 (480x480, 24 fps, H.264, no audio track) and assets/posters/<id>.png"""
import math, sys, os
from PIL import Image, ImageDraw, ImageFont

S = 2; W = 480; F = 372            # supersample factor, canvas size, floor line
BG = (8, 5, 13); FLOOR = (42, 34, 54); NEAR = (167, 139, 250); FAR = (95, 70, 170); BONE = (196, 181, 253); HEAD = (221, 214, 254)
GREY = (150, 150, 165)

def lerp(a, b, t): return a + (b - a) * t
def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def smooth(x): x = clamp(x); return x * x * (3 - 2 * x)
def tri(r): return 0.5 - 0.5 * math.cos(2 * math.pi * r)   # 0 -> 1 -> 0 smoothly over r in [0,1]
def add(p, v): return (p[0] + v[0], p[1] + v[1])
def pol(p, L, deg_from_up):                                 # point L away from p, angle measured clockwise from "up"
    a = math.radians(deg_from_up); return (p[0] + L * math.sin(a), p[1] - L * math.cos(a))
def rot(v, deg): a = math.radians(deg); return (v[0] * math.cos(a) - v[1] * math.sin(a), v[0] * math.sin(a) + v[1] * math.cos(a))
def ik(a, b, l1, l2, bend):                                 # middle joint of a two-bone limb reaching from a toward b
    dx, dy = b[0] - a[0], b[1] - a[1]; d = max(1e-6, math.hypot(dx, dy)); d = clamp(d, abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3)
    ux, uy = dx / math.hypot(dx, dy) if math.hypot(dx, dy) else 1, dy / math.hypot(dx, dy) if math.hypot(dx, dy) else 0
    x = (l1 * l1 - l2 * l2 + d * d) / (2 * d); h = math.sqrt(max(0, l1 * l1 - x * x))
    return (a[0] + ux * x - bend * uy * h, a[1] + uy * x + bend * ux * h)

class Scene:
    def __init__(self): self.items = []; self.floor = True; self.extra = None
    def limb(self, pts, col=NEAR, w=9): self.items.append(('line', pts, col, w))
    def dot(self, c, r, col): self.items.append(('dot', c, r, col))
    def head(self, c, r=15): self.items.append(('dot', c, r, HEAD))
    def bar(self, a, b, w=7): self.items.append(('line', [a, b], GREY, w))
    def dumbbell(self, c): self.items.append(('db', c))

def render(sc, caption, sub, ring=None):
    im = Image.new('RGB', (W * S, W * S), BG); d = ImageDraw.Draw(im)
    s = lambda p: (p[0] * S, p[1] * S)
    if sc.floor: d.line([s((20, F + 12)), s((W - 20, F + 12))], fill=FLOOR, width=3 * S)
    if ring: d.ellipse([s((ring[0] - ring[2], ring[1] - ring[2])), s((ring[0] + ring[2], ring[1] + ring[2]))], outline=(139, 92, 246), width=4 * S)
    for it in sc.items:
        if it[0] == 'line':
            pts = [s(p) for p in it[1]]; d.line(pts, fill=it[2], width=it[3] * S, joint='curve')
            for p in pts: d.ellipse([p[0] - it[3] * S / 2, p[1] - it[3] * S / 2, p[0] + it[3] * S / 2, p[1] + it[3] * S / 2], fill=it[2])
        elif it[0] == 'dot': c = s(it[1]); r = it[2] * S; d.ellipse([c[0] - r, c[1] - r, c[0] + r, c[1] + r], fill=it[3])
        else:
            c = s(it[1]); d.rounded_rectangle([c[0] - 17 * S, c[1] - 6 * S, c[0] + 17 * S, c[1] + 6 * S], radius=3 * S, fill=GREY)
            for dx in (-15, 15): d.rounded_rectangle([c[0] + dx * S - 4 * S, c[1] - 12 * S, c[0] + dx * S + 4 * S, c[1] + 12 * S], radius=2 * S, fill=(110, 110, 125))
    f1 = ImageFont.load_default(size=22 * S); f2 = ImageFont.load_default(size=17 * S)
    d.text((24 * S, 18 * S), caption, fill=(245, 243, 250), font=f1); d.text((24 * S, 48 * S), sub, fill=(154, 147, 168), font=f2)
    return im.resize((W, W), Image.LANCZOS)

def leg(sc, hip, ankle, bend=-1, col=NEAR, l=80): sc.limb([hip, ik(hip, ankle, l, l, bend), ankle], col)

# ---- one function per exercise: u in [0,1) is progress through the loop; returns (scene, label) ----
def pushup(u):
    r = (u * 2) % 1; p = tri(r); sc = Scene(); h = lerp(110, 36, p); ay = F - 10; ax = 79
    al = math.asin((h - 10) / 270); sh = (ax + 270 * math.cos(al), F - h); dirv = (-math.cos(al), math.sin(al))
    hand = (330, F); hip = add(sh, (110 * dirv[0], 110 * dirv[1])); kn = add(sh, (190 * dirv[0], 190 * dirv[1])); an = (ax, ay)
    sc.limb([hip, kn, an], FAR); el = ik(sh, hand, 55, 55, -1); sc.limb([sh, el, hand], NEAR)
    sc.limb([sh, hip], BONE, 11); sc.head(add(sh, (-30 * dirv[0], -30 * dirv[1]))); sc.limb([hip, kn, an], NEAR)
    return sc, ('Lower your chest' if r < 0.5 else 'Push the floor away')
def squat(u):
    r = (u * 2) % 1; p = tri(r); sc = Scene(); A = (240, F - 8)
    phi = lerp(0, 28, p); kn = (A[0] + 80 * math.sin(math.radians(phi)), A[1] - 80 * math.cos(math.radians(phi)))
    uv = ((A[0] - kn[0]) / 80, (A[1] - kn[1]) / 80); rv = rot(uv, lerp(176, 82, p)); hip = (kn[0] + 80 * rv[0], kn[1] + 80 * rv[1])
    psi = lerp(4, 42, p); sh = pol(hip, 110, psi); wr = pol(sh, 105, 82)
    sc.limb([hip, kn, A], NEAR); sc.limb([A, (A[0] + 26, A[1] + 4)], NEAR, 8); sc.limb([hip, sh], BONE, 11)
    sc.limb([sh, ik(sh, wr, 52, 52, 1), wr], NEAR, 8); sc.head(pol(sh, 34, psi + 4))
    return sc, ('Sit back and down' if r < 0.5 else 'Stand up')
def situp(u):
    r = (u * 2) % 1; p = tri(r); sc = Scene(); hip = (265, F - 12); A = (352, F - 4); phi = lerp(4, 98, p)
    kn = ik(hip, A, 80, 80, -1); sh = (hip[0] - 110 * math.cos(math.radians(phi)), hip[1] - 110 * math.sin(math.radians(phi)))
    hd = (sh[0] - 32 * math.cos(math.radians(phi - 8)), sh[1] - 32 * math.sin(math.radians(phi - 8)))
    sc.limb([hip, kn, A], NEAR); sc.limb([sh, hip], BONE, 11); mid = (sh[0] + 0.32 * (hip[0] - sh[0]) + 8 * math.sin(math.radians(phi)), sh[1] + 0.32 * (hip[1] - sh[1]) - 8 * math.cos(math.radians(phi))); sc.limb([sh, mid], NEAR, 8); sc.head(hd)
    return sc, ('Curl up toward your knees' if r < 0.5 else 'Lower with control')
def plank(u):
    sc = Scene(); br = math.sin(2 * math.pi * u) * 1.8; E = (300, F - 6); Wr = (352, F - 6); sh = (300, F - 61 + br); an = (35, F - 10)
    on = lambda f: (sh[0] + (an[0] - sh[0]) * f, sh[1] + (an[1] - sh[1]) * f)
    hip = on(110 / 270); kn = on(190 / 270); hd = (sh[0] + (sh[0] - hip[0]) * 30 / 110, sh[1] + (sh[1] - hip[1]) * 30 / 110)
    sc.limb([hip, kn, an], NEAR); sc.limb([sh, hip], BONE, 11); sc.limb([sh, E, Wr], NEAR); sc.head(hd)
    return sc, 'Hold. Breathe steadily.'
def lunge(u):
    r = (u * 2) % 1; sc = Scene(); bx = 150
    stepo = smooth(r / 0.25) if r < 0.25 else (1.0 if r < 0.7 else 1 - smooth((r - 0.7) / 0.3)); s = smooth((r - 0.25) / 0.25) if r < 0.5 else 1 - smooth((r - 0.5) / 0.2)
    lift = 30 * math.sin(math.pi * smooth(r / 0.25)) if r < 0.25 else (30 * math.sin(math.pi * smooth((r - 0.7) / 0.3)) if r >= 0.7 else 0)
    hip = (bx + 70 * stepo, F - (165 - 25 * stepo - 45 * s)); fa = (bx + 140 * stepo, F - 8 - lift); ba = (bx, F - 8 - 18 * s)
    sh = pol(hip, 110, 3); hd = pol(sh, 34, 3)
    leg(sc, hip, ba, -1, FAR); sc.limb([ba, (ba[0] + 24, F - 4 - 8 * (1 - s) + 0)], FAR, 8); leg(sc, hip, fa, -1, NEAR); sc.limb([fa, (fa[0] + 26, fa[1] + 4)], NEAR, 8)
    wr = (hip[0] + 6, hip[1] - 4); sc.limb([hip, sh], BONE, 11); sc.limb([sh, ik(sh, wr, 55, 55, -1), wr], NEAR, 8); sc.head(hd)
    return sc, ('Step forward' if r < 0.25 else 'Lower straight down' if r < 0.5 else 'Push up' if r < 0.7 else 'Step back')
def bridge(u):
    r = (u * 2) % 1; p = tri(r); sc = Scene(); S0 = (130, F - 14); beta = lerp(0, 36, p); hip = (S0[0] + 110 * math.cos(math.radians(beta)), S0[1] - 110 * math.sin(math.radians(beta)))
    A = (345, F - 5); kn = ik(hip, A, 80, 80, -1)
    sc.limb([S0, (S0[0] + 112, F - 8)], FAR, 8); sc.limb([hip, kn, A], NEAR); sc.limb([S0, hip], BONE, 11); sc.head((S0[0] - 38, F - 16))
    return sc, ('Lift your hips' if r < 0.5 else 'Lower slowly')
def jacks(u):
    r = (u * 2) % 1; p = tri(r); sc = Scene(); k = 64; cx = 240; hop = -7 * math.sin(math.pi * 2 * r) * 0.0 - 8 * math.sin(math.pi * p) * 0.0
    a = lerp(12, 168, p); b = lerp(4, 24, p); hy = F - 2 * k - hop; sy = hy - 92
    hl, hr = (cx - 14, hy), (cx + 14, hy); sl, sr = (cx - 26, sy), (cx + 26, sy)
    sc.limb([sl, sr], BONE, 9); sc.limb([hl, hr], BONE, 9); sc.limb([(cx, sy), (cx, hy)], BONE, 11)
    for sgn, hp, sp in ((-1, hl, sl), (1, hr, sr)):
        an = (hp[0] + sgn * 2 * k * math.sin(math.radians(b)), hp[1] + 2 * k * math.cos(math.radians(b)))
        sc.limb([hp, ((hp[0] + an[0]) / 2, (hp[1] + an[1]) / 2), an], NEAR)
        wr = (sp[0] + sgn * 88 * math.sin(math.radians(a)), sp[1] + 88 * math.cos(math.radians(a))); sc.limb([sp, ((sp[0] + wr[0]) / 2, (sp[1] + wr[1]) / 2), wr], NEAR, 8)
    sc.head((cx, sy - 30), 14)
    return sc, ('Jump out, arms up' if r < 0.5 else 'Jump in, arms down')
def dbpress(u):
    r = (u * 2) % 1; p = tri(r); sc = Scene(); S0 = (150, F - 22); hip = (262, F - 14); A = (348, F - 5); kn = ik(hip, A, 80, 80, -1)
    g = lerp(100, 0, p); el = (S0[0] + 55 * math.sin(math.radians(g)), S0[1] - 55 * math.cos(math.radians(g))); wr = (el[0], el[1] - 55)
    sc.limb([hip, kn, A], NEAR); sc.limb([(S0[0], F - 14), hip], BONE, 11); sc.head((S0[0] - 38, F - 18)); sc.limb([S0, el, wr], NEAR, 8); sc.dumbbell(wr)
    return sc, ('Press up' if r < 0.5 else 'Lower with control')
def pullup(u):
    r = (u * 2) % 1; p = tri(r); sc = Scene(); sc.floor = False; bar = 100; hand = (250, bar); sh = (lerp(233, 240, p), lerp(bar + 112, bar + 24, p))
    hip = (sh[0] - 8, sh[1] + 110); kn = (hip[0] - 6, hip[1] + 78); an = (kn[0] - 66, kn[1] + 22)
    sc.bar((150, bar), (350, bar), 8); sc.limb([hip, kn, an], FAR); el = ik(sh, hand, 55, 55, -1); sc.limb([sh, hip], BONE, 11); sc.limb([sh, el, hand], NEAR); sc.head((sh[0] + 6, sh[1] - 40))
    return sc, ('Pull your chin over the bar' if r < 0.5 else 'Lower slowly')
def stretch(u):
    r = (u * 2) % 1; q = smooth(clamp((tri(r) - 0.12) / 0.7)); sc = Scene(); A = (230, F - 8); psi = lerp(0, 85, q)
    hip = (230 - 18 * q, F - 8 - 156 + 0 * q); kn = ik(hip, A, 80, 80, -1); sh = pol(hip, 110, psi); a = lerp(0, 172, q); wr = pol(sh, 100, a)
    sc.limb([hip, kn, A], NEAR); sc.limb([A, (A[0] + 26, A[1] + 4)], NEAR, 8); sc.limb([hip, sh], BONE, 11); sc.limb([sh, pol(sh, 50, a), wr], NEAR, 8); sc.head(pol(sh, 34, psi + 6 * q))
    return sc, ('Reach tall' if q < 0.35 and r < 0.5 else 'Fold forward, knees soft' if r < 0.5 else 'Roll up slowly')
def breathe(u):
    sc = Scene(); inh = u < 0.4; p = smooth(u / 0.4) if inh else 1 - smooth((u - 0.4) / 0.6); hip = (240, F - 12); sh = (240 + 2 * p, F - 126 - 3 * p); kn = (308, F - 16); an = (252, F - 8)
    sc.limb([hip, kn, an], NEAR); sc.limb([hip, sh], BONE, 11); sc.limb([sh, (sh[0] + 14, sh[1] + 50), (kn[0] - 4, kn[1] - 6)], NEAR, 8); sc.head((sh[0] + 4, sh[1] - 34))
    return sc, ('Breathe in' if inh else 'Breathe out'), (sh[0] + 30, sh[1] + 40, lerp(34, 74, p))

EX = {  # id: (function, seconds, subtitle)
    'pushup': (pushup, 6, 'Side view · 2 reps'), 'squat': (squat, 6, 'Side view · 2 reps'), 'situp': (situp, 6, 'Side view · 2 reps'),
    'plank': (plank, 5, 'Side view · hold'), 'lunge': (lunge, 8, 'Side view · 2 reps'), 'bridge': (bridge, 6, 'Side view · 2 reps'),
    'jacks': (jacks, 4.5, 'Front view · 2 reps'), 'dbpress': (dbpress, 6, 'Side view · floor press · 2 reps'), 'pullup': (pullup, 7, 'Side view · 2 reps'),
    'stretch': (stretch, 8, 'Side view · example stretch'), 'breathe': (breathe, 10, 'In for 4 · out for 6'),
}
NAMES = {'pushup': 'Push-up', 'squat': 'Squat', 'situp': 'Sit-up', 'plank': 'Plank', 'lunge': 'Lunge', 'bridge': 'Glute bridge', 'jacks': 'Jumping jack', 'dbpress': 'Dumbbell press', 'pullup': 'Pull-up', 'stretch': 'Stretch', 'breathe': 'Breathing reset'}
def frame(ex, u):
    out = EX[ex][0](u)
    return render(out[0], NAMES[ex], out[1], out[2] if len(out) > 2 else None)

if __name__ == '__main__':
    root = os.path.join(os.path.dirname(__file__), '..')
    if '--sheet' in sys.argv:
        ids = list(EX); sheet = Image.new('RGB', (4 * 360, 6 * 360), BG)
        for i, ex in enumerate(ids):
            for j, u in enumerate((0.0, 0.25)): sheet.paste(frame(ex, u).resize((360, 360)), (((i * 2 + j) % 4) * 360, ((i * 2 + j) // 4) * 360))
        sheet.save('/tmp/sheet.png'); sys.exit()
    import imageio
    only = [a for a in sys.argv[1:] if not a.startswith('--')]
    for ex, (fn, secs, _) in EX.items():
        if only and ex not in only: continue
        n = int(secs * 24); path = os.path.join(root, 'assets', 'videos', ex + '.mp4')
        wtr = imageio.get_writer(path, fps=24, codec='libx264', pixelformat='yuv420p', macro_block_size=16, ffmpeg_params=['-crf', '27', '-preset', 'slow', '-movflags', '+faststart', '-profile:v', 'main', '-an'])
        for k in range(n): wtr.append_data(__import__('numpy').array(frame(ex, k / n)))
        wtr.close(); frame(ex, 0.25 if ex != 'plank' else 0.0).resize((320, 320)).save(os.path.join(root, 'assets', 'posters', ex + '.png'), optimize=True)
        print(ex, os.path.getsize(path) // 1024, 'KB')
