#!/usr/bin/env python3
"""
Turn the 2026-09-17 underside belt clips into analysis-ready footage.

These takes cannot be reshot, so this script fixes what post-processing can
fix and records what it cannot. The output must never be mistaken for
better footage than the camera actually captured.

Fixed here
  - Mains flicker (C007, C008). 100 Hz room light, a 1/1000 s shutter and
    120 fps give 45-60 % frame-to-frame brightness swings, plus rolling-shutter
    bands along the display columns. Measured on the raw clips: column
    banding 5-8 levels vs row banding 1-2. Each frame is divided by a smooth
    per-column, per-channel gain estimated against the clip's temporal
    median. The moving patch and magnet are excluded from that estimate by a
    log-ratio outlier test, so they do not bias it.
  - Tilt and orientation. Each frame is rotated so the belt runs left to right
    and moves rightwards, which is what edge/vision_node.py find_belt_edges()
    assumes. It is then cropped to the belt plus a margin. No resampling
    scale is applied, so px/mm is unchanged.
  - Darkness. ONE fixed gamma per clip, never per frame, so brightness stays
    comparable across frames and passes. Brightening adds no information.
  - Privacy. All container metadata (GPS location) and audio are dropped.
    IMG_6646 is cut at 42.0 s, before the operator's face enters at ~42.4 s.

Not fixable here
  - Resolution and field of view. C007/C008 are 2160x1214, with only
    ~86 mm of belt in view along the direction of travel.
  - Motion smear already baked into IMG_6646. It was shot at ~1/100 s, so
    each frame smears ~4 mm.
  - The joint in C007/C008 is covered by brown patches, so the seam and
    crack are hidden.
  - Frames exposed at the darkest point of the flicker cycle. At 120.06 fps
    against 100 Hz, the sampling phase drifts through that point every
    ~16 s (e.g. C008 ~21 s). Those frames stay a little darker and greener,
    because almost no light reached the sensor to recover.

    python3 process_clips.py              # all clips
    python3 process_clips.py C008 --limit 600 --out /tmp/test
"""

import argparse
import hashlib
import json
import os
import subprocess
import time

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SRC_DIR = os.path.normpath(os.path.join(HERE, "..", "below"))

# px_per_mm values are ESTIMATES from the footage, not a ruler calibration:
# the joint's frame-to-frame shift, template-matched over 8-16 passes, divided
# by the belt speed (1.20 m loop / measured loop period). No ruler was in frame.
# All three clips independently give a belt width of ~62 mm, which is the
# cross-check. IMG_6646's earlier 11.6 came from a smeared-profile
# cross-correlation and was ~11 % low.
CLIPS = {
    "C008": dict(src="A001_09170141_C008.mov", deflicker=True, start_s=0.5, end_s=None, joint="covered_by_patches",
                 px_per_mm_estimate=14.1,
                 note="Sharpest 120 fps take (belt-edge blur ~0.7 mm). Joint covered by three brown patches. "
                      "First 0.5 s cut: the phone was still rotating after recording started."),
    "C007": dict(src="A001_09170138_C007.mov", deflicker=True, start_s=0.6, end_s=52.7, joint="covered_by_patches",
                 px_per_mm_estimate=14.0,
                 note="Softer focus than C008 (belt-edge blur ~1.3 mm). Joint covered by three brown patches. "
                      "Cut 0.6-52.7 s: a finger crosses the lens at ~0.1-0.4 s and the phone tilts as recording stops."),
    "IMG_6646": dict(src="IMG_6646.MOV", deflicker=False, start_s=0.0, end_s=42.0, joint="uncovered_motion_smeared",
                     px_per_mm_estimate=13.0,
                     note="Only underside take with the joint uncovered. ~1/100 s shutter, so ~4 mm motion smear. "
                          "Flicker is minor at this shutter (~10 % swing) and is left uncorrected. "
                          "Cut at 42.0 s: the operator's face enters the top of the frame at ~42.4 s."),
}
BELT_LOOP_MM = 1200.0      # server/config.js beltLengthM, confirmed on the rig 2026-09-06
MARGIN_PX = 60             # background kept either side of the belt so edge finding still works
TARGET_BELT_LEVEL = 90     # output belt brightness after the fixed gamma
SMALL = 4                  # analysis downscale for flicker gains and detection signals


