#!/usr/bin/env python3
"""
============================================================================
PRAVAAH - overnight backlit joint recorder (bench experiment tool)
----------------------------------------------------------------------------
Records a stapled splice running to failure under a backlight, so the project
finally has a real degradation series ending in a real rupture. Nothing here
publishes to the gateway: with no ArUco tag there is no joint identity to
publish under, and inventing one is exactly what the gateway refuses to do.
This writes files.

Pass identity comes from the light itself: on a ONE-joint belt, a burst of
light through the belt is the joint crossing the strip. A rip elsewhere would
be logged as a pass too - that is still a real through-gap, just not the
splice, and the saved frame will show which.

WHAT IT WRITES (all under --out)
  light.csv     every frame: time, transmitted area (belt-width squares),
                light past the band's top/bottom edge (contamination check),
                band brightness (belt still there?)
  passes.csv    one row per pass: peak area, frames lit, period, saved frame
  events.csv    new record peak, elevated pass, alarm/rupture level, belt
                absent, passes stopped/resumed, camera lost/back
  frames/       peak frame every N passes, PNG at every new record peak, JPEG
                on elevated/alarm passes, a snapshot every M minutes, a burst
                when the belt disappears
  recorder.log  heartbeat every minute, and every event
  README.md     column definitions and the settings this run used

Times are ISO-8601 with the local offset (IST) plus epoch ms.

    python edge/overnight_recorder.py --belt-band 380:840 --hours 12 \
        --out ConveryBelt/overnight/2026-09-18
============================================================================
"""

import argparse
import csv
import os
import shutil
import signal
import sys
import time
from collections import deque
from datetime import datetime

import cv2
import numpy as np


def now_iso(t=None):
    return datetime.fromtimestamp(t if t is not None else time.time()).astimezone().isoformat(timespec="milliseconds")


def parse_band(text):
    try:
        top, bottom = (int(v) for v in text.split(":"))
    except ValueError:
        raise SystemExit(f"--belt-band must be TOP:BOTTOM in pixel rows, got {text!r}")
    if bottom - top < 20:
        raise SystemExit("--belt-band: bottom must be at least 20 rows below top")
    return top, bottom


def open_camera(index, width, height):
    cap = cv2.VideoCapture(index, cv2.CAP_AVFOUNDATION if sys.platform == "darwin" else 0)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, width)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, height)
    return cap


