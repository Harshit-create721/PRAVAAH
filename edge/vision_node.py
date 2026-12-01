#!/usr/bin/env python3
"""
============================================================================
BeltGuard Edge - vision node
SIH26008 / conveyor belt joint rupture prediction
----------------------------------------------------------------------------
Runs on the laptop/mini-PC beside the conveyor. Watches a fixed camera, finds
the joint fiducial as it passes, and publishes per-passage measurements to the
same MQTT contract the ESP32 uses.

WHAT IT MEASURES (and only publishes when it actually measured it):
  belt_offset      lateral displacement of the belt edge, mm
  crack_length     longest dark linear feature inside the joint window, mm
  opening          widest gap across the splice line, mm
  seam_open_area   open area across the belt band, in belt-width squares.
                   Dimensionless, so it is published even without a mm scale.
                   Front-lit: near-black pixels. --backlit (an LED behind the
                   belt): pixels lit THROUGH the belt - a far cleaner signal
  image_quality    Laplacian focus score, normalised - the dashboard uses this
                   to decide whether to trust the frame at all

WHAT IT DOES NOT DO: it does not guess. If the fiducial is not found in a
frame, nothing is published for that frame. If focus is below --min-focus the
frame is dropped and counted. A missing measurement shows as NO SIGNAL on the
dashboard, which is the truth; a zero would be a lie.

CALIBRATION IS MANDATORY for millimetre figures. Put a ruler in the belt plane,
run with --calibrate, and set --mm-per-px, or supply a measured --marker-mm.
Without either scale, millimetre measurements are omitted; the live preview
still runs, but it is not a crack verdict.

    pip install -r requirements.txt
    python vision_node.py --calibrate
    python vision_node.py --camera 0 --mm-per-px 0.42 --belt-band 406:1019

Marker: print an ArUco 4x4_50 tag, laminate it, and bond it to the belt with
belt-repair adhesive OUTSIDE the load-carrying area and clear of the splice
itself, per the safety section of the blueprint. The tag id IS the joint id.
============================================================================
"""

import argparse
import json
import os
import time
from collections import deque
from datetime import datetime

import cv2
import numpy as np
import paho.mqtt.client as mqtt

# ----------------------------------------------------------------- defaults

SITE = os.environ.get("BELTGUARD_SITE", "factory")
CONVEYOR = os.environ.get("BELTGUARD_CONVEYOR", "CV-01")
NODE = os.environ.get("BELTGUARD_NODE", "vision-01")
BROKER = os.environ.get("BELTGUARD_BROKER", "127.0.0.1")
BROKER_PORT = int(os.environ.get("BELTGUARD_BROKER_PORT", "1883"))

# Laplacian variance below this is too blurred to measure. Set per rig with
# --min-focus. Measured 2026-09-18: sharp 1080p frames of this dark green belt
# score 10-20, and the earlier default of 60 dropped every single one. It is
# scored on the belt band, not the whole frame, so a bright ceiling or a
# ceiling fan in shot cannot inflate or sink it.
DEFAULT_MIN_FOCUS = 8.0
# Gray level below which a pixel counts as a through-gap when the belt is
# front-lit. Absolute on purpose; see seam_open_area().
DEFAULT_GAP_BLACK = 70
# With --backlit, the level ABOVE which a pixel counts as light coming through
# the belt. Saturation, on purpose: the LED seen through a gap clips the
# sensor. A front light CAN clip it too - on the 2026-09-18 front-lit frames
# glare on the glossy belt saturated 0.05-0.09 W^2, four times the alarm
# limit - so any front light must be dim enough that the belt never
# saturates. The node measures that floor itself and warns; see run().
DEFAULT_GAP_BRIGHT = 240
MIN_MARKER_GAP_S = 1.0  # ignore re-detections of the same passage
EVIDENCE_DIR = os.path.join(os.path.dirname(__file__), "..", "data", "evidence")


# --------------------------------------------------------------- measuring

def focus_score(gray):
    """Laplacian variance. Higher is sharper. Used as a hard gate, not a guess."""
    return float(cv2.Laplacian(gray, cv2.CV_64F).var())