# ------------------------------------------------------------------ io

def probe(path):
    j = json.loads(subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
         "stream=width,height,avg_frame_rate:stream_side_data=rotation:format=duration",
         "-of", "json", path], capture_output=True, text=True, check=True).stdout)
    s = j["streams"][0]
    w, h = s["width"], s["height"]
    rot = 0
    for sd in s.get("side_data_list", []):
        rot = int(sd.get("rotation", 0))
    if abs(rot) % 180 == 90:
        w, h = h, w                     # ffmpeg auto-rotates on decode
    num, den = (int(v) for v in s["avg_frame_rate"].split("/"))
    return dict(W=w, H=h, fps=num / den, fps_str=s["avg_frame_rate"], duration=float(j["format"]["duration"]))


def read_frames(path, W, H, end_s=None, select=None, skip=0):
    cmd = ["ffmpeg", "-v", "error", "-i", path]
    if end_s:
        cmd += ["-t", f"{end_s}"]
    if select:
        cmd += ["-vf", f"select='{select}'", "-fps_mode", "passthrough"]
    cmd += ["-f", "rawvideo", "-pix_fmt", "bgr24", "-"]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, bufsize=W * H * 3 * 2)
    n = W * H * 3
    try:
        k = 0
        while True:
            buf = p.stdout.read(n)
            if len(buf) < n:
                break
            k += 1
            if k <= skip:           # decode-and-drop keeps frame numbering exact (no keyframe seek)
                continue
            yield np.frombuffer(buf, np.uint8).reshape(H, W, 3)
    finally:
        p.stdout.close()
        p.wait()


def select_expr(indices):
    return "+".join(f"eq(n\\,{i})" for i in indices)


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 22), b""):
            h.update(chunk)
    return h.hexdigest()


# ------------------------------------------------------------ geometry

def longest_runs(mask):
    ys, ls, rs = [], [], []
    for y in range(mask.shape[0]):
        row = mask[y].astype(np.int8)
        if row.sum() < 10:
            continue
        d = np.diff(np.concatenate([[0], row, [0]]))
        st, en = np.where(d == 1)[0], np.where(d == -1)[0]
        k = int(np.argmax(en - st))
        ys.append(y); ls.append(st[k]); rs.append(en[k] - 1)
    return np.array(ys), np.array(ls, float), np.array(rs, float)


def robust_line(y, x):
    keep = np.ones(len(x), bool)
    for _ in range(4):
        p = np.polyfit(y[keep], x[keep], 1)
        res = x - np.polyval(p, y)
        keep = np.abs(res) < max(2.0, 2.5 * np.std(res[keep]))
    return p, float(np.std(res[keep]))


def belt_geometry(ref_small, ref_gray):
    """Belt edge lines from the temporal-median frame. Returns centre, unit
    direction of travel, perpendicular width and fit residuals (full-res px)."""
    b, g, r = (ref_small[..., i] for i in range(3))
    gray_s = cv2.cvtColor(np.clip(ref_small, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY)
    mask = ((g - r) > 8) & ((g - b) > -15) & (gray_s < 150)
    mask = cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)).astype(bool)
    vertical = mask.mean(axis=0).max() > mask.mean(axis=1).max()
    Mv = mask if vertical else mask.T                # work with the belt vertical
    G = (ref_gray if vertical else ref_gray.T).astype(np.float32)
    gx = cv2.Sobel(cv2.GaussianBlur(G, (5, 5), 0), cv2.CV_32F, 1, 0)

    ys, ls, rs = longest_runs(Mv)
    lines = []
    for xs, sign in ((ls * SMALL, -1), (rs * SMALL, +1)):
        p0, _ = robust_line(ys * SMALL, xs)
        rows = np.arange(24, G.shape[0] - 24, 4)
        pts = []
        for y in rows:
            xc = int(round(np.polyval(p0, y)))
            x0, x1 = max(1, xc - 16), min(G.shape[1] - 1, xc + 17)
            # belt is darker than what surrounds it: falling edge on the left, rising on the right
            pts.append(x0 + int(np.argmax(sign * gx[y, x0:x1])))
        p, sd = robust_line(rows.astype(float), np.array(pts, float))
        lines.append((p, sd))
    (pl, sdl), (pr, sdr) = lines
    a = (pl[0] + pr[0]) / 2
    ym = G.shape[0] / 2
    xl, xr = np.polyval(pl, ym), np.polyval(pr, ym)
    cx, cy = (xl + xr) / 2, ym
    width = (xr - xl) * np.cos(np.arctan(a))
    if vertical:
        centre, d = (cx, cy), np.array([a, 1.0])        # belt moves down the frame in C007/C008
    else:
        centre, d = (cy, cx), np.array([1.0, a])        # belt moves right in IMG_6646
    d /= np.linalg.norm(d)
    return dict(vertical=bool(vertical), centre=[float(centre[0]), float(centre[1])],
                direction=[float(d[0]), float(d[1])], width_px=float(width),
                tilt_deg=float(np.degrees(np.arctan(a))), edge_fit_sd_px=[sdl, sdr])


