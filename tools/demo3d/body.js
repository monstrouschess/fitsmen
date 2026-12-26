// The FITSMEN 3D demo figure: original artwork, built from joints. Metres, y is up, the floor is y = 0.
// A pose gives the pelvis, which way the trunk points and where hands and feet go; elbows and knees are solved.
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(...a), norm: (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  mix: (a, b, t) => a.map((x, i) => x + (b[i] - x) * t),
};
const { add, sub, mul, dot, cross, len, norm, mix } = V;
export const off = (p, ...pairs) => { let r = p; for (let i = 0; i < pairs.length; i += 2) r = add(r, mul(pairs[i], pairs[i + 1])); return r; };
/** Trunk axes from a lean in degrees (0 upright, 90 face down with the head at +x, -90 on the back with the head at -x). */
export const lean = (deg) => { const a = (deg * Math.PI) / 180; return { U: [Math.sin(a), Math.cos(a), 0], F: [Math.cos(a), -Math.sin(a), 0] }; };
export const L1 = 0.29, L2 = 0.26, T1 = 0.43, T2 = 0.43;
export function ik(a, b, l1, l2, pole) {
  let d = sub(b, a); let D = len(d); const n = norm(d); D = Math.min(D, l1 + l2 - 0.002); D = Math.max(D, Math.abs(l1 - l2) + 0.01);
  const end = add(a, mul(n, D)); const x = (l1 * l1 - l2 * l2 + D * D) / (2 * D); const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  let p = sub(pole, mul(n, dot(pole, n))); if (len(p) < 1e-4) p = [0, 0, 1]; p = norm(p);
  return { mid: add(add(a, mul(n, x)), mul(p, h)), end };
}
/** Shoulder and hip positions for a pose, for placing hands and feet relative to the body. */
export function frame(pose) {
  const { H, U, F } = pose; const Uc = pose.Uc ?? U, Fc = pose.Fc ?? F; const L = norm(cross(U, F)), Lc = norm(cross(Uc, Fc));
  const W = off(H, U, 0.12), S = off(W, Uc, 0.36), C = off(W, Uc, 0.2), N = off(S, Uc, 0.045);
  return { H, U, F, L, Uc, Fc, Lc, W, S, C, N, shL: off(S, Lc, 0.18), shR: off(S, Lc, -0.18), hipL: off(H, L, 0.092), hipR: off(H, L, -0.092) };
}
const M = { skin: 0, shorts: 1, shoe: 2, hair: 3, gear: 4, shirt: 5, sole: 6, rubber: 7 };
/** Turns a pose into round cones: [group, a, ra, b, rb, material, heat]. */
export function build(pose) {
  const f = frame(pose); const { H, U, F, L, Uc, Fc, Lc, W, S, C, N } = f; const h = pose.heat ?? {}; const br = 1 + (pose.breath ?? 0) * 0.07; const out = [];
  const P = (g, a, ra, b, rb, m, heat = 0) => out.push([g, a, ra, b, rb, m, heat]);
  // trunk
  P(0, off(H, L, 0.055, U, -0.005), 0.103, off(H, L, -0.055, U, -0.005), 0.103, M.shorts);
  for (const s of [1, -1]) {
    P(0, off(H, U, 0.05, L, s * 0.05, F, 0.004), 0.092, off(W, Uc, 0.05, Lc, s * 0.05, Fc, 0.006), 0.089 * br, M.shirt, h.lowback ?? 0);
    P(0, off(W, Uc, 0.04, Lc, s * 0.058), 0.09 * br, off(C, Uc, 0.08, Lc, s * 0.078), 0.106 * br, M.shirt, 0);
    P(0, off(H, U, 0.06, L, s * 0.03, F, 0.047), 0.05, off(C, Uc, -0.02, Lc, s * 0.032, Fc, 0.058 * br), 0.05, M.shirt, h.abs ?? 0);
    P(0, off(H, U, 0.07, L, s * 0.085, F, 0.01), 0.055, off(C, Uc, -0.03, Lc, s * 0.092, Fc, 0.015), 0.062, M.shirt, h.obliques ?? 0);
    P(0, off(C, Uc, 0.085, Lc, s * 0.062, Fc, 0.058 * br), 0.056, off(S, Uc, -0.045, Lc, s * 0.125, Fc, 0.03), 0.048, M.shirt, h.chest ?? 0);
    P(0, off(W, Uc, 0.06, Lc, s * 0.075, Fc, -0.025), 0.058, off(S, Uc, -0.07, Lc, s * 0.118, Fc, -0.03), 0.066, M.shirt, h.back ?? 0);
    P(0, off(N, Uc, 0.0), 0.05, off(S, Lc, s * 0.12, Uc, 0.012), 0.046, M.shirt, h.traps ?? 0);
    P(0, off(H, F, -0.052, L, s * 0.062, U, 0.0), 0.082, off(H, F, -0.035, L, s * 0.078, U, -0.07), 0.08, M.shorts, h.glutes ?? 0);
  }
  // head
  const Uh = pose.Uh ?? Uc, Fh = pose.Fh ?? Fc, Lh = norm(cross(Uh, Fh)); const hb = off(N, Uc, 0.035); const Hd = off(hb, Uh, 0.125, Fh, 0.018);
  P(5, off(N, Uc, -0.03), 0.056, off(hb, Uh, 0.05, Fh, 0.004), 0.051, M.skin, h.neck ?? 0);
  P(5, off(Hd, Uh, 0.018, Fh, -0.006), 0.094, off(Hd, Uh, -0.01, Fh, 0.012), 0.088, M.skin);
  P(5, off(Hd, Uh, -0.03, Fh, 0.022), 0.074, off(Hd, Uh, -0.082, Fh, 0.044), 0.044, M.skin);
  P(5, off(Hd, Uh, 0.0, Fh, 0.1), 0.01, off(Hd, Uh, -0.026, Fh, 0.112), 0.0145, M.skin);
  for (const s of [1, -1]) {
    P(5, off(Hd, Lh, s * 0.09, Uh, 0.0), 0.017, off(Hd, Lh, s * 0.087, Uh, -0.03), 0.012, M.skin);
    P(5, off(Hd, Lh, s * 0.034, Uh, 0.006, Fh, 0.0915), 0.0098, off(Hd, Lh, s * 0.037, Uh, 0.006, Fh, 0.0905), 0.0098, M.hair);
  }
  P(6, off(Hd, Uh, 0.04, Fh, -0.022), 0.099, off(Hd, Uh, 0.004, Fh, -0.036), 0.086, M.hair);
  // arms
  [['L', 1, f.shL, 1], ['R', -1, f.shR, 2]].forEach(([k, s, sh, g]) => {
    const arm = pose.arms[k]; let el, wr;
    if (arm.elbow) { el = off(sh, norm(sub(arm.elbow, sh)), L1); wr = off(el, norm(sub(arm.hand, el)), L2); } else { const r = ik(sh, arm.hand, L1, L2, arm.pole); el = r.mid; wr = r.end; }
    const up = norm(sub(el, sh)), lo = norm(sub(wr, el)); let bend = sub(lo, mul(up, dot(lo, up))); bend = len(bend) > 0.05 ? norm(bend) : norm(sub(Fc, mul(up, dot(Fc, up))));
    P(0, off(sh, Lc, s * -0.012), 0.062, off(sh, up, 0.085, Lc, s * 0.012), 0.052, M.shirt, h.shoulders ?? 0);
    P(g, off(sh, up, 0.02), 0.05, el, 0.0385, M.skin);
    P(g, off(sh, up, 0.11, bend, 0.017), 0.036, off(sh, up, 0.2, bend, 0.014), 0.034, M.skin, h.biceps ?? 0);
    P(g, off(sh, up, 0.08, bend, -0.018), 0.036, off(sh, up, 0.2, bend, -0.012), 0.032, M.skin, h.triceps ?? 0);
    P(g, el, 0.0385, wr, 0.0265, M.skin); P(g, off(el, lo, 0.05), 0.041, off(el, lo, 0.12), 0.036, M.skin, h.forearms ?? 0);
    const hd = norm(arm.dir ?? lo); const side = norm(arm.thumb ?? cross(hd, mul(Lc, s))); const grip = arm.grip;
    P(g, off(wr, hd, 0.012), 0.027, off(wr, hd, 0.07), 0.031, M.skin);
    if (grip) P(g, off(wr, hd, 0.075, grip, 0.012), 0.027, off(wr, hd, 0.07, grip, 0.04), 0.024, M.skin); else P(g, off(wr, hd, 0.085), 0.027, off(wr, hd, 0.15), 0.0165, M.skin);
    P(g, off(wr, hd, 0.03, side, 0.02), 0.015, off(wr, hd, 0.075, side, 0.045), 0.0115, M.skin);
  });
  // legs
  [['L', 1, f.hipL, 3], ['R', -1, f.hipR, 4]].forEach(([k, s, hp, g]) => {
    const leg = pose.legs[k]; const r = ik(hp, leg.ankle, T1, T2, leg.pole); const kn = r.mid, an = r.end; const up = norm(sub(kn, hp)), lo = norm(sub(an, kn));
    let fr = sub(up, mul(lo, dot(up, lo))); fr = len(fr) > 0.06 ? norm(sub(fr, mul(up, dot(fr, up)))) : norm(sub(leg.pole, mul(up, dot(leg.pole, up))));   // front of the thigh
    let fs = sub(fr, mul(lo, dot(fr, lo))); fs = len(fs) > 0.05 ? norm(fs) : fr;
    P(0, off(hp, up, 0.0), 0.088, off(hp, up, 0.17), 0.082, M.shorts); P(0, off(hp, up, 0.17), 0.082, off(hp, up, 0.215), 0.079, M.shorts);
    P(g, off(hp, up, 0.2), 0.069, kn, 0.05, M.skin);
    P(g, off(hp, up, 0.245, fr, 0.018), 0.057, off(hp, up, 0.34, fr, 0.012), 0.049, M.skin, h.quads ?? 0); P(0, off(hp, up, 0.03, fr, 0.03), 0.066, off(hp, up, 0.17, fr, 0.024), 0.068, M.shorts, Math.max(h.quads ?? 0, h.hipflex ?? 0));
    P(g, off(hp, up, 0.245, fr, -0.018), 0.053, off(hp, up, 0.34, fr, -0.013), 0.043, M.skin, h.hams ?? 0); P(0, off(hp, up, 0.08, fr, -0.026), 0.068, off(hp, up, 0.17, fr, -0.026), 0.064, M.shorts, h.hams ?? 0);
    P(g, kn, 0.049, an, 0.033, M.skin); P(g, off(kn, lo, 0.07, fs, -0.02), 0.043, off(kn, lo, 0.2, fs, -0.014), 0.036, M.skin, h.calves ?? 0);
    const toe = norm(leg.toe ?? [1, 0, 0]), down = norm(leg.down ?? [0, -1, 0]);
    P(g, off(an, lo, -0.03), 0.037, off(an, down, 0.012), 0.039, M.shoe);
    P(g, off(an, down, 0.03, toe, -0.035), 0.041, off(an, down, 0.042, toe, 0.125), 0.031, M.shoe); P(g, off(an, down, 0.058, toe, -0.04), 0.018, off(an, down, 0.058, toe, 0.14), 0.016, M.sole);
  });
  for (const p of pose.props ?? []) P(7, p[0], p[1], p[2], p[3], p[4] === 'rubber' ? M.rubber : M.gear);
  return out;
}