def find_belt_edges(gray, search=None):
    """
    Return (top_y, bottom_y) of the belt edges in pixel rows, or None.

    Assumes the belt runs left-to-right across the frame with the background
    darker or lighter than the belt. Column-wise gradient energy gives the two
    strongest horizontal boundaries.

    `search` = (y0, y1) confines the search to rows near a configured belt
    band. Unconfined, the strongest boundaries in a real mount were the frame
    rail above the belt and the pulley below it - off by 244 and 606 px on the
    2026-09-18 repaired-joint frames - so an unconfined result is only a guess.
    """
    blur = cv2.GaussianBlur(gray, (5, 5), 0)
    sobel_y = np.abs(cv2.Sobel(blur, cv2.CV_64F, 0, 1, ksize=3))
    row_energy = sobel_y.sum(axis=1)
    if search is not None:
        y0, y1 = max(0, int(search[0])), min(len(row_energy), int(search[1]))
        kept = np.zeros_like(row_energy)
        kept[y0:y1] = row_energy[y0:y1]
        row_energy = kept
        min_sep = (y1 - y0) * 0.5
    else:
        min_sep = gray.shape[0] * 0.2
    if row_energy.max() < 1e-6:
        return None
    # Two strongest rows, far enough apart to be opposite edges.
    order = np.argsort(row_energy)[::-1]
    top = int(order[0])
    for cand in order[1:]:
        if abs(int(cand) - top) > min_sep:
            bottom = int(cand)
            return (min(top, bottom), max(top, bottom))
    return None