def build_transform(geo, W, H):
    d = np.array(geo["direction"])
    alpha = np.arctan2(d[1], d[0])
    R = np.array([[np.cos(alpha), np.sin(alpha)], [-np.sin(alpha), np.cos(alpha)]])
    Hout = int(round(geo["width_px"] + 2 * MARGIN_PX)) // 2 * 2
    big = int(np.hypot(W, H)) + 4
    c = np.array(geo["centre"])
    M = np.hstack([R, (np.array([big / 2, Hout / 2]) - R @ c).reshape(2, 1)])
    valid = cv2.warpAffine(np.ones((H, W), np.uint8), M, (big, Hout), flags=cv2.INTER_NEAREST)
    cols = valid.all(axis=0)
    mid = big // 2
    lo = mid
    while lo > 0 and cols[lo - 1]:
        lo -= 1
    hi = mid
    while hi < big - 1 and cols[hi + 1]:
        hi += 1
    lo, hi = lo + 2, hi - 2                              # stay clear of interpolated borders
    Wout = (hi - lo + 1) // 2 * 2
    M[0, 2] -= lo
    return M, Wout, Hout


def belt_mask_small(geo, Hs, Ws, inset_px=12):
    """Belt mask plus, per pixel, full-res coordinates along the belt (+ = direction
    of travel = output +x) and across it (+ = output +y), both from the belt centre."""
    yy, xx = np.mgrid[0:Hs, 0:Ws].astype(np.float32)
    px, py = (xx + 0.5) * SMALL - geo["centre"][0], (yy + 0.5) * SMALL - geo["centre"][1]
    d = geo["direction"]
    across = -px * d[1] + py * d[0]
    along = px * d[0] + py * d[1]
    return np.abs(across) < geo["width_px"] / 2 - inset_px, along, across


BIN = 16            # full-res px per along/across bin for the joint extent
# A joint spans the belt; the magnet does not. Measured coverage of the belt
# width: magnet < 0.15, IMG_6646's smeared joint 0.22-0.57, patches ~0.4+.
MIN_COVER = 0.18
BRIDGE_BINS = 6     # the smeared joint can split into bands ~80 px apart; the magnet is ~900 px away


def joint_pixels(fs, joint_state, ref_gray_small, bmask):
    """Candidate joint pixels on the (flicker-corrected) quarter-res frame."""
    img = np.clip(fs, 0, 255).astype(np.uint8)
    if joint_state == "covered_by_patches":
        # Hue, not red-minus-green: the paler patches in C007 fail an R-G test in
        # dim flicker phases. Patches sit at hue ~17 (OpenCV scale), the belt at ~80.
        hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
        # No brightness floor: inside the belt the patches are dark (value ~50).
        m = (hsv[..., 0] >= 5) & (hsv[..., 0] <= 32) & (hsv[..., 1] >= 60) & (hsv[..., 2] >= 15)
    else:
        m = np.abs(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32) - ref_gray_small) > 25
    return m & bmask