class Run:
    def __init__(self, args):
        self.a = args
        self.top, self.bot = args.belt_band
        self.W = self.bot - self.top
        os.makedirs(os.path.join(args.out, "frames"), exist_ok=True)
        self.log = open(os.path.join(args.out, "recorder.log"), "a", buffering=1)
        self.light = self._csv("light.csv", ["iso", "epoch_ms", "area_w2", "area_frame_w2", "edge_top_frac", "edge_bot_frac", "band_mean", "n_sat_groups", "n_dim_groups", "in_pass"])
        self.band_mean_hist = deque(maxlen=1800)   # ~1 min: the belt's normal brightness
        self.passes = self._csv("passes.csv", ["n", "iso_start", "epoch_ms_start", "iso_peak", "epoch_ms_peak",
                                                "peak_area_frame_w2", "frames_lit", "period_s", "n_sat_groups_max",
                                                "seam1_x", "seam1_area_w2", "seam1_continuity", "seam1_width_px",
                                                "seam2_x", "seam2_area_w2", "seam2_continuity", "seam2_width_px",
                                                "dim_x", "dim_area_w2", "dim_continuity", "dim_width_px", "frame_file"])
        self.events = self._csv("events.csv", ["iso", "epoch_ms", "event", "value", "detail", "frame_file"])
        self.stop = False
        self.n_pass = 0
        self.last_pass_t = None
        self.periods = deque(maxlen=50)
        self.recent_peaks = deque(maxlen=200)
        self.record_peak = 0.0
        self.second_record = 0.0
        self.second_seen = self.second_continuous = self.second_alarmed = self.rupture_flagged = False
        self.cand = None                 # current candidate peak (a pass in progress)
        self.hist = deque(maxlen=300)    # ~10 s of frame area, for the rolling floor
        self.recent = deque(maxlen=40)   # ~1.3 s of (t, sat_groups, dim_groups) around a peak
        self.rolling_floor = 0.0
        self.stopped_flagged = False
        self.absent_since = None
        self.absent_flagged = False
        self.last_snapshot = 0.0
        self.last_heartbeat = time.time()
        self.frames = 0
        self.hb_frames = 0
        self.cam_lost = False

    def _csv(self, name, header):
        path = os.path.join(self.a.out, name)
        new = not os.path.exists(path) or os.path.getsize(path) == 0
        f = open(path, "a", newline="", buffering=1)
        w = csv.writer(f)
        if new:
            w.writerow(header)
        return w

    def say(self, msg):
        line = f"{now_iso()}  {msg}"
        print(line, flush=True)
        self.log.write(line + "\n")

    def event(self, name, value, detail="", frame=None, png=False, t=None):
        t = t if t is not None else time.time()
        fname = ""
        if frame is not None:
            fname = self.save(frame, f"{name}_{self.n_pass:05d}", png)
        self.events.writerow([now_iso(t), int(t * 1000), name, f"{value:.5f}" if isinstance(value, float) else value, detail, fname])
        self.say(f"EVENT {name} value={value} {detail} {fname}")
        return fname

    def save(self, frame, stem, png=False):
        name = f"{stem}_{datetime.now().strftime('%Y%m%d-%H%M%S')}.{'png' if png else 'jpg'}"
        path = os.path.join(self.a.out, "frames", name)
        if png:
            cv2.imwrite(path, frame, [cv2.IMWRITE_PNG_COMPRESSION, 3])
        else:
            cv2.imwrite(path, frame, [cv2.IMWRITE_JPEG_QUALITY, 88])
        return name

    # ---------------------------------------------------------------- frame
    @staticmethod
    def groups(mask, min_px=30, merge=15, exclude=()):
        """Column groups of lit pixels -> [(x0, x1, area_px, continuity, width_med, rows_spanned)].

        continuity = rows lit / rows spanned. A through-gap is a continuous bar
        (1.0); a sound stapled seam is a chain of pinpoints (~0.1). Measured on
        the 2026-09-18 rupture, same frame, two seams: 1.00 vs 0.12.
        """
        cols = mask.sum(axis=0)
        out, on, s = [], False, 0
        for x, c in enumerate(cols):
            if c > 0 and not on:
                on, s = True, x
            elif c == 0 and on:
                on = False
                if out and s - out[-1][1] <= merge:
                    out[-1] = (out[-1][0], x)
                else:
                    out.append((s, x))
        if on:
            out.append((s, len(cols)))
        res = []
        for x0, x1 in out:
            # Drop any group whose span touches an excluded span: the open
            # seam's bloom at the dim level is one wide group that CONTAINS
            # the saturated bar, so a centre-distance test lets it through.
            if any(x0 - 40 <= ex1 and x1 + 40 >= ex0 for ex0, ex1 in exclude):
                continue
            sub = mask[:, x0:x1]
            n = int(sub.sum())
            if n < min_px:
                continue
            rows = np.where(sub.any(axis=1))[0]
            extent = rows.max() - rows.min() + 1
            widths = []
            for r in rows:
                d = np.diff(np.concatenate(([0], sub[r].astype(np.int8), [0])))
                widths.append(int((np.where(d == -1)[0] - np.where(d == 1)[0]).max()))
            res.append((int(x0), int(x1), n, len(rows) / extent, float(np.median(widths)), int(extent)))
        return res

    def measure(self, frame):
        a = self.a
        H = frame.shape[0]
        V = frame[self.top:self.bot, :, :].max(axis=2)
        area = float((V > a.gap_bright).sum()) / float(self.W * self.W)
        et = frame[max(0, self.top - 20):self.top, :, :].max(axis=2)
        eb = frame[self.bot:min(H, self.bot + 50), :, :].max(axis=2)
        edge_top = float((et > a.gap_bright).mean()) if et.size else 0.0
        edge_bot = float((eb > a.gap_bright).mean()) if eb.size else 0.0
        band_mean = float(V.mean())
        # Whole frame below the strip: a ruptured belt SAGS, and the light then
        # falls outside any band chosen for the running belt. On 2026-09-18 the
        # actual rupture read 0.0015 in the band and 0.020 over the frame.
        Vf = frame[a.strip_rows:, :, :].max(axis=2)
        sat = Vf > a.gap_bright
        area_frame = float(sat.sum()) / float(self.W * self.W)
        # Per-seam: saturated groups are open gaps; dim groups away from them
        # are intact seams (pinpoints through staple holes). The ruptured bar
        # blooms ~400 px sideways at the dim level, hence the exclusion.
        # Saturated groups within --seam-sep-px of each other are one seam:
        # the moving open bar throws off saturated fragments a few px away,
        # and on 2026-09-18 one such fragment took the seam1 slot and fired
        # every second-seam event falsely. The two real seams are ~150 px apart.
        sat_groups = self.groups(sat, merge=a.seam_sep)
        dim_groups = self.groups(Vf > a.dim_level, min_px=15,
                                 exclude=[(g[0] - a.seam_sep, g[1] + a.seam_sep) for g in sat_groups])
        return area, area_frame, edge_top, edge_bot, band_mean, sat_groups, dim_groups

    def on_frame(self, frame, t):
        a = self.a
        area, area_frame, edge_top, edge_bot, band_mean, sat_groups, dim_groups = self.measure(frame)
        # ---- pass detection by PEAK, not by threshold. A ruptured joint is a
        # wide gap and passes light at many angles, so it stays lit for most of
        # a lap: on 2026-09-18 the median frame area was 0.0023 with peaks of
        # 0.075 and the first "lit" pass never closed. A pass is a local
        # maximum of the frame area that stands --pass-thr above the rolling
        # floor (20th percentile of the last ~10 s) and is not bettered for
        # --peak-hold-s afterwards. One peak per lap.
        self.hist.append(area_frame)
        floor = float(np.percentile(self.hist, 20)) if len(self.hist) >= 60 else 0.0
        self.rolling_floor = floor
        self.recent.append((t, sat_groups, dim_groups))
        lit = area_frame > floor + a.pass_thr
        self.light.writerow([now_iso(t), int(t * 1000), f"{area:.6f}", f"{area_frame:.6f}", f"{edge_top:.4f}",
                             f"{edge_bot:.4f}", f"{band_mean:.1f}", len(sat_groups), len(dim_groups), int(lit)])
        c = self.cand
        if c is not None and t - c["t"] >= a.peak_hold:
            self.emit_pass(c, t)
            self.cand = c = None
        if lit and (c is None or area_frame > c["area"]):
            self.cand = {"t": t, "area": area_frame, "frame": frame.copy(), "sat": sat_groups,
                         "dim": dim_groups, "floor": floor, "start": c["start"] if c else t}

        # ---- geometry change: the belt's brightness in the band is steady
        # while it runs; a sag, a drop or a lighting change shifts it.
        if len(self.band_mean_hist) == self.band_mean_hist.maxlen:
            ref = float(np.median(self.band_mean_hist))
            if ref > 0 and abs(band_mean - ref) / ref > a.geometry_change and not getattr(self, "geom_flagged", False):
                self.geom_flagged = True
                self.event("belt_geometry_changed", band_mean, f"band mean {band_mean:.0f} vs last-minute median {ref:.0f}; frame area {area_frame:.4f}", frame, png=True, t=t)
            elif ref > 0 and abs(band_mean - ref) / ref <= a.geometry_change * 0.5:
                self.geom_flagged = False
        self.band_mean_hist.append(band_mean)

        # ---- belt gone? the strip becomes directly visible: band goes bright
        if band_mean > a.absent_mean or area_frame > 0.5:
            if self.absent_since is None:
                self.absent_since = t
            elif not self.absent_flagged and t - self.absent_since > 3.0:
                self.absent_flagged = True
                self.event("belt_absent_or_parted", band_mean, f"band mean {band_mean:.0f} > {a.absent_mean} for 3 s; frame area {area_frame:.4f}", frame, png=True, t=t)
                for i in range(4):
                    ok, f2 = self.cap.read()
                    if ok:
                        self.save(f2, f"belt_absent_burst{i}", png=True)
        else:
            if self.absent_flagged:
                self.event("belt_back_in_view", band_mean, "", t=t)
            self.absent_since, self.absent_flagged = None, False

        # ---- passes stopped? (belt stopped, or parted and no longer crossing)
        if self.last_pass_t is not None and len(self.periods) >= 5 and self.cand is None:
            med = float(np.median(self.periods))
            if t - self.last_pass_t > 4 * med and not self.stopped_flagged:
                self.stopped_flagged = True
                self.event("passes_stopped", t - self.last_pass_t, f"no pass for {t - self.last_pass_t:.1f} s, median period {med:.2f} s", frame, t=t)

        # ---- periodic snapshot for drift, and heartbeat
        if t - self.last_snapshot > a.snapshot_min * 60:
            self.last_snapshot = t
            self.save(frame, "snapshot")
        if t - self.last_heartbeat > 60:
            fps = self.hb_frames / (t - self.last_heartbeat)
            self.last_heartbeat, self.hb_frames = t, 0
            free = shutil.disk_usage(a.out).free / 1e9
            floor = self.rolling_floor
            self.say(f"heartbeat frames={self.frames} fps={fps:.1f} passes={self.n_pass} "
                     f"last_peak={self.recent_peaks[-1] if self.recent_peaks else float('nan'):.4f} "
                     f"record={self.record_peak:.4f} second_seam_record={self.second_record:.4f} "
                     f"floor={floor:.5f} period={np.median(self.periods) if self.periods else float('nan'):.2f}s "
                     f"disk_free={free:.1f}GB")
            if floor == floor and floor > a.floor_warn:
                self.say(f"WARNING backlit floor {floor:.4f} > {a.floor_warn}: light with no joint in view "
                         f"(strip past a belt edge, or a front light) - readings inflated")
            if self.n_pass == 0 and self.frames > 1500:
                self.say("WARNING no pass seen yet: LED off, belt stopped, or --belt-band wrong. "
                         "On 2026-09-18 the LED being switched off produced exactly this.")

    def emit_pass(self, c, t):
        """One lap's pass: the peak frame plus the group stats seen within
        +/- --window-s of it."""
        a = self.a
        self.n_pass += 1
        t_peak, peak = c["t"], c["area"]
        period = (t_peak - self.last_pass_t) if self.last_pass_t is not None else float("nan")
        if period == period:
            self.periods.append(period)
        self.last_pass_t = t_peak
        if self.stopped_flagged:
            self.stopped_flagged = False
            self.event("passes_resumed", period, "", t=t)

        win = [r for r in self.recent if abs(r[0] - t_peak) <= a.window_s]
        nsat_max = max([len(r[1]) for r in win] + [len(c["sat"])])
        # seam1 = the LARGEST saturated group in the peak frame (the open
        # joint). seam2 = the largest other group, in any window frame, whose
        # centre is at least --seam-sep-px away from seam1 - fragments and
        # bloom of the bar sit closer than that, the other joint does not.
        # Judged WITHIN each frame: the belt moves ~12 px per frame, so the
        # bar in a frame 0.4 s from the peak sits >110 px from its own
        # peak-frame position and would count as a second seam otherwise.
        cx = lambda g: (g[0] + g[1]) / 2
        def split(sg):
            if not sg:
                return None, []
            big = max(sg, key=lambda g: g[2])
            return big, [g for g in sg if abs(cx(g) - cx(big)) >= a.seam_sep]
        g1, _ = split(c["sat"])
        others, dims = [], []
        for _, sg, dg in win:
            big, rest = split(sg)
            others += rest
            dims += [g for g in dg if big is None or abs(cx(g) - cx(big)) >= a.seam_sep]
        g2 = max(others, key=lambda g: g[2]) if others else None
        # Bloom of the open bar at the dim level is huge (0.1 W2); pinpoints
        # through an intact seam are ~0.001. Anything larger than the alarm
        # level at the dim level is not a pinpoint chain - and an opening seam
        # that big has saturated pixels and is seam2 by then.
        dims = [g for g in dims if g[2] <= a.alarm_level * W2]
        dim = max(dims, key=lambda g: g[2]) if dims else None
        self.pass_peak_frame = c["frame"]
        self.pass_second_frame = c["frame"]
        self.pass_start, self.pass_peak_t, self.pass_frames, self.pass_nsat = c["start"], t_peak, len(win), nsat_max
        W2 = float(self.W * self.W)
        fmt = lambda g: (f"{(g[0] + g[1]) / 2:.0f}", f"{g[2] / W2:.5f}", f"{g[3]:.2f}", f"{g[4]:.0f}") if g else ("", "", "", "")
        fname = ""

        # ---- the second seam: the one this night is about. It is "seam 2" by
        # x order whenever two saturated groups are in the same frame.
        # Size-gated: a 76 px speck with continuity 1.0 fired "continuous"
        # in testing. A bar spans the belt; require rows too.
        if g2 is not None and g2[2] >= a.second_min_px:
            a2, c2, ext2 = g2[2] / W2, g2[3], g2[5]
            self.second_record = max(self.second_record, a2)
            if a2 >= a.alarm_level and not self.second_alarmed:
                self.second_alarmed = True
                fname = self.event("second_seam_alarm", a2, f"second saturated seam area >= {a.alarm_level}, continuity {c2:.2f}, spans {ext2} rows", self.pass_second_frame, png=True, t=t)
            elif c2 >= 0.8 and ext2 >= 0.25 * self.W and not self.second_continuous:
                self.second_continuous = True
                fname = self.event("second_seam_continuous", c2, f"second saturated seam continuity >= 0.8 over {ext2} rows, area {a2:.5f}", self.pass_second_frame, png=True, t=t)
            elif not self.second_seen:
                self.second_seen = True
                fname = self.event("second_seam_saturated", a2, f"a second saturated group appeared: continuity {c2:.2f}, width {g2[4]:.0f} px, {ext2} rows", self.pass_second_frame, png=True, t=t)

        # ---- whole-pass save policy: routine every N; PNG on a new record;
        # JPEG when elevated or at alarm levels
        median_recent = float(np.median(self.recent_peaks)) if len(self.recent_peaks) >= 20 else None
        if not fname:
            if peak >= a.rupture_level and not self.rupture_flagged:
                self.rupture_flagged = True
                fname = self.event("rupture_level", peak, f">= {a.rupture_level}", self.pass_peak_frame, png=True, t=t)
            elif peak > max(self.record_peak * 1.2, a.min_record):
                fname = self.event("new_record_peak", peak, f"previous {self.record_peak:.4f}", self.pass_peak_frame, png=True, t=t)
            elif median_recent is not None and peak > 2 * median_recent and peak > a.min_record:
                fname = self.event("elevated_pass", peak, f"2x median of last {len(self.recent_peaks)} = {median_recent:.4f}", self.pass_peak_frame, t=t)
            elif self.n_pass % a.every_n_passes == 0:
                fname = self.save(self.pass_peak_frame, f"pass{self.n_pass:05d}")
        self.record_peak = max(self.record_peak, peak)
        self.recent_peaks.append(peak)
        self.passes.writerow([self.n_pass, now_iso(self.pass_start), int(self.pass_start * 1000),
                              now_iso(self.pass_peak_t), int(self.pass_peak_t * 1000),
                              f"{peak:.6f}", self.pass_frames, f"{period:.3f}" if period == period else "",
                              self.pass_nsat, *fmt(g1), *fmt(g2), *fmt(dim), fname])
        self.pass_peak_frame = None
        self.pass_second_frame = None

    # ----------------------------------------------------------------- main
    def run(self):
        a = self.a
        self.cap = open_camera(a.camera, a.width, a.height)
        self.say(f"recorder up: camera {a.camera} {a.width}x{a.height}, band {self.top}:{self.bot} (W={self.W}px), "
                 f"bright>{a.gap_bright}, pass_thr {a.pass_thr}, alarm {a.alarm_level}, rupture {a.rupture_level}, "
                 f"hours {a.hours}, out {a.out}")
        for _ in range(30):
            self.cap.read()
        t_end = time.time() + a.hours * 3600
        fails = 0
        while not self.stop and time.time() < t_end:
            ok, frame = self.cap.read()
            t = time.time()
            if not ok:
                fails += 1
                if fails == 30 and not self.cam_lost:
                    self.cam_lost = True
                    self.event("camera_lost", fails, "30 consecutive failed reads; reopening every 5 s", t=t)
                if fails >= 30:
                    self.cap.release()
                    time.sleep(5)
                    self.cap = open_camera(a.camera, a.width, a.height)
                    fails = 0 if self.cap.isOpened() else 30
                else:
                    time.sleep(0.05)
                continue
            if self.cam_lost:
                self.cam_lost = False
                self.event("camera_back", 0, "", t=t)
            fails = 0
            self.frames += 1
            self.hb_frames += 1
            try:
                self.on_frame(frame, t)
            except Exception as e:  # one bad frame must not end the night
                self.say(f"ERROR on frame {self.frames}: {e!r}")
        if self.cand is not None:
            self.emit_pass(self.cand, time.time())
        self.say(f"recorder stopping: frames={self.frames} passes={self.n_pass} record_peak={self.record_peak:.4f}")
        self.cap.release()