def crack_metrics(roi_gray, mm_per_px):
    """
    Longest dark linear feature and the widest gap inside the joint window.

    Returns (crack_len, opening, confidence) or (None, None, 0.0) when nothing
    measurable is present. A clean splice legitimately returns 0.0 length with
    high confidence - that is a measurement, not a missing value.
    """
    if roi_gray.size == 0:
        return None, None, 0.0

    norm = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(roi_gray)
    # Cracks and openings are darker than surrounding rubber.
    thr = cv2.adaptiveThreshold(norm, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
                                cv2.THRESH_BINARY_INV, 31, 8)
    thr = cv2.morphologyEx(thr, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    thr = cv2.morphologyEx(thr, cv2.MORPH_CLOSE, np.ones((3, 7), np.uint8))

    contours, _ = cv2.findContours(thr, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return 0.0, 0.0, 0.9

    best_len = 0.0
    best_open = 0.0
    for c in contours:
        if cv2.contourArea(c) < 12:
            continue
        (_, _), (w, h), _ = cv2.minAreaRect(c)
        long_side, short_side = max(w, h), min(w, h)
        if long_side < 6:
            continue
        # A crack is long and thin. A blob is not a crack.
        if short_side > 0 and long_side / max(short_side, 1e-6) < 2.5:
            continue
        best_len = max(best_len, long_side)
        best_open = max(best_open, short_side)

    conf = 0.85 if best_len > 0 else 0.9
    return best_len * mm_per_px, best_open * mm_per_px, conf


def seam_open_area(gray, top, bottom, black, bright_frame=None, bright=DEFAULT_GAP_BRIGHT):
    """
    Open area across the belt band, in units of belt-width SQUARES.

    Front-lit (bright_frame is None): near-black pixels, as described below.

    Backlit (bright_frame is the BGR frame): pixels whose brightest colour
    channel exceeds `bright`. Only light passing THROUGH the belt can do that,
    so a sound joint reads near zero and the shadow floor of the front-lit
    method disappears. The brightest channel is used so the LED colour does
    not matter. No column filter here: the lit seam columns are exactly the
    ones a brightness filter would throw away, so the mount must frame the
    band on belt alone - which --belt-band already demands.

    Near-black, front-lit version:

    No seam localisation, on purpose. Locating the seam on a motion-smeared
    frame proved unreliable - half the damaged running frames found nothing -
    while counting every near-black pixel across the band separated a damaged
    splice from the same splice repaired by x2.55 with no overlap
    (ConveryBelt/images/staple-joint, 2026-09-18). The threshold is ABSOLUTE
    because a through-gap is near-black whatever the lighting; shadows are
    mid-dark and defeat any threshold relative to belt brightness. Columns
    whose brightness is far from the band median are frame, pulley or
    background rather than belt, and are excluded.

    The result carries a floor from shadow and dirt along the visible band, so
    the limit in config.js is per mount: re-measure a sound joint if the
    camera moves. Returns None when there is too little belt to judge.
    """
    width = bottom - top
    if width < 20:
        return None
    if bright_frame is not None:
        lit = bright_frame[top:bottom, :, :].max(axis=2) > bright
        return float(lit.sum()) / float(width * width)
    band = gray[top:bottom, :].astype(np.float32)
    median = float(np.median(band))
    if median <= 0:
        return None
    col_mean = band.mean(axis=0)
    cols = np.where((col_mean > 0.6 * median) & (col_mean < 1.6 * median))[0]
    if len(cols) < width:          # less than one belt-width of belt in view
        return None
    dark = band[:, cols] < black
    return float(dark.sum()) / float(width * width)


def parse_band(text):
    """'TOP:BOTTOM' pixel rows -> (top, bottom), or None when not given."""
    if text is None:
        return None
    try:
        top, bottom = (int(v) for v in text.split(":"))
    except ValueError:
        raise SystemExit(f"--belt-band must be TOP:BOTTOM in pixel rows, got {text!r}")
    if bottom - top < 20:
        raise SystemExit("--belt-band: bottom must be at least 20 rows below top")
    return (top, bottom)


# ------------------------------------------------------------------- runner

def run(args):
    cap = cv2.VideoCapture(args.camera, cv2.CAP_DSHOW if os.name == "nt" else 0)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, args.width)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, args.height)
    # Short exposure freezes the belt. Motion blur is the single biggest cause
    # of a fabricated-looking crack measurement.
    cap.set(cv2.CAP_PROP_EXPOSURE, args.exposure)
    if not cap.isOpened():
        raise SystemExit(f"camera {args.camera} did not open")

    aruco_dict = cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_4X4_50)
    detector = cv2.aruco.ArucoDetector(aruco_dict, cv2.aruco.DetectorParameters())

    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"{NODE}-{os.getpid()}")
    status_topic = f"beltguard/{SITE}/{CONVEYOR}/node/{NODE}/status"
    client.will_set(status_topic, json.dumps({"online": False}), qos=1, retain=True)
    client.connect(args.broker, args.port, 30)
    client.loop_start()
    online_status = json.dumps({
        "online": True, "node": NODE, "firmware": "vision_node.py 0.3.0",
    })
    client.publish(status_topic, online_status, qos=1, retain=True)

    vision_topic = f"beltguard/{SITE}/{CONVEYOR}/vision"
    preview_topic = f"beltguard/{SITE}/{CONVEYOR}/camera/frame"
    os.makedirs(EVIDENCE_DIR, exist_ok=True)

    last_seen = {}
    lap = {}
    dropped_blur = 0
    frames = 0
    next_preview = 0.0
    next_status = 0.0
    # Backlit passes wait here until their window closes; see below.
    pending = []
    # Backlit floor: transmitted-area readings from frames with no pass open.
    # Light reaching the sensor with no joint in view cannot be a gap - it is
    # the strip showing past a belt edge, or a front light saturating the belt
    # - and it inflates every pass. The median over ~30 s ignores the brief
    # flashes of real seam light and keeps only what is always there.
    floor = deque(maxlen=900)
    FLOOR_WARN = 0.001   # a tenth of the sound bench joint's own per-pass peak

    def finish_pass(p):
        """Write the evidence frame, publish, log. One place for both modes."""
        payload = p["payload"]
        if p["area"] is not None and p["area"] >= 0:
            payload["seam_open_area"] = round(p["area"], 4)
        stamp = datetime.fromtimestamp(p["frame_ts"]).strftime("%Y%m%d-%H%M%S")
        name = f"{p['joint_id']}_{stamp}.jpg"
        cv2.imwrite(os.path.join(EVIDENCE_DIR, name),
                    p["frame"], [cv2.IMWRITE_JPEG_QUALITY, 82])
        payload["evidence_frame"] = f"/evidence/{name}"
        client.publish(vision_topic, json.dumps(payload), qos=0)
        print(f"  {p['joint_id']} lap {payload['lap']:>3}  "
              f"focus {p['focus']:6.1f}  "
              f"crack {payload.get('crack_length', '--')}  "
              f"seam {payload.get('seam_open_area', '--')}  "
              f"offset {payload.get('belt_offset', '--')}")

    print(f"vision node up. broker {args.broker}:{args.port}  topic {vision_topic}")
    if args.preview_fps:
        print(f"live preview {args.preview_fps:g} fps, {args.preview_width}px max width -> {preview_topic}")
    print(f"scale {args.mm_per_px} mm/px" if args.units == "mm"
          else "UNCALIBRATED - millimetre readings suppressed")
    if args.belt_band:
        print(f"belt band rows {args.belt_band[0]}-{args.belt_band[1]}"
              + (f", backlit: peak of pixels brighter than {args.gap_bright} over {args.pass_window:.1f} s per pass" if args.backlit
                 else f", front-lit: counting pixels darker than {args.gap_black}"))
    else:
        print("no --belt-band: seam_open_area SUPPRESSED. Read the belt's top and "
              "bottom rows off --calibrate and pass --belt-band TOP:BOTTOM.")

    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                time.sleep(0.05)
                continue
            frames += 1
            now = time.time()
            # Independent of marker/focus gating: a live camera image is useful
            # even while no joint passes. It carries no crack verdict. Publish
            # only a small, non-retained JPEG; evidence stays per-pass below.
            tick = time.monotonic()
            # Preview frames use their own binary topic, so they do not refresh
            # the gateway's node-status clock. Heartbeat on successful captures
            # even when no marker is visible or the focus gate rejects a pass.
            if tick >= next_status and client.is_connected():
                client.publish(status_topic, online_status, qos=0, retain=True)
                next_status = tick + 1.0
            if args.preview_fps and tick >= next_preview:
                next_preview = tick + 1.0 / args.preview_fps
                height, width = frame.shape[:2]
                preview = cv2.resize(frame, (args.preview_width, round(height * args.preview_width / width)),
                                     interpolation=cv2.INTER_AREA) if width > args.preview_width else frame
                encoded_ok, encoded = cv2.imencode(".jpg", preview,
                                                   [cv2.IMWRITE_JPEG_QUALITY, args.preview_quality])
                if encoded_ok and client.is_connected():
                    client.publish(preview_topic, encoded.tobytes(), qos=0, retain=False)
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)

            # Backlit passes publish the PEAK transmitted area over a short
            # window after the tag is seen, with the peak frame as evidence.
            # The seam only saturates for a frame or so, while it sits directly
            # between the strip and the lens, and that is usually NOT the frame
            # the tag was detected in: on the bench a sound joint peaked at
            # 0.005 W^2 for one frame and read 0 either side. A single-frame
            # reading would call a leaking joint sound. Runs before the focus
            # gate on purpose - a blurred frame still shows the light.
            if pending:
                area = seam_open_area(gray, args.belt_band[0], args.belt_band[1], args.gap_black,
                                      bright_frame=frame, bright=args.gap_bright)
                for p in pending:
                    if area is not None and area > p["area"]:
                        p["area"], p["frame"], p["frame_ts"] = area, frame.copy(), now
                for p in [p for p in pending if now >= p["until"]]:
                    pending.remove(p)
                    finish_pass(p)
            elif args.backlit and args.belt_band:
                floor.append(seam_open_area(gray, args.belt_band[0], args.belt_band[1], args.gap_black,
                                            bright_frame=frame, bright=args.gap_bright) or 0.0)

            # Belt band first: focus is judged on the belt alone. A configured
            # --belt-band wins, and confines the edge search so the frame rail
            # cannot pass for a belt edge.
            edges = find_belt_edges(gray, args.belt_search)
            auto = edges is not None and edges[1] - edges[0] > 20
            band = args.belt_band or (edges if auto else None)
            f = focus_score(gray[band[0]:band[1]] if band else gray)
            if f < args.min_focus:
                dropped_blur += 1
                continue

            corners, ids, _ = detector.detectMarkers(gray)
            if ids is None or len(ids) == 0:
                continue

            for c, marker_id in zip(corners, ids.flatten()):
                joint_id = f"J{int(marker_id):02d}"
                if now - last_seen.get(joint_id, 0) < MIN_MARKER_GAP_S:
                    continue
                last_seen[joint_id] = now
                lap[joint_id] = lap.get(joint_id, 0) + 1

                pts = c.reshape(4, 2)
                cx, cy = pts.mean(axis=0)
                marker_px = float(np.linalg.norm(pts[0] - pts[1]))

                payload = {
                    "ts": int(now * 1000),
                    "node": NODE,
                    "joint_id": joint_id,
                    "lap": lap[joint_id],
                    # 1.0 at five times the blur gate; the gate itself is per rig.
                    "image_quality": round(min(f / (5.0 * args.min_focus), 1.0), 3),
                }

                # Scale: prefer the marker's known physical size when given -
                # it is measured in THIS frame, so it survives camera drift.
                mm_per_px = args.mm_per_px
                if args.marker_mm and marker_px > 1:
                    mm_per_px = args.marker_mm / marker_px
                    payload["scale_source"] = "marker"
                elif args.units == "mm":
                    payload["scale_source"] = "fixed"

                # Lateral tracking: belt centre vs the frame's reference centre.
                if edges is not None:
                    belt_centre = (edges[0] + edges[1]) / 2.0
                    ref = args.reference_centre if args.reference_centre else gray.shape[0] / 2.0
                    if args.units == "mm":
                        payload["belt_offset"] = round((belt_centre - ref) * mm_per_px, 2)

                # Joint window: a band around the marker, along the belt.
                half_w = int(marker_px * args.window)
                x0, x1 = max(0, int(cx - half_w)), min(gray.shape[1], int(cx + half_w))
                y0, y1 = max(0, int(cy - half_w)), min(gray.shape[0], int(cy + half_w))
                roi = gray[y0:y1, x0:x1]

                crack, opening, conf = crack_metrics(roi, mm_per_px if args.units == "mm" else 1.0)
                if crack is not None and args.units == "mm":
                    payload["crack_length"] = round(crack, 2)
                    payload["opening"] = round(opening, 3)
                    payload["cv_confidence"] = round(conf, 2)

                # Seam open area needs the CONFIGURED band: the automatic edge
                # search was wrong by hundreds of px on some frames, and a
                # wrong band is a made-up number. Dimensionless, so it is
                # published with or without a mm calibration.
                pass_ = {"payload": payload, "joint_id": joint_id, "focus": f,
                         "frame": frame, "frame_ts": now, "area": None}
                if args.belt_band and args.backlit:
                    # Hold it open: the peak is taken over the window above.
                    # Starts at 0 with the tag frame, so a joint that never
                    # lights up publishes 0.0 with the tag as its evidence
                    # rather than an unlit black frame.
                    pass_.update(area=0.0, frame=frame.copy(), until=now + args.pass_window)
                    pending.append(pass_)
                    continue
                if args.belt_band:
                    pass_["area"] = seam_open_area(gray, args.belt_band[0], args.belt_band[1], args.gap_black)
                # Evidence frame, so an inspector can check the machine's claim.
                finish_pass(pass_)

            if frames % 600 == 0:
                line = f"  [{frames} frames, {dropped_blur} dropped for blur"
                if floor:
                    med = float(np.median(floor))
                    line += f", backlit floor {med:.4f} W^2"
                    if med > FLOOR_WARN:
                        line += (f"  WARNING: light with no joint in view - the strip shows past a "
                                 f"belt edge or the front light saturates the belt; readings are inflated")
                print(line + "]")

    except KeyboardInterrupt:
        pass
    finally:
        for p in pending:          # a pass caught mid-window still counts
            finish_pass(p)
        client.publish(status_topic, json.dumps({"online": False}), qos=1, retain=True)
        time.sleep(0.3)
        client.loop_stop()
        cap.release()
        print("\nvision node stopped.")