def joint_extent(m, along, across, half_width):
    """Along-belt range of the band whose flagged pixels cover >= MIN_COVER of the
    belt width, i.e. the joint and not the magnet or specks. Returns
    (count, centre_along, (a0, a1), (c0, c1)) or None."""
    ys, xs = np.nonzero(m)
    if len(xs) < 20:
        return None
    al, ac = along[ys, xs], across[ys, xs]
    ab = np.floor(al / BIN).astype(int)
    cb = np.floor((ac + half_width) / BIN).astype(int)
    n_across = int(np.ceil(2 * half_width / BIN))
    lo = ab.min()
    cover = np.zeros(ab.max() - lo + 1)
    for b in np.unique(ab):
        cover[b - lo] = len(np.unique(cb[ab == b])) / n_across
    good = cover >= MIN_COVER
    if not good.any():
        return None
    # band with the most coverage, bridging short gaps (patch edges, tape glare)
    idx = np.where(good)[0]
    runs, start = [], idx[0]
    for a, b in zip(idx[:-1], idx[1:]):
        if b - a > BRIDGE_BINS:
            runs.append((start, a)); start = b
    runs.append((start, idx[-1]))
    r0, r1 = max(runs, key=lambda r: cover[r[0]:r[1] + 1].sum())
    a0, a1 = (r0 + lo) * BIN, (r1 + lo + 1) * BIN
    sel = (al >= a0) & (al < a1)
    c0, c1 = np.percentile(ac[sel], [1, 99])
    return int(sel.sum()), float((a0 + a1) / 2), (float(a0), float(a1)), (float(c0), float(c1))


# ------------------------------------------------------------- flicker

def flicker_gains(f_small, lref, ref_small):
    lr = np.log(np.maximum(f_small, 1.0)) - lref
    ok = (ref_small > 10) & (ref_small < 245) & (f_small > 3) & (f_small < 250)
    med = np.median(lr[ok])
    ok &= np.abs(lr - med) < 0.4                 # the passing patch/magnet is far outside this
    v = np.where(ok, lr, np.nan)
    with np.errstate(all="ignore"):
        prof = np.nanmedian(v, axis=0)           # (Ws, 3): per display column
    idx = np.arange(prof.shape[0])
    for c in range(3):
        good = ~np.isnan(prof[:, c])
        prof[:, c] = np.interp(idx, idx[good], prof[good, c]) if good.any() else med
    return cv2.GaussianBlur(prof.reshape(1, -1, 3).astype(np.float32), (0, 0), 10)


def tone_lut(belt_level):
    gamma = float(np.clip(np.log(TARGET_BELT_LEVEL / 255) / np.log(max(belt_level, 1) / 255), 0.35, 1.0))
    lut = (255 * (np.arange(256) / 255.0) ** gamma).round().clip(0, 255).astype(np.uint8)
    return gamma, lut


def spectral_share(x, fps, f0=20.0):
    """Amplitude of the flicker alias (100 Hz seen at 120 or 60 fps -> 20 Hz), % of mean."""
    x = np.asarray(x, float)
    y = (x - x.mean()) * np.hanning(len(x))
    amp = np.abs(np.fft.rfft(y)) / (len(x) / 4)
    fr = np.fft.rfftfreq(len(x), 1 / fps)
    band = (fr > f0 - 0.5) & (fr < f0 + 0.5)
    return float(100 * amp[band].max() / x.mean())


# ----------------------------------------------------------------- run