def write_readme(args):
    top, bot = args.belt_band
    with open(os.path.join(args.out, "README.md"), "a") as f:
        f.write(f"""# Overnight backlit joint recording — started {now_iso()}

Settings: camera {args.camera} {args.width}x{args.height}, belt band rows {top}:{bot}
(W = {bot - top} px), lit pixel = brightest channel > {args.gap_bright}, pass threshold
{args.pass_thr} W², alarm level {args.alarm_level} W² (= config seamOpenAreaLimit at the
time), rupture level {args.rupture_level} W², routine frame every {args.every_n_passes}
passes, snapshot every {args.snapshot_min} min, planned {args.hours} h.

`area_w2` = lit pixels in the band / W². Belt-width SQUARES, not bounded by 1.
A pass is a LOCAL MAXIMUM of `area_frame_w2` at least {args.peak_hold} s from the next, standing
{args.pass_thr} above the rolling floor (20th percentile of the last ~10 s) - not a lit/unlit
threshold, because the open joint keeps light in view for most of every lap. The last column
of light.csv is `lit` (above floor + threshold), not in-pass.
`area_frame_w2` = lit pixels in the WHOLE frame below row {args.strip_rows} (where the strip
itself shows) / W². Survives the belt moving: a ruptured belt sags and its light leaves the
band. When the two disagree, trust the frame value and look at the saved image.

This belt has TWO stapled seams ~16 mm apart that cross the strip together, so one "pass"
holds both. `passes.csv` splits them: saturated column groups in x order are `seam1`
(lower x) and `seam2` (higher x), each with area, continuity (rows lit / rows spanned; a
through-gap is ~1.0, pinpoints through staple holes ~0.1) and median run width. `dim_*` is
the brightest group at the dim level (> {args.dim_level}) away from any saturated group -
the intact seam's pinpoints - UNRELIABLE next to a bright open bar at speed: the bar's
bloom competes with them and smear dims them. The intact joint's actual opening is caught
by `seam2` regardless. At the start of this run seam1 is the already-open joint and
seam2 does not exist; events `second_seam_saturated` / `second_seam_continuous` /
`second_seam_alarm` mark the other joint opening.
`edge_top_frac` / `edge_bot_frac` = fraction of lit pixels in 20 rows above / 50 rows
below the band: light AROUND the belt (strip overhang, tracking drift), not through it.
If these rise with a pass, the pass peak is contaminated. `band_mean` = mean brightness
of the band; the belt reads ~50, the bare strip far more.

Pass identity is the light itself (one-joint belt, no ArUco tag). A rip elsewhere
would also be logged as a pass; the frame shows which.

Belt width is an ASSUMED 62 mm (never measured with calipers); it does not enter
`area_w2`, which is dimensionless.
""")