def calibrate(args):
    """Show a live view; click two points a known distance apart."""
    cap = cv2.VideoCapture(args.camera, cv2.CAP_DSHOW if os.name == "nt" else 0)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, args.width)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, args.height)
    pts = []

    def on_click(event, x, y, flags, param):
        if event == cv2.EVENT_LBUTTONDOWN:
            pts.append((x, y))
            print(f"  click at row {y}, col {x}")

    cv2.namedWindow("calibrate")
    cv2.setMouseCallback("calibrate", on_click)
    print("Put a ruler in the belt plane. Click two points a known distance apart. "
          "Press q to finish.")

    while True:
        ok, frame = cap.read()
        if not ok:
            break
        for p in pts:
            cv2.circle(frame, p, 5, (0, 220, 255), -1)
        if len(pts) >= 2:
            cv2.line(frame, pts[0], pts[1], (0, 220, 255), 2)
            d = float(np.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]))
            cv2.putText(frame, f"{d:.1f} px", (12, 30),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 220, 255), 2)
        g = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        cv2.putText(frame, f"focus {focus_score(g):.0f} (need > {args.min_focus:.0f})",
                    (12, 60), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (120, 255, 160), 2)
        cv2.imshow("calibrate", frame)
        if cv2.waitKey(1) & 0xFF == ord("q"):
            break

    cap.release()
    cv2.destroyAllWindows()
    if len(pts) >= 2:
        d = float(np.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]))
        print(f"\n  pixels between your two clicks: {d:.2f}")
        print(f"  divide your known distance in mm by that, then run with:")
        print(f"     --mm-per-px <known_mm / {d:.2f}>")
        ys = sorted(p[1] for p in pts)
        print(f"  if those clicks were on the belt's two EDGES, the belt band is:")
        print(f"     --belt-band {ys[0]}:{ys[-1]}")
    else:
        print("\n  no two points clicked; nothing to compute.")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description="BeltGuard Edge vision node")
    p.add_argument("--camera", type=int, default=0)
    p.add_argument("--width", type=int, default=1280)
    p.add_argument("--height", type=int, default=720)
    p.add_argument("--preview-fps", type=float, default=5.0,
                   help="live dashboard preview rate (0 disables the preview)")
    p.add_argument("--preview-width", type=int, default=640,
                   help="maximum live preview width in pixels")
    p.add_argument("--preview-quality", type=int, default=62,
                   help="live preview JPEG quality, 1-90")
    p.add_argument("--exposure", type=float, default=-6,
                   help="short exposure freezes the belt; camera-dependent scale")
    p.add_argument("--broker", default=BROKER)
    p.add_argument("--port", type=int, default=BROKER_PORT)
    p.add_argument("--mm-per-px", type=float, default=None,
                   help="scale from --calibrate; required for mm output")
    p.add_argument("--marker-mm", type=float, default=None,
                   help="printed side length of the ArUco tag; gives per-frame scale")
    p.add_argument("--reference-centre", type=float, default=None,
                   help="pixel row of the belt centre when tracking is correct")
    p.add_argument("--window", type=float, default=1.6,
                   help="joint inspection window as a multiple of marker size")
    p.add_argument("--belt-band", default=None,
                   help="TOP:BOTTOM pixel rows of the belt on this fixed mount; required for seam_open_area")
    p.add_argument("--min-focus", type=float, default=DEFAULT_MIN_FOCUS,
                   help="Laplacian variance of the belt band below which a frame is dropped as blurred")
    p.add_argument("--gap-black", type=int, default=DEFAULT_GAP_BLACK,
                   help="front-lit: gray level below which a pixel counts as through-gap for seam_open_area")
    p.add_argument("--backlit", action="store_true",
                   help="an LED behind the belt lights gaps from behind; count lit pixels instead of dark ones")
    p.add_argument("--gap-bright", type=int, default=DEFAULT_GAP_BRIGHT,
                   help="backlit: brightest-channel level above which a pixel counts as light through the belt")
    p.add_argument("--pass-window-s", dest="pass_window", type=float, default=0.6,
                   help="backlit: seconds after the tag is seen during which the seam must cross the strip; the peak is published")
    p.add_argument("--calibrate", action="store_true")
    args = p.parse_args()
    if not 0 <= args.preview_fps <= 5:
        p.error("--preview-fps must be 0-5")
    if not 160 <= args.preview_width <= 960:
        p.error("--preview-width must be 160-960")
    if not 1 <= args.preview_quality <= 90:
        p.error("--preview-quality must be 1-90")
    args.belt_band = parse_band(args.belt_band)
    # Edge search window for belt_offset: the band plus a tracking margin.
    args.belt_search = (args.belt_band[0] - 40, args.belt_band[1] + 40) if args.belt_band else None

    if args.calibrate:
        calibrate(args)
    else:
        if args.mm_per_px is None and args.marker_mm is None:
            args.units = "px"
            args.mm_per_px = 1.0
            print("WARNING: no scale given. Vision measurements will be SUPPRESSED "
                  "rather than published in pixels. Run --calibrate first.")
        else:
            args.units = "mm"
            args.mm_per_px = args.mm_per_px or 1.0
        run(args)