def process_clip(key, out_dir, limit=None, reuse=False):
    cfg = CLIPS[key]
    src = os.path.join(SRC_DIR, cfg["src"])
    info = probe(src)
    W, H, fps = info["W"], info["H"], info["fps"]
    end_s = cfg["end_s"]
    start = int(round(cfg["start_s"] * fps))       # source frames dropped at the start
    if limit:
        end_s = min(end_s or 1e9, (start + limit) / fps)
    n_total = int(round((end_s or info["duration"]) * fps)) - start
    t0 = time.time()
    print(f"[{key}] {W}x{H} @ {fps:.2f} fps, ~{n_total} frames")

    # 1. temporal-median reference: flicker phases and the passing joint average out
    step = max(1, n_total // 150)
    smalls, grays = [], []
    for i, f in enumerate(read_frames(src, W, H, end_s, select=f"gte(n\\,{start})*not(mod(n\\,{step}))")):
        smalls.append(cv2.resize(f, (W // SMALL, H // SMALL), interpolation=cv2.INTER_AREA))
        if i % 5 == 0:
            grays.append(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY))
    # uint8 stacks: a float stack of 150 quarter-res 4K frames would need ~1 GB
    ref_small = np.median(np.array(smalls), axis=0).astype(np.float32)
    ref_gray = np.median(np.array(grays), axis=0)
    del smalls, grays
    lref = np.log(np.maximum(ref_small, 1.0))

    geo = belt_geometry(ref_small, ref_gray)
    M, Wout, Hout = build_transform(geo, W, H)
    Hs, Ws = ref_small.shape[:2]
    bmask, along, across = belt_mask_small(geo, Hs, Ws)
    half_w = geo["width_px"] / 2
    belt_level = float(np.median(cv2.cvtColor(np.clip(ref_small, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY)[bmask]))
    gamma, lut = tone_lut(belt_level)
    ref_gray_small = cv2.cvtColor(np.clip(ref_small, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
    print(f"[{key}] belt {geo['width_px']:.0f} px wide, tilt {geo['tilt_deg']:.2f} deg, "
          f"edge-fit sd {geo['edge_fit_sd_px'][0]:.1f}/{geo['edge_fit_sd_px'][1]:.1f} px -> output {Wout}x{Hout}, gamma {gamma:.3f}")

    def analyse(f):
        """Quarter-res, flicker-corrected frame for detection, plus the gains."""
        fs = cv2.resize(f, (Ws, Hs), interpolation=cv2.INTER_AREA).astype(np.float32)
        g = flicker_gains(fs, lref, ref_small) if cfg["deflicker"] else None
        return (fs * np.exp(-g) if g is not None else fs), g

    def render(f, g):
        """Full-res corrected, rotated and cropped frame (before the tone curve)."""
        if g is not None:
            inv = np.exp(-cv2.resize(g, (W, 1), interpolation=cv2.INTER_LINEAR))
            f = np.clip(f.astype(np.float32) * inv, 0, 255).astype(np.uint8)
        return cv2.warpAffine(f, M, (Wout, Hout), flags=cv2.INTER_LINEAR)

    def process(f):
        fs, g = analyse(f)
        return fs, render(f, g)

    # 2. stream: correct, rotate, tone-map, encode; record detection signals.
    #    With --reuse-video the encode is skipped but detection still runs on
    #    every frame, so a change to joint detection needs no re-encode.
    out_mp4 = os.path.join(out_dir, f"{key}_belt.mp4")
    sig_path = os.path.join(out_dir, f"{key}_signals.npz")
    reuse = reuse and os.path.exists(out_mp4) and os.path.exists(sig_path)
    saved_after = np.load(sig_path)["belt_level_after"] if reuse else None
    if reuse:
        print(f"[{key}] reusing {os.path.basename(out_mp4)}; re-running detection only")
    enc = None if reuse else subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{Wout}x{Hout}",
         "-framerate", info["fps_str"], "-i", "-", "-an", "-map_metadata", "-1",
         "-c:v", "libx264", "-preset", "medium", "-crf", "14", "-pix_fmt", "yuv420p",
         "-movflags", "+faststart", out_mp4], stdin=subprocess.PIPE)
    belt_rows = slice(MARGIN_PX + int(geo["width_px"] / 4), Hout - MARGIN_PX - int(geo["width_px"] / 4))
    before, after, count, centre = [], [], [], []
    n = 0
    for f in read_frames(src, W, H, end_s, skip=start):
        fs, g = analyse(f)
        before.append(float(cv2.resize(f, (Ws, Hs), interpolation=cv2.INTER_AREA).mean(axis=2)[bmask].mean()))
        if enc:
            warped = render(f, g)
            after.append(float(warped[belt_rows].mean()))
            enc.stdin.write(cv2.LUT(warped, lut).tobytes())
        ext = joint_extent(joint_pixels(fs, cfg["joint"], ref_gray_small, bmask), along, across, half_w)
        count.append(ext[0] if ext else 0)
        centre.append(ext[1] if ext else np.nan)
        n += 1
        if n % 1000 == 0:
            print(f"[{key}] {n} frames, {time.time() - t0:.0f} s")
    if enc:
        enc.stdin.close()
        enc.wait()
    else:
        after = list(saved_after[:n])

    # 3. joint passes: loop period from autocorrelation, then the frame per pass
    #    with the joint closest to the middle of the frame
    count = np.array(count, float)
    centre = np.array(centre)
    s = count - count.mean()
    ac = np.correlate(s, s, "full")[n - 1:]
    lo, hi = int(1.5 * fps), min(int(5 * fps), n - 2)
    lag = lo + int(np.argmax(ac[lo:hi]))
    y0, y1, y2 = ac[lag - 1], ac[lag], ac[lag + 1]
    lag_f = lag + 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2)
    period = lag_f / fps
    # Greedy local maxima, then keep only those on the loop's rhythm. Fixed
    # windows missed a pass that straddled a window edge (C007 ~20.7 s), and a
    # lighting change as the operator leaned in (IMG_6646 ~42.4 s) was
    # mistaken for a pass. A real joint returns exactly once per loop.
    sm = np.convolve(count, np.ones(5) / 5, "same")
    taken = np.zeros(n, bool)
    cands = []
    for i in np.argsort(sm)[::-1]:
        if sm[i] <= 0:
            break
        if not taken[i]:
            cands.append(int(i))
            taken[max(0, i - int(0.6 * lag)):i + int(0.6 * lag)] = True
    top = sm[cands[:max(3, int(n / lag))]]
    cands = [c for c in cands if sm[c] > 0.3 * np.median(top)]
    # The autocorrelation lag of this plateau-shaped signal is biased by ~0.7 %
    # (C008: 2.956 s vs 2.935 s between passes), enough to push late passes
    # off the rhythm. Fit period and phase to the strongest detections.
    strong = np.array(cands[:max(3, int(n / lag))], float)
    kk = np.round((strong - strong[0]) / lag_f)
    keep = np.ones(len(strong), bool)
    for _ in range(3):
        P, a0 = np.polyfit(kk[keep], strong[keep], 1)
        keep = np.abs(strong - (a0 + P * kk)) < 0.12 * P
    phase = lambda c: (c - a0) / P
    cands = [c for c in cands if abs(phase(c) - round(phase(c))) < 0.12]
    period = P / fps
    passes = []
    for c in sorted(set(cands)):
        w = np.arange(max(0, c - lag // 4), min(n, c + lag // 4))
        w = w[(count[w] >= 0.7 * count[c]) & ~np.isnan(centre[w])]
        if len(w):
            passes.append(int(w[np.argmin(np.abs(centre[w]))]))
    passes = sorted(set(passes))
    cleans = [p + lag // 2 for p in passes if p + lag // 2 < n]

    # 4. lossless stills straight from the source, same processing
    fdir = os.path.join(out_dir, "frames", key)
    os.makedirs(fdir, exist_ok=True)
    wanted = sorted(set(passes + cleans))
    labels = []
    for i, f in zip(wanted, read_frames(src, W, H, end_s, select=select_expr([w + start for w in wanted]))):
        fs, warped = process(f)
        img = cv2.LUT(warped, lut)
        if i in passes:
            k = passes.index(i)
            name = f"pass{k + 1:02d}_joint_f{i:05d}.png"
            ext = joint_extent(joint_pixels(fs, cfg["joint"], ref_gray_small, bmask), along, across, half_w)
            box = None
            if ext:
                (a0, a1), (c0, c1) = ext[2], ext[3]
                if cfg["joint"] != "covered_by_patches":
                    c0, c1 = -half_w, half_w       # a smeared joint spans the whole belt width
                cx, cy = M @ np.array([*geo["centre"], 1.0])   # belt centre in output coords
                box = [int(max(0, cx + a0)), int(max(0, cy + c0)),
                       int(min(Wout - 1, cx + a1)), int(min(Hout - 1, cy + c1))]
            labels.append(dict(file=f"frames/{key}/{name}", frame=i, source_frame=i + start, t_s=round(i / fps, 3), pass_no=k + 1,
                               label="joint", joint_state=cfg["joint"], joint_box_xyxy=box,
                               box_note="extent of the brown patches" if cfg["joint"] == "covered_by_patches"
                               else "extent of the change vs a clean belt (smeared joint and tape)"))
        else:
            name = f"clean_f{i:05d}.png"
            labels.append(dict(file=f"frames/{key}/{name}", frame=i, source_frame=i + start, t_s=round(i / fps, 3),
                               label="clean_belt", note="half a loop after a joint pass"))
        cv2.imwrite(os.path.join(fdir, name), img)

    # 5. before/after picture for one pass
    mid = passes[len(passes) // 2]
    f = next(read_frames(src, W, H, end_s, select=select_expr([mid + start])))
    _, warped = process(f)
    a = cv2.resize(f, (int(W * 540 / H), 540))
    b = cv2.resize(cv2.LUT(warped, lut), (int(Wout * 540 / Hout), 540))
    cv2.imwrite(os.path.join(out_dir, f"{key}_before_after.jpg"), np.hstack([a, np.zeros((540, 12, 3), np.uint8), b]),
                [cv2.IMWRITE_JPEG_QUALITY, 90])

    before, after = np.array(before), np.array(after)
    np.savez_compressed(os.path.join(out_dir, f"{key}_signals.npz"), joint_pixels=count, joint_centre_along_px=centre,
                        belt_level_before=before, belt_level_after=after)
    result = dict(
        source=dict(file=f"../below/{cfg['src']}", sha256=sha256(src), width=W, height=H, fps=round(fps, 3)),
        output=dict(file=f"{key}_belt.mp4", width=Wout, height=Hout, frames=n, fps=round(fps, 3),
                    duration_s=round(n / fps, 3),
                    orientation="belt horizontal, travelling left to right"),
        processing=dict(deflicker=cfg["deflicker"], flicker_model="per display column, per channel, vs temporal median",
                        gamma=round(gamma, 3), belt_level_in=round(belt_level, 1), margin_px=MARGIN_PX,
                        rotation_deg=round(float(np.degrees(np.arctan2(geo["direction"][1], geo["direction"][0]))), 3),
                        source_kept_s=[cfg["start_s"], cfg["end_s"]], metadata="all container metadata (incl. GPS) and audio removed",
                        codec="H.264 CRF 14, yuv420p; stills are lossless PNG from the source"),
        geometry=geo,
        measurements=dict(
            loop_period_s=round(period, 4),
            belt_speed_mm_s=round(BELT_LOOP_MM / period, 1),
            px_per_mm_estimate=cfg["px_per_mm_estimate"],
            px_per_mm_method="belt speed / template-matched joint shift per frame; NOT a ruler calibration",
            belt_width_mm_estimate=round(geo["width_px"] / cfg["px_per_mm_estimate"], 1),
            joint_passes=len(passes),
        ),
        flicker=dict(
            alias_20hz_pct_before=round(spectral_share(before, fps), 2),
            alias_20hz_pct_after=round(spectral_share(after, fps), 2),
            frame_to_frame_sd_pct_before=round(float(100 * np.std(np.diff(before)) / before.mean()), 2),
            frame_to_frame_sd_pct_after=round(float(100 * np.std(np.diff(after)) / after.mean()), 2),
            note="measured on the belt; 'after' is before the gamma so both are linear",
        ),
        joint_state=cfg["joint"],
        note=cfg["note"],
        frames=labels,
        frame_numbering="'frame' and 't_s' count from the start of the output video; 'source_frame' is the original clip's frame index",
    )
    print(f"[{key}] done in {time.time() - t0:.0f} s: {len(passes)} passes, flicker "
          f"{result['flicker']['alias_20hz_pct_before']}% -> {result['flicker']['alias_20hz_pct_after']}%")
    return result


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("clips", nargs="*", default=list(CLIPS))
    ap.add_argument("--out", default=HERE)
    ap.add_argument("--limit", type=int, default=None, help="process only the first N frames (testing)")
    ap.add_argument("--reuse-video", action="store_true",
                    help="keep an existing <clip>_belt.mp4 and its saved signals; redo pass detection and stills only")
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    for key in args.clips:
        res = process_clip(key, args.out, args.limit, args.reuse_video)
        with open(os.path.join(args.out, f"{key}_manifest.json"), "w") as fh:
            json.dump(res, fh, indent=2)