def main():
    p = argparse.ArgumentParser(description="PRAVAAH overnight backlit joint recorder")
    p.add_argument("--camera", type=int, default=0)
    p.add_argument("--width", type=int, default=1920)
    p.add_argument("--height", type=int, default=1080)
    p.add_argument("--belt-band", required=True, help="TOP:BOTTOM pixel rows, inset from both belt edges")
    p.add_argument("--out", required=True)
    p.add_argument("--hours", type=float, default=12.0)
    p.add_argument("--gap-bright", type=int, default=240)
    p.add_argument("--pass-thr", type=float, default=0.0006, help="frame area ABOVE THE ROLLING FLOOR that can be a pass peak")
    p.add_argument("--peak-hold-s", dest="peak_hold", type=float, default=2.0, help="a peak is a pass once nothing larger follows for this long; must exceed half a lap but stay under a lap (2.8 s lap -> 2.0)")
    p.add_argument("--seam-sep-px", dest="seam_sep", type=int, default=110, help="saturated groups closer than this are one seam; a second seam must be at least this far from the first")
    p.add_argument("--window-s", dest="window_s", type=float, default=0.4, help="seconds either side of the peak that contribute per-seam stats")
    p.add_argument("--alarm-level", type=float, default=0.02)
    p.add_argument("--rupture-level", type=float, default=0.1)
    p.add_argument("--min-record", type=float, default=0.003, help="ignore record/elevated logic below this (noise)")
    p.add_argument("--every-n-passes", type=int, default=50)
    p.add_argument("--snapshot-min", type=float, default=10)
    p.add_argument("--absent-mean", type=float, default=140, help="band mean brightness above which the belt is taken to be gone")
    p.add_argument("--floor-warn", type=float, default=0.001)
    p.add_argument("--strip-rows", type=int, default=130, help="rows at the top where the LED strip itself is visible; excluded from area_frame_w2")
    p.add_argument("--geometry-change", type=float, default=0.3, help="fractional change in band brightness vs the last minute that flags a belt move")
    p.add_argument("--dim-level", type=int, default=110, help="brightest-channel level that counts as a pinpoint through an INTACT seam (belt reads ~28; pinpoints smear dimmer at speed)")
    p.add_argument("--second-min-px", type=int, default=300, help="saturated pixels before a second seam group counts as seen (specks off the open bar reach ~80)")
    args = p.parse_args()
    args.belt_band = parse_band(args.belt_band)
    os.makedirs(args.out, exist_ok=True)
    write_readme(args)
    run = Run(args)

    def on_signal(sig, _):
        run.say(f"signal {sig}: stopping after this frame")
        run.stop = True
    signal.signal(signal.SIGINT, on_signal)
    signal.signal(signal.SIGTERM, on_signal)
    run.run()


if __name__ == "__main__":
    main()
