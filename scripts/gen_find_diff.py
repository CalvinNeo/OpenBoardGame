#!/usr/bin/env python3
"""Asset pipeline for the Spot the Difference game (game id: find_diff).

The pipeline turns each scene in find_diff_scenes.py into one playable level:

  base     generate the photorealistic base photo (image A)
  propose  ask the vision model for candidate objects with rough boxes
  build    cut each object out, apply five masked edits, emit image B plus the
           exact ground-truth boxes
  verify   re-check every finished level and report anything suspicious

Only four edit kinds are used - flip, recolor, scale and duplicate - because all
four composite cleanly through an object alpha mask and need no background
inpainting. That keeps image B pixel-identical to image A everywhere outside the
five edited objects, which is what makes the ground truth exact.

Usage:
  python3 scripts/gen_find_diff.py base
  python3 scripts/gen_find_diff.py propose
  python3 scripts/gen_find_diff.py build [--only ID] [--ids A,B,C] [--force] [--jobs N]
  python3 scripts/gen_find_diff.py verify
  python3 scripts/gen_find_diff.py all [--jobs N]
"""

import argparse
import json
import subprocess
import sys
import threading
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / ".find_diff"
WORK_DIR = OUT_DIR / "work"
MASK_DIR = WORK_DIR / "mask"
MANIFEST = OUT_DIR / "manifest.json"

sys.path.insert(0, str(ROOT / "scripts"))
from find_diff_scenes import MANUAL_SKIPS, SCENES, build_prompt  # noqa: E402

FINAL_SIZE = (1600, 1200)
DIFFS_PER_LEVEL = 5
JPEG_QUALITY = 92
# A patch is the rectangle of the edited picture that carries one difference.
# Padded a little because the ground-truth box comes from the alpha placement and
# anti-aliased edges can sit a pixel or two outside it.
PATCH_PAD = 3


def patch_geometry(box, width, height):
    x0, y0, x1, y1 = box
    px0 = max(0, int(x0 * width) - PATCH_PAD)
    py0 = max(0, int(y0 * height) - PATCH_PAD)
    px1 = min(width, int(x1 * width) + PATCH_PAD)
    py1 = min(height, int(y1 * height) + PATCH_PAD)
    return px0, py0, max(px0 + 1, px1), max(py0 + 1, py1)

# Selection limits, expressed as a fraction of the whole frame.
MIN_OBJ_AREA = 0.004
MAX_OBJ_AREA = 0.085
MIN_SEPARATION = 0.105
MIN_DIFF_PIXELS = 0.0007
MAX_DIFF_PIXELS = 0.055
MIN_VISIBLE_DIFF = 20.0
# Everything above is measured on the 1600x1200 original. Nobody plays at that size,
# so an edit also has to clear these bars on a reference render at REF_WIDTH px wide.
REF_WIDTH = 320
MIN_REF_PX = 250
MIN_REF_MEAN = 20.0


# Minimum gap between two base generations. Image synthesis is throttled per minute.
BASE_PACE_SECONDS = 6.0
# Background removal is throttled per minute too. Serial builds still trip the limit
# in bursts, and every trip costs a full minute of backoff, so calls are spaced out.
BG_PACE_SECONDS = 10.0
# Cutouts per level. Only five are used, and a level with a dozen usable cutouts was
# paying a dozen rate-limited calls for options nothing ever picked.
MAX_CANDIDATES = 8
# A proposal that fails costs one to three rate-limited calls. Past this many
# failures in one scene the rest of the proposals come from the same picture and
# fail the same way, so the search stops and the retry passes deal with the scene
# (more tiles, or a regenerated base). Cutouts already taken stay cached.
MAX_MASK_FAILURES = 16

# Does the mask edge sit on an object edge? A cutout that is really "all of the
# vision box" (a slab of table, wall or van panel) is box shaped and its boundary
# runs through background, so the colours a few pixels inside and outside the
# edge match along most of the outline. Values are colour differences on 0-255.
MASK_MIN_LOCAL_CONTRAST = 10.0   # below this no shape is believable
MASK_REGION_CONTRAST = 25.0      # below this a slab-shaped mask is background
MASK_REGION_FILL = 0.93          # mask fills its own bbox: slab or rectangle
MASK_REGION_BOX_RATIO = 0.97     # mask bbox is the vision box itself
MASK_REGION_BOX_FILL = 0.80      # ...and is at least this solid
# A mask that covers only a sliver of the vision box is often a fragment of a
# bigger object (one corner of a cream puff). A real small object still has a
# crisp outline, so a small mask has to show a strong one.
MASK_FRAGMENT_BOX_RATIO = 0.35
MASK_FRAGMENT_CONTRAST = 40.0
# Soft filter used when picking the five objects: the 25th percentile of the
# inside/outside colour difference along the mask outline. Below this a good part
# of the outline runs through background - usually a slab of table or wall whose
# long sides happen to sit on real edges.
MASK_MIN_LOW_CONTRAST = 8.0
# Share of a cutout's alpha that lies outside the vision box. Above this the box
# chopped the object, and the clipped mask is a piece of something bigger: a
# recolour then paints a straight-edged block across a shelf, a towel or a post.
# Every slab found by eye in the first 36 new levels had at least 0.20 here.
MASK_CLIP_CUT = 0.20
# Extra cutouts taken when the clean ones are short of five.
CLEAN_HUNT_EXTRA = 6
# flip pastes the mirrored cutout over the original; whatever the mirror does not
# cover stays visible. On a silhouette that is not nearly symmetric (a spyglass
# lying diagonally, a boot, a basket) that reads as two overlapping objects rather
# than a mirrored one, so a flip needs this much of the silhouette covered.
FLIP_MIN_COVER = 0.88
# scale pastes a 1.42x copy of the cutout over the original. A solid object is
# covered completely; a frame (stool, stirrup, reins) has holes the original
# shows through, which reads as a doubled object rather than a bigger one.
SCALE_FACTOR = 1.42
SCALE_MIN_COVER = 0.60
# The same idea applied by `verify` to finished pictures, where the changed
# region is only an approximation of the object footprint. Conservative.
VERIFY_MIN_CONTRAST = 8.0
VERIFY_SLAB_CONTRAST = 20.0

BASE_FAILURES: List[str] = []
PROPOSE_FAILURES: List[str] = []


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


# A throttled request comes back as a normal-looking JSON body (exit code 0, empty
# success_items, err_code 429), so the exit status alone does not mean it worked.
RATE_LIMIT_MARKERS = (
    "rate limit", "request limit", "retry in the next minute", '"err_code": 429',
)
RATE_LIMIT_PAUSE = 65.0


def _is_rate_limited(text: str) -> bool:
    lowered = text.lower()
    return any(marker in lowered for marker in RATE_LIMIT_MARKERS)


def run_json(cmd: List[str], attempts: int = 5) -> Dict:
    # The connector API occasionally drops a request, and image synthesis is rate
    # limited per minute. A flaky or throttled call must not take a sixty-image run
    # down with it, so retry: a short widening gap for flakiness, a full minute for
    # a throttle, because retrying sooner only burns the next window as well.
    last = ""
    for attempt in range(attempts):
        proc = subprocess.run(cmd, capture_output=True, text=True)
        body = (proc.stdout or "") + "\n" + (proc.stderr or "")
        throttled = _is_rate_limited(body)
        if proc.returncode == 0 and not throttled:
            try:
                return json.loads(proc.stdout)
            except json.JSONDecodeError as exc:
                last = "bad JSON: %s" % exc
        else:
            last = body
        if attempt + 1 < attempts:
            pause = RATE_LIMIT_PAUSE if throttled else 2.0 * (attempt + 1)
            tail = last.strip().splitlines()[-1] if last.strip() else "?"
            log("  retry %d/%d in %.0fs: %s"
                % (attempt + 1, attempts - 1, pause, tail.strip()[:160]))
            time.sleep(pause)
    raise RuntimeError(
        "command failed after %d attempts: %s%s%s"
        % (attempts, " ".join(str(part) for part in cmd[:3]), chr(10), last)
    )


_PACE_LOCK = threading.Lock()
_PACE_LAST: Dict[str, float] = {}


def _pace(key: str, interval: float) -> None:
    """Keep at least `interval` seconds between calls of one kind, across threads.
    Image synthesis is throttled per minute and the connector asks for calls not to
    be issued in parallel, so even a --jobs run spaces its generations out."""
    with _PACE_LOCK:
        now = time.monotonic()
        wait = _PACE_LAST.get(key, 0.0) + interval - now
        if wait > 0:
            time.sleep(wait)
        _PACE_LAST[key] = time.monotonic()


def connector_call(tool: str, args: Dict) -> Dict:
    return run_json([
        "mcode-tools", "connector", "call", tool, "--args", json.dumps(args, ensure_ascii=False),
    ])


def upload(path: Path) -> str:
    return run_json(["mcode-tools", "upload_temp_url", str(path)])["temp_url"]


def download(node_id: str, dest: Path) -> None:
    url = run_json(["mcode-tools", "get_asset_url", node_id])["download_url"]
    # Land on a temp name and rename, so a reader never sees a half-written file.
    part = dest.with_name(dest.name + ".part")
    subprocess.run(["curl", "-sL", url, "-o", str(part)], check=True)
    part.replace(dest)


# --------------------------------------------------------------------------
# image helpers
# --------------------------------------------------------------------------

def to_array(img: Image.Image) -> np.ndarray:
    return np.asarray(img.convert("RGB")).astype(np.float32)


def edge_energy(gray: np.ndarray) -> np.ndarray:
    gx = np.zeros_like(gray)
    gy = np.zeros_like(gray)
    gx[:, 1:-1] = gray[:, 2:] - gray[:, :-2]
    gy[1:-1, :] = gray[2:, :] - gray[:-2, :]
    return np.sqrt(gx * gx + gy * gy)


def label_components(mask: np.ndarray) -> Tuple[np.ndarray, int]:
    """8-connected labelling, returns (labels, count)."""
    h, w = mask.shape
    labels = np.zeros((h, w), np.int32)
    count = 0
    for y in range(h):
        row = mask[y]
        if not row.any():
            continue
        for x in np.nonzero(row)[0]:
            if labels[y, x]:
                continue
            count += 1
            q = deque([(y, x)])
            labels[y, x] = count
            while q:
                cy, cx = q.popleft()
                for ny in (cy - 1, cy, cy + 1):
                    if ny < 0 or ny >= h:
                        continue
                    for nx in (cx - 1, cx, cx + 1):
                        if nx < 0 or nx >= w:
                            continue
                        if mask[ny, nx] and not labels[ny, nx]:
                            labels[ny, nx] = count
                            q.append((ny, nx))
    return labels, count


def erode(mask: np.ndarray, radius: int) -> np.ndarray:
    out = mask.copy()
    h, w = mask.shape
    for dy in range(-radius, radius + 1):
        ys = slice(max(0, dy), h + min(0, dy))
        yt = slice(max(0, -dy), h + min(0, -dy))
        for dx in range(-radius, radius + 1):
            xs = slice(max(0, dx), w + min(0, dx))
            xt = slice(max(0, -dx), w + min(0, -dx))
            out[ys, xs] &= mask[yt, xt]
    return out


def bbox_of(mask: np.ndarray) -> Optional[Tuple[int, int, int, int]]:
    ys, xs = np.nonzero(mask)
    if not len(ys):
        return None
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def rgb_to_hsv(rgb: np.ndarray) -> np.ndarray:
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(axis=-1)
    mn = rgb.min(axis=-1)
    diff = mx - mn
    hue = np.zeros_like(mx)
    safe = diff > 1e-6
    with np.errstate(invalid="ignore", divide="ignore"):
        hr = np.where(safe & (mx == r), ((g - b) / np.maximum(diff, 1e-6)) % 6, 0)
        hg = np.where(safe & (mx == g), ((b - r) / np.maximum(diff, 1e-6)) + 2, 0)
        hb = np.where(safe & (mx == b), ((r - g) / np.maximum(diff, 1e-6)) + 4, 0)
    hue = np.where(safe, (hr + hg + hb) / 6.0 % 1.0, 0.0)
    sat = np.where(mx > 1e-6, diff / np.maximum(mx, 1e-6), 0.0)
    return np.stack([hue, sat, mx], axis=-1)


def hsv_to_rgb(hsv: np.ndarray) -> np.ndarray:
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    i = np.floor(h * 6.0).astype(np.int32) % 6
    f = h * 6.0 - np.floor(h * 6.0)
    p = v * (1 - s)
    q = v * (1 - f * s)
    t = v * (1 - (1 - f) * s)
    out = np.zeros(hsv.shape, np.float32)
    for idx, (r, g, b) in enumerate([
        (v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q),
    ]):
        sel = i == idx
        out[..., 0] = np.where(sel, r, out[..., 0])
        out[..., 1] = np.where(sel, g, out[..., 1])
        out[..., 2] = np.where(sel, b, out[..., 2])
    return np.clip(out, 0, 1) * 255.0


# --------------------------------------------------------------------------
# stage: base
# --------------------------------------------------------------------------

def _scene_list(only: Optional[str] = None, ids: Optional[str] = None) -> List[Dict[str, str]]:
    wanted = {part.strip() for part in ids.split(",") if part.strip()} if ids else None
    return [
        scene for scene in SCENES
        if (not only or scene["id"] == only)
        and (wanted is None or scene["id"] in wanted)
    ]


def _run_pool(fn, items: List, jobs: int) -> None:
    """Run fn over items. The work is almost entirely waiting on connector calls,
    so threads are enough and the per-scene failure bookkeeping stays simple."""
    if jobs <= 1 or len(items) <= 1:
        for item in items:
            fn(item)
        return
    with ThreadPoolExecutor(max_workers=jobs) as pool:
        futures = [pool.submit(fn, item) for item in items]
        for future in as_completed(futures):
            future.result()


# Appended to a scene prompt when a picture came out too crowded to cut five
# separate objects from: ask for more objects with obvious gaps around each.
SPREAD_SUFFIX = (
    " 画面中至少摆放十二件彼此独立的物品，每件物品四周都留出明显的空白，"
    "任何两件物品都不得相互接触或遮挡，镜头靠近物品本身。"
)


def stage_base(only: Optional[str] = None, force: bool = False,
               ids: Optional[str] = None, jobs: int = 1,
               spread: bool = False) -> None:
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    scenes = _scene_list(only, ids)

    def work(scene: Dict[str, str]) -> None:
        dest = WORK_DIR / (scene["id"] + "_base.png")
        if dest.exists() and not force:
            log("base %s: cached" % scene["id"])
            return
        log("base %s: generating" % scene["id"])
        try:
            _pace("generate_image", BASE_PACE_SECONDS)
            res = connector_call("connector__matrix__generate_image", {
                "requests": [{
                    "prompt": build_prompt(scene) + (SPREAD_SUFFIX if spread else ""),
                    "aspect_ratio": "4:3",
                    "area": "2K",
                    "output_format": "png",
                    "output_file": scene["id"] + "_base",
                }]
            })
            items = res.get("success_items") or []
            if not items:
                raise RuntimeError("base %s failed: %s" % (scene["id"], res))
            download(items[0]["node_id"], dest)
        except Exception as exc:
            # One flaky scene must not abandon the rest of the batch.
            BASE_FAILURES.append(scene["id"])
            log("base %s: FAILED %s" % (scene["id"], exc))
            return
        log("base %s: %s" % (scene["id"], Image.open(dest).size))

    _run_pool(work, scenes, jobs)
    if BASE_FAILURES:
        log("base: %d scene(s) failed, rerun to retry: %s"
            % (len(BASE_FAILURES), ", ".join(BASE_FAILURES)))


# --------------------------------------------------------------------------
# stage: propose
# --------------------------------------------------------------------------

PROPOSE_RULES = (
    "Prefer objects that are clearly separated from their neighbours and fully visible. "
    "Do NOT list background or support surfaces such as table tops, walls, shelves, floors, sky "
    "or large furniture. For each, give a tight bounding box in normalized coordinates 0-1000 "
    "(x0,y0 top-left, x1,y1 bottom-right) that contains only that object with a small margin. "
    "Return ONLY a JSON array, no prose, with fields: name (short english), box [x0,y0,x1,y1], "
    "and note (one of: colorable, duplicable, flippable, scalable)."
)

PROPOSE_PROMPT = (
    "List up to 20 distinct physical objects in this photo that would work well as "
    "'spot the difference' targets. " + PROPOSE_RULES +
    " Order the items from most visually distinct and best separated to least."
)


def parse_proposals(text: str) -> List[Dict]:
    start = text.find("[")
    end = text.rfind("]")
    if start < 0 or end < 0:
        return []
    try:
        raw = json.loads(text[start:end + 1])
    except json.JSONDecodeError:
        return []
    out = []
    for item in raw:
        box = item.get("box")
        if not (isinstance(box, list) and len(box) == 4):
            continue
        try:
            x0, y0, x1, y1 = [float(v) for v in box]
        except (TypeError, ValueError):
            continue
        if x1 <= x0 or y1 <= y0:
            continue
        out.append({
            "name": str(item.get("name", "object"))[:40],
            "box": [x0 / 1000.0, y0 / 1000.0, x1 / 1000.0, y1 / 1000.0],
            "note": str(item.get("note", ""))[:20],
        })
    return out


def propose_more_prompt(existing: List[Dict]) -> str:
    names = ", ".join(sorted({item["name"] for item in existing})[:40])
    return (
        "List up to 14 more distinct physical objects in this photo that would work well as "
        "'spot the difference' targets. Do NOT list any of these again: " + names + ". "
        + PROPOSE_RULES +
        " Order the items from most visually distinct and best separated to least."
    )


def _box_iou(a: List[float], b: List[float]) -> float:
    ix = min(a[2], b[2]) - max(a[0], b[0])
    iy = min(a[3], b[3]) - max(a[1], b[1])
    if ix <= 0 or iy <= 0:
        return 0.0
    inter = ix * iy
    area_a = (a[2] - a[0]) * (a[3] - a[1])
    area_b = (b[2] - b[0]) * (b[3] - b[1])
    return inter / float(area_a + area_b - inter + 1e-9)


def merge_proposals(existing: List[Dict], extra: List[Dict]) -> List[Dict]:
    """Append proposals that do not land on something already listed."""
    out = list(existing)
    for item in extra:
        box = item["box"]
        cx, cy = (box[0] + box[2]) / 2.0, (box[1] + box[3]) / 2.0
        duplicate = False
        for other in out:
            ob = other["box"]
            if _box_iou(box, ob) > 0.3 or (ob[0] <= cx <= ob[2] and ob[1] <= cy <= ob[3]):
                duplicate = True
                break
        if not duplicate:
            out.append(item)
    return out


PROPOSE_TILES = (
    (0.0, 0.0, 0.58, 0.58), (0.42, 0.0, 1.0, 0.58),
    (0.0, 0.42, 0.58, 1.0), (0.42, 0.42, 1.0, 1.0),
)


def _ask_vision(image_path: Path, prompt: str) -> List[Dict]:
    url = upload(image_path)
    res = connector_call("connector__matrix__describe_images", {
        "image_info": [{"url": url, "prompt": prompt}]
    })
    text = ""
    for item in res.get("results", []):
        if item.get("success"):
            text = item.get("description", "")
            break
    return parse_proposals(text)


def _tile_boxes(grid: int) -> Tuple[Tuple[float, float, float, float], ...]:
    if grid <= 2:
        return PROPOSE_TILES
    step = 1.0 / grid
    overlap = 0.5 * step
    boxes = []
    for gy in range(grid):
        for gx in range(grid):
            boxes.append((
                max(0.0, gx * step - overlap), max(0.0, gy * step - overlap),
                min(1.0, (gx + 1) * step + overlap), min(1.0, (gy + 1) * step + overlap),
            ))
    return tuple(boxes)


def propose_tiles(scene_id: str, base: Image.Image, grid: int = 2) -> List[Dict]:
    """Ask the vision model about each quadrant separately.

    On the whole frame the model returns a dozen boxes and its coordinates for
    anything small are loose; on a quadrant it sees the same objects larger and
    places them better, and it finds objects it skipped at full size. Boxes are
    mapped back to full-frame coordinates and de-duplicated.
    """
    w, h = base.size
    found: List[Dict] = []
    for tx0, ty0, tx1, ty1 in _tile_boxes(grid):
        box = (int(tx0 * w), int(ty0 * h), int(tx1 * w), int(ty1 * h))
        tile_path = WORK_DIR / f"{scene_id}_tile_{int(tx0 * 100)}_{int(ty0 * 100)}.png"
        base.crop(box).save(tile_path)
        items = _ask_vision(tile_path, PROPOSE_PROMPT)
        bw, bh = box[2] - box[0], box[3] - box[1]
        mapped = []
        for item in items:
            x0, y0, x1, y1 = item["box"]
            # An object that runs into a tile edge is cut in half there; its box
            # would stop at the tile boundary and the cutout with it.
            cut = (
                (x0 <= 0.015 and tx0 > 0.0) or (x1 >= 0.985 and tx1 < 1.0)
                or (y0 <= 0.015 and ty0 > 0.0) or (y1 >= 0.985 and ty1 < 1.0)
            )
            if cut:
                continue
            mapped.append({
                "name": item["name"],
                "box": [(box[0] + x0 * bw) / w, (box[1] + y0 * bh) / h,
                        (box[0] + x1 * bw) / w, (box[1] + y1 * bh) / h],
                "note": item["note"],
                "tile": True,
            })
        found = merge_proposals(found, mapped)
    return found


def stage_propose(only: Optional[str] = None, force: bool = False,
                  ids: Optional[str] = None, jobs: int = 1,
                  more: bool = False, tiles: int = 0) -> None:
    MASK_DIR.mkdir(parents=True, exist_ok=True)
    scenes = _scene_list(only, ids)

    def work(scene: Dict[str, str]) -> None:
        dest = WORK_DIR / (scene["id"] + "_objects.json")
        base = WORK_DIR / (scene["id"] + "_base.png")
        if not base.exists():
            log("propose %s: no base, skip" % scene["id"])
            return
        existing: List[Dict] = []
        if dest.exists():
            try:
                existing = json.loads(dest.read_text())
            except json.JSONDecodeError:
                existing = []
        if dest.exists() and not force and not more and not tiles:
            log("propose %s: cached" % scene["id"])
            return
        adding = bool(more and existing)
        log("propose %s: asking vision%s"
            % (scene["id"], " per quadrant" if tiles else (" for more" if adding else "")))
        try:
            if tiles:
                fresh = propose_tiles(scene["id"], Image.open(base).convert("RGB"), tiles)
                merged = merge_proposals(existing, fresh)
                log("propose %s: +%d from quadrants (%d total)"
                    % (scene["id"], len(merged) - len(existing), len(merged)))
                items = merged
            else:
                items = _ask_vision(base, propose_more_prompt(existing) if adding else PROPOSE_PROMPT)
                floor = 3 if adding else 6
                if len(items) < floor:
                    raise RuntimeError(
                        "propose %s: only %d usable boxes" % (scene["id"], len(items))
                    )
                if adding:
                    merged = merge_proposals(existing, items)
                    log("propose %s: +%d new candidates (%d total)"
                        % (scene["id"], len(merged) - len(existing), len(merged)))
                    items = merged
        except Exception as exc:
            PROPOSE_FAILURES.append(scene["id"])
            log("propose %s: FAILED %s" % (scene["id"], exc))
            return
        dest.write_text(json.dumps(items, ensure_ascii=False, indent=2))
        if not adding and not tiles:
            log("propose %s: %d candidates" % (scene["id"], len(items)))

    _run_pool(work, scenes, jobs)
    if PROPOSE_FAILURES:
        log("propose: %d scene(s) failed, rerun to retry: %s"
            % (len(PROPOSE_FAILURES), ", ".join(PROPOSE_FAILURES)))


# --------------------------------------------------------------------------
# stage: build
# --------------------------------------------------------------------------

RECOLOR_HUES = [0.02, 0.12, 0.33, 0.58, 0.75]


def expand_box(box_norm: List[float], w: int, h: int, margin: float = 0.18) -> Tuple[int, int, int, int]:
    x0, y0, x1, y1 = box_norm
    px0, py0, px1, py1 = x0 * w, y0 * h, x1 * w, y1 * h
    bw, bh = px1 - px0, py1 - py0
    px0 -= bw * margin
    px1 += bw * margin
    py0 -= bh * margin
    py1 += bh * margin
    px0 = max(0, int(round(px0)))
    py0 = max(0, int(round(py0)))
    px1 = min(w, int(round(px1)))
    py1 = min(h, int(round(py1)))
    return px0, py0, px1, py1


MASK_OK = "ok"
# The cutout says nothing about this proposal: blank inside the object box, or no
# alpha at all. One roomier crop is still worth trying, a second one is not.
MASK_DEAD = "dead"
# Plausible but rejected by a shape rule; a roomier crop may fix it.
MASK_RETRY = "retry"


def extract_mask(scene_id: str, idx: int, base: Image.Image, box_norm: List[float]):
    """Cut one object out of the base photo, retrying with a roomier crop when the
    vision box was too tight. Returns (rgba, alpha, box, outline info) or None."""
    w, h = base.size
    # The cutout model happily returns a whole cluster of touching objects, so the
    # alpha gets clipped back to the box the vision model gave for this one object.
    clip = expand_box(box_norm, w, h, 0.03)
    for margin in (0.18, 0.34, 0.5):
        box = expand_box(box_norm, w, h, margin)
        status, rgba, alpha, extra = _extract_mask_once(scene_id, idx, base, box, clip)
        if status == MASK_OK:
            info = outline_info(base.crop(box), alpha, clip)
            info.update(extra)
            return rgba, alpha, box, info
        if status == MASK_DEAD:
            # Blank inside the object box, no alpha at all, or a slab of
            # background. A roomier crop keeps the same object box and comes back
            # the same way - measured, not guessed - and every retry costs a
            # rate-limited call, so stop here.
            break
    return None


def _same_picture(crop: Image.Image, path: Path) -> bool:
    """True when `path` holds exactly this crop (saved as a lossless PNG)."""
    if not path.exists():
        return False
    try:
        other = Image.open(path)
        other.load()
    except Exception:
        return False
    return other.size == crop.size and other.convert("RGB").tobytes() == crop.convert("RGB").tobytes()


def outline_info(crop: Image.Image, alpha: np.ndarray, clip) -> Dict[str, Optional[float]]:
    """Outline quality of an accepted cutout.

    edge_q25: 25th percentile of the inside/outside colour difference along the
    mask boundary. Low means a good part of the outline runs through background.
    box_ratio: share of the vision box the mask fills; a sliver is often a
    fragment of something bigger.
    """
    keep = alpha > 0.5
    bb = bbox_of(keep)
    if bb is None:
        return {"edge_q25": None, "box_ratio": 0.0}
    clip_area = max(1, (clip[2] - clip[0]) * (clip[3] - clip[1]))
    return {
        "edge_q25": mask_boundary_contrast(crop, keep, quantile=0.25),
        "box_ratio": (bb[2] - bb[0]) * (bb[3] - bb[1]) / float(clip_area),
    }


def is_clean_outline(info: Dict[str, Optional[float]]) -> bool:
    """A cutout whose outline sits on object edges, that fills a sensible share
    of its vision box, and whose object was not chopped by that box."""
    edge = info.get("edge_q25")
    return ((edge is None or edge >= MASK_MIN_LOW_CONTRAST)
            and info.get("box_ratio", 1.0) >= MASK_FRAGMENT_BOX_RATIO
            and info.get("clip_cut", 0.0) < MASK_CLIP_CUT)


def prefer_clean_outlines(candidates: List[Dict]) -> List[Dict]:
    """Used as a soft filter: the weak ones are only dropped when at least five
    clean ones remain, so a hard scene does not lose its level over it."""
    clean = [c for c in candidates if is_clean_outline(c.get("info", {}))]
    return clean if len(clean) >= DIFFS_PER_LEVEL else list(candidates)


def _extract_mask_once(scene_id: str, idx: int, base: Image.Image, box, clip=None):
    crop = base.crop(box)
    tag = f"{scene_id}_{idx}_{box[0]}_{box[1]}_{box[2]}_{box[3]}"
    src = MASK_DIR / f"{tag}_src.png"
    cut_path = MASK_DIR / f"{tag}_cut.png"
    # The cache key is only coordinates, so a regenerated base photo whose crop
    # lands on the same box would otherwise reuse a cutout taken from the old
    # picture. Compare against the crop that was actually sent.
    if cut_path.exists() and not _same_picture(crop, src):
        log(f"  mask {tag}: cached cutout is from a different picture, recutting")
        cut_path.unlink()
    if not cut_path.exists():
        crop.save(src)
        url = upload(src)
        _pace("remove_image_background", BG_PACE_SECONDS)
        res = connector_call("connector__matrix__remove_image_background", {"image_url": url})
        node_id = res.get("node_id")
        if not node_id:
            return MASK_RETRY, None, None, {}
        download(node_id, cut_path)
    cut = Image.open(cut_path).convert("RGBA")
    if cut.size != crop.size:
        cut = cut.resize(crop.size, Image.LANCZOS)
    arr = np.asarray(cut).astype(np.float32)
    raw = arr[:, :, 3] / 255.0 > 0.5

    # The background remover sometimes hands back the whole crop untouched (no
    # alpha at all). Clipped to the vision box that is a solid rectangle of
    # background, which then gets recoloured or copied as if it were an object:
    # a flat coloured block in the middle of a table or a wall. Measured before
    # the clip, such a cutout is opaque almost everywhere, crop border included.
    # A real object that merely fills its box leaves the crop border transparent.
    border = float(np.concatenate([
        raw[:3, :].ravel(), raw[-3:, :].ravel(),
        raw[:, :3].ravel(), raw[:, -3:].ravel(),
    ]).mean()) if raw.shape[0] > 6 and raw.shape[1] > 6 else 1.0
    raw_cover = float(raw.mean())
    if border > 0.60 or raw_cover > 0.88:
        log(f"  mask {tag}: opaque cutout (border {border:.2f}, cover {raw_cover:.2f})")
        return MASK_DEAD, None, None, {}

    alpha = arr[:, :, 3] / 255.0
    clip_cut = 0.0
    if clip is not None:
        region = np.zeros(alpha.shape, bool)
        region[max(0, clip[1] - box[1]):max(0, clip[3] - box[1]),
               max(0, clip[0] - box[0]):max(0, clip[2] - box[0])] = True
        clip_cut = float((raw & ~region).sum()) / float(max(1, raw.sum()))
        alpha = np.where(region, alpha, 0.0)
        arr[:, :, 3] = alpha * 255.0
    solid = alpha > 0.5
    cover = float(solid.mean())
    if cover < 0.02:
        log(f"  mask {tag}: nothing inside the object box")
        return MASK_DEAD, None, None, {}
    if cover < 0.05 or cover > 0.86:
        log(f"  mask {tag}: coverage {cover:.2f} out of range")
        return MASK_RETRY, None, None, {}
    labels, count = label_components(solid)
    if count == 0:
        log(f"  mask {tag}: empty")
        return MASK_DEAD, None, None, {}
    sizes = np.array([int((labels == i).sum()) for i in range(1, count + 1)])
    best = int(sizes.argmax()) + 1
    if sizes[best - 1] < 0.5 * sizes.sum():
        log(f"  mask {tag}: {count} parts, dominant {sizes[best - 1] / sizes.sum():.2f}")
        return MASK_RETRY, None, None, {}
    keep = labels == best
    bb = bbox_of(keep)
    if bb is None:
        log(f"  mask {tag}: no bbox")
        return MASK_RETRY, None, None, {}
    ch, cw = keep.shape
    touching = sum([bb[0] <= 1, bb[1] <= 1, bb[2] >= cw - 1, bb[3] >= ch - 1])
    if touching >= 2:
        log(f"  mask {tag}: clipped by crop on {touching} sides")
        return MASK_RETRY, None, None, {}
    bw = bb[2] - bb[0]
    bh = bb[3] - bb[1]
    fill = float(keep.sum()) / float(max(1, bw * bh))
    if fill < 0.34:
        log(f"  mask {tag}: sprawling cutout, fill {fill:.2f}")
        return MASK_RETRY, None, None, {}

    # Judge the mask against the picture it was cut from. The median is used so
    # that one panel seam or shadow crossing the edge cannot carry a slab
    # through, and a solid fill on its own never rejects a real rectangle.
    box_ratio = 0.0
    if clip is not None:
        box_ratio = (bw * bh) / float(max(1, (clip[2] - clip[0]) * (clip[3] - clip[1])))
    contrast = mask_boundary_contrast(crop, keep)
    if contrast is not None:
        # Two ways a mask can be "a region" rather than an object: a solid slab
        # that fills its own bbox (a rectangle of wall or van panel), or a blob
        # that fills the whole vision box (the inside of a pot, half an
        # umbrella). A thin object filling a tight box - a knife, a chopstick -
        # is neither, and stays eligible.
        region_like = fill >= MASK_REGION_FILL or (
            box_ratio >= MASK_REGION_BOX_RATIO and fill >= MASK_REGION_BOX_FILL
        )
        fragment = box_ratio < MASK_FRAGMENT_BOX_RATIO
        if (
            contrast < MASK_MIN_LOCAL_CONTRAST
            or (region_like and contrast < MASK_REGION_CONTRAST)
            or (fragment and contrast < MASK_FRAGMENT_CONTRAST)
        ):
            log(f"  mask {tag}: edge does not follow an object "
                f"(contrast {contrast:.1f}, fill {fill:.2f}, box/clip {box_ratio:.2f})")
            return MASK_DEAD, None, None, {}
    if clip is not None and fill >= 0.985 and box_ratio >= MASK_REGION_BOX_RATIO:
        # A mask that is exactly the vision box means the box was too tight for
        # the object; a roomier crop is worth one more call.
        log(f"  mask {tag}: mask is the whole object box")
        return MASK_RETRY, None, None, {}
    radius = max(2, int(round(0.05 * min(bw, bh))))
    core = erode(keep, radius)
    if core.sum() > 200:
        core_labels, core_count = label_components(core)
        core_sizes = np.array([int((core_labels == i).sum()) for i in range(1, core_count + 1)])
        if core_sizes.max() < 0.72 * core_sizes.sum():
            log(f"  mask {tag}: splits into {core_count} parts when eroded")
            return MASK_RETRY, None, None, {}
    alpha = np.where(keep, alpha, 0.0)
    rgba = arr.copy()
    rgba[:, :, 3] = alpha * 255.0
    return MASK_OK, Image.fromarray(rgba.astype(np.uint8)), alpha, {"clip_cut": clip_cut}


def mask_boundary_contrast(rgb: Image.Image, keep: np.ndarray,
                           step: int = 4, quantile: float = 0.5) -> Optional[float]:
    """Colour difference (0-255) between points `step` px inside and outside the
    mask boundary, sampled all along the boundary. Low means the mask cuts
    through background instead of around an object. The default is the median, so
    one panel seam or shadow cannot carry a slab through; a low quantile answers
    the other question - "is part of the outline not on an edge at all". None when
    the mask is too small to judge."""
    ys, xs = np.nonzero(keep & ~erode(keep, 1))
    if len(ys) < 40:
        return None
    blur = np.asarray(rgb.filter(ImageFilter.BoxBlur(2))).astype(np.float32)
    h, w = keep.shape
    cy, cx = float(ys.mean()), float(xs.mean())
    dx, dy = xs - cx, ys - cy
    norm = np.sqrt(dx * dx + dy * dy) + 1e-6
    ux, uy = dx / norm, dy / norm

    def sample(py, px):
        py = np.clip(np.round(py).astype(int), 0, h - 1)
        px = np.clip(np.round(px).astype(int), 0, w - 1)
        return blur[py, px]

    inside = sample(ys - step * uy, xs - step * ux)
    outside = sample(ys + step * uy, xs + step * ux)
    return float(np.quantile(np.abs(inside - outside).mean(axis=1), quantile))


def object_stats(rgba: Image.Image, alpha: np.ndarray) -> Dict[str, float]:
    arr = np.asarray(rgba).astype(np.float32)
    rgb = arr[:, :, :3] / 255.0
    sel = alpha > 0.5
    hsv = rgb_to_hsv(rgb)
    sat = float(hsv[:, :, 1][sel].mean()) if sel.any() else 0.0
    mirrored = rgb[:, ::-1, :]
    mirrored_sel = sel[:, ::-1]
    both = sel & mirrored_sel
    if both.sum() > 40:
        asym = float(np.abs(rgb - mirrored)[both].mean() * 255.0)
    else:
        asym = 0.0
    return {"sat": sat, "asym": asym}


def flip_cover(alpha: np.ndarray) -> float:
    """Share of the silhouette that the mirrored cutout covers.

    `alpha` is the mask cropped to the silhouette's bounding box, which is what
    flip mirrors. 1.0 means the mirror lands exactly on the original outline.
    """
    sel = alpha > 0.5
    total = float(sel.sum())
    if total <= 0.0:
        return 0.0
    return float((sel & sel[:, ::-1]).sum()) / total


def scale_cover(alpha: np.ndarray, factor: float = SCALE_FACTOR) -> float:
    """Share of the silhouette that the enlarged copy covers.

    Mirrors try_op: the copy is resized by `factor` and centred on the original.
    """
    sel = alpha > 0.5
    total = float(sel.sum())
    if total <= 0.0:
        return 0.0
    oh, ow = sel.shape
    nw, nh = int(ow * factor), int(oh * factor)
    if nw < 2 or nh < 2:
        return 0.0
    big = np.asarray(Image.fromarray((sel * 255).astype(np.uint8)).resize(
        (nw, nh), Image.LANCZOS)) > 127
    canvas = np.zeros((nh, nw), bool)
    dx, dy = int(round((nw - ow) / 2.0)), int(round((nh - oh) / 2.0))
    sx, sy = max(0, -dx), max(0, -dy)
    cx, cy = max(0, dx), max(0, dy)
    hh, ww = min(oh - sy, nh - cy), min(ow - sx, nw - cx)
    if hh <= 0 or ww <= 0:
        return 0.0
    canvas[cy:cy + hh, cx:cx + ww] = sel[sy:sy + hh, sx:sx + ww]
    return float((canvas & big).sum()) / total


def circular_hue(hsv: np.ndarray, sel: np.ndarray) -> float:
    if not sel.any():
        return 0.0
    ang = hsv[:, :, 0][sel] * 2 * np.pi
    wgt = hsv[:, :, 1][sel]
    x = float((np.cos(ang) * wgt).sum())
    y = float((np.sin(ang) * wgt).sum())
    if abs(x) < 1e-6 and abs(y) < 1e-6:
        return 0.0
    return (np.arctan2(y, x) / (2 * np.pi)) % 1.0


def hue_gap(a: float, b: float) -> float:
    return min(abs(a - b), 1 - abs(a - b))


def recolor_patch(rgba: Image.Image, alpha: np.ndarray, used_hues: List[float]) -> Tuple[Image.Image, float]:
    arr = np.asarray(rgba).astype(np.float32)
    rgb = arr[:, :, :3] / 255.0
    hsv = rgb_to_hsv(rgb)
    sel = alpha > 0.5
    cur = circular_hue(hsv, sel)
    fresh = [h for h in RECOLOR_HUES if all(hue_gap(h, u) > 0.12 for u in used_hues)]
    pool = fresh or RECOLOR_HUES
    target = max(pool, key=lambda h: hue_gap(h, cur))
    new = hsv.copy()
    new[:, :, 0] = target
    new[:, :, 1] = np.clip(hsv[:, :, 1] * 1.45 + 0.32, 0.4, 0.95)
    out = hsv_to_rgb(new)
    arr[:, :, :3] = np.where(sel[:, :, None], out, arr[:, :, :3])
    return Image.fromarray(arr.astype(np.uint8)), target


def find_duplicate_spot(
    base_arr: np.ndarray,
    edges: np.ndarray,
    obj_box: Tuple[int, int, int, int],
    alpha_local: np.ndarray,
    occupied: List[Tuple[int, int, int, int]],
) -> Optional[Tuple[int, int]]:
    h, w = base_arr.shape[:2]
    x0, y0, x1, y1 = obj_box
    ow, oh = x1 - x0, y1 - y0
    inside = alpha_local > 0.5
    if inside.shape != (oh, ow):
        return None
    bg = base_arr[y0:y1, x0:x1][~inside]
    if bg.size < 30:
        return None
    src_mean = bg.mean(axis=0)
    src_edge = float(edges[y0:y1, x0:x1][~inside].mean())
    best = None
    best_score = 1e9
    for gap in (1.15, 1.35, 1.6):
        for dx, dy in ((ow * gap, 0), (-ow * gap, 0), (0, oh * gap), (0, -oh * gap),
                       (ow * gap, oh * gap), (-ow * gap, oh * gap)):
            nx0 = int(round(x0 + dx))
            ny0 = int(round(y0 + dy))
            nx1, ny1 = nx0 + ow, ny0 + oh
            if nx0 < 8 or ny0 < 8 or nx1 > w - 8 or ny1 > h - 8:
                continue
            rect = (nx0, ny0, nx1, ny1)
            if any(overlaps(rect, o, pad=14) for o in occupied):
                continue
            if overlaps(rect, obj_box, pad=6):
                continue
            tgt = base_arr[ny0:ny1, nx0:nx1, :]
            tgt_edge = float(edges[ny0:ny1, nx0:nx1].mean())
            if tgt_edge > src_edge * 1.25 + 4:
                continue
            dist = float(np.linalg.norm(tgt.reshape(-1, 3).mean(axis=0) - src_mean))
            score = dist + max(0.0, tgt_edge - src_edge) * 2.5
            if score < best_score:
                best_score = score
                best = (nx0, ny0)
    if best is None or best_score > 55:
        return None
    return best


def overlaps(a: Tuple[int, int, int, int], b: Tuple[int, int, int, int], pad: int = 0) -> bool:
    return not (
        a[2] + pad <= b[0] or b[2] + pad <= a[0] or a[3] + pad <= b[1] or b[3] + pad <= a[1]
    )


def _mostly_inside(inner: Tuple[int, int, int, int], outer: Tuple[int, int, int, int],
                   frac: float = 0.6) -> bool:
    """True when at least frac of inner's area lies inside outer."""
    ix = min(inner[2], outer[2]) - max(inner[0], outer[0])
    iy = min(inner[3], outer[3]) - max(inner[1], outer[1])
    if ix <= 0 or iy <= 0:
        return False
    area = max(1, (inner[2] - inner[0]) * (inner[3] - inner[1]))
    return (ix * iy) / float(area) >= frac


def place(base: Image.Image, patch: Image.Image, pos: Tuple[int, int]) -> Tuple[Image.Image, np.ndarray]:
    """Alpha-composite patch at pos; returns new image and the placed alpha footprint."""
    out = base.copy()
    out.paste(patch, pos, patch)
    a = np.asarray(patch)[:, :, 3].astype(np.float32) / 255.0
    return out, a


def measure(before: np.ndarray, after: np.ndarray, footprint: np.ndarray, pos: Tuple[int, int]) -> Dict:
    h, w = before.shape[:2]
    x, y = pos
    ph, pw = footprint.shape
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(w, x + pw), min(h, y + ph)
    if x1 <= x0 or y1 <= y0:
        return {"area": 0, "mean": 0.0}
    sub_a = before[y0:y1, x0:x1]
    sub_b = after[y0:y1, x0:x1]
    fp = footprint[y0 - y:y1 - y, x0 - x:x1 - x]
    sel = fp > 0.35
    if not sel.any():
        return {"area": 0, "mean": 0.0}
    diff = np.abs(sub_a - sub_b).max(axis=2)
    changed = sel & (diff > 8)
    return {
        "area": int(changed.sum()),
        "mean": float(diff[sel].mean()),
        "box": (x0, y0, x1, y1),
    }


def measure_at_reference(before: Image.Image, after: Image.Image, box) -> Dict:
    """How much of this edit survives being scaled down to play size.

    Everything upstream measures on the 1600x1200 original, where a thin ring from
    a 1.24x scale is plainly there. A phone frame is about 320 px wide, and at that
    scale the same edit can come down to a couple of hundred changed pixels, which
    reads as nothing being different rather than as a difference.
    """
    width, height = before.size
    ref_h = int(round(height * REF_WIDTH / width))
    scale = REF_WIDTH / width
    small_a = np.asarray(before.resize((REF_WIDTH, ref_h), Image.LANCZOS)).astype(np.int16)
    small_b = np.asarray(after.resize((REF_WIDTH, ref_h), Image.LANCZOS)).astype(np.int16)
    x0 = max(0, int(box[0] * scale))
    y0 = max(0, int(box[1] * scale))
    x1 = min(REF_WIDTH, int(box[2] * scale))
    y1 = min(ref_h, int(box[3] * scale))
    if x1 <= x0 or y1 <= y0:
        return {"px": 0, "mean": 0.0}
    delta = np.abs(small_a[y0:y1, x0:x1] - small_b[y0:y1, x0:x1]).max(axis=2)
    return {"px": int((delta > 16).sum()), "mean": float(delta.mean())}




def write_patches(scene_id: str, edited: Image.Image, diffs: List[Dict]) -> None:
    """Cut one lossless PNG per difference out of the edited picture.

    Shipping the clean base plus these rectangles instead of a second full
    picture keeps a ready-made answer key off the disk, and lets the browser
    compose any subset by simply stacking the patches it is given.
    """
    width, height = edited.size
    for index, diff in enumerate(diffs):
        px0, py0, px1, py1 = patch_geometry(diff["box"], width, height)
        name = f"{scene_id}_p{index}.png"
        edited.crop((px0, py0, px1, py1)).save(OUT_DIR / name)
        diff["patch"] = name
        diff["at"] = [px0, py0]
        diff["size"] = [px1 - px0, py1 - py0]


def build_level(scene: Dict[str, str], force: bool = False,
                max_candidates: int = MAX_CANDIDATES) -> Optional[Dict]:
    scene_id = scene["id"]
    base_path = WORK_DIR / f"{scene_id}_base.png"
    obj_path = WORK_DIR / f"{scene_id}_objects.json"
    if not base_path.exists() or not obj_path.exists():
        log(f"build {scene_id}: missing base or proposals")
        return None
    base = Image.open(base_path).convert("RGB")
    w, h = base.size
    base_arr = to_array(base)
    edges = edge_energy(base_arr.mean(axis=2))
    proposals = json.loads(obj_path.read_text())

    ranked = []
    for p in proposals:
        x0, y0, x1, y1 = p["box"]
        area = (x1 - x0) * (y1 - y0)
        if area < MIN_OBJ_AREA or area > MAX_OBJ_AREA:
            continue
        # Whole-frame proposals first: they name the most salient objects.
        # Tile proposals fill the gaps when those are not enough.
        ranked.append(((1 if p.get("tile") else 0, abs(area - 0.02)), p))
    ranked.sort(key=lambda t: t[0])
    # Every size-valid proposal is on the table. The loop below stops as soon as
    # there are enough usable cutouts, so the extra rows only matter for crowded
    # scenes where most proposals fail.
    ranked = [p for _, p in ranked]
    if len(ranked) < DIFFS_PER_LEVEL:
        log(f"build {scene_id}: only {len(ranked)} size-valid candidates")
        return None

    candidates = []
    failures = 0
    clean_count = 0
    for i, prop in enumerate(ranked):
        # Once five objects are in hand there is no need to keep hunting for
        # options; short of five, keep going (a scene that cannot find five
        # objects will not become a level).
        limit = MAX_MASK_FAILURES if len(candidates) >= DIFFS_PER_LEVEL else MAX_MASK_FAILURES * 2
        if failures >= limit:
            break
        # Stop at max_candidates once five clean cutouts are in hand. If the
        # clean ones are short, spend a few more calls looking for them rather
        # than settling for masks the vision box cut through.
        if len(candidates) >= max_candidates and (
                clean_count >= DIFFS_PER_LEVEL
                or len(candidates) >= max_candidates + CLEAN_HUNT_EXTRA):
            break
        if prop["name"] in MANUAL_SKIPS.get(scene_id, ()):
            # Rejected by a human looking at a finished level (see MANUAL_SKIPS).
            continue
        # Every cutout costs one rate-limited connector call, so a proposal that is
        # mostly inside an object already cut out (the vision model naming the same
        # thing twice) is skipped before a call is spent on it. Merely touching a
        # neighbour is not enough to skip: on a crowded table the valid objects do
        # sit close together, and the spread selection downstream sorts that out.
        rough = expand_box(prop["box"], w, h, 0.0)
        if any(_mostly_inside(rough, c["box"]) or _mostly_inside(c["box"], rough)
               for c in candidates):
            continue
        got = extract_mask(scene_id, i, base, prop["box"])
        if not got:
            failures += 1
            continue
        rgba, alpha, box, info = got
        bb = bbox_of(alpha > 0.5)
        if bb is None:
            failures += 1
            continue
        obj_box = (box[0] + bb[0], box[1] + bb[1], box[0] + bb[2], box[1] + bb[3])
        frac = (obj_box[2] - obj_box[0]) * (obj_box[3] - obj_box[1]) / float(w * h)
        if frac < MIN_OBJ_AREA * 0.6 or frac > MAX_OBJ_AREA:
            failures += 1
            continue
        stats = object_stats(rgba, alpha)
        alpha_local = alpha[bb[1]:bb[3], bb[0]:bb[2]]
        rgba_local = rgba.crop(bb)
        candidates.append({
            "name": prop["name"],
            "note": prop["note"],
            "box": obj_box,
            "rgba": rgba_local,
            "alpha": alpha_local,
            "stats": stats,
            "info": info,
        })
        if is_clean_outline(info):
            clean_count += 1
    if failures >= MAX_MASK_FAILURES:
        log(f"build {scene_id}: {failures} proposals failed")
    if len(candidates) < DIFFS_PER_LEVEL:
        log(f"build {scene_id}: only {len(candidates)} usable cutouts")
        return None

    # Choose five well separated objects. Some scenes (a pegboard wall, a packed
    # greenhouse shelf) simply have everything sitting close together, so the
    # spread requirement relaxes in steps rather than failing the whole level.
    def area_key(c: Dict) -> float:
        return abs((c["box"][2] - c["box"][0]) * (c["box"][3] - c["box"][1]) / float(w * h) - 0.018)

    def pick(pool: List[Dict]) -> List[Dict]:
        ranked_pool = sorted(pool, key=area_key)
        got: List[Dict] = []
        for separation, pad_ratio in ((MIN_SEPARATION, 0.010), (0.075, 0.006),
                                      (0.045, 0.003), (0.02, 0.002), (0.0, 0.001)):
            got = _select_spread(ranked_pool, w, separation * w, int(pad_ratio * w))
            if len(got) == DIFFS_PER_LEVEL:
                break
            log(f"build {scene_id}: only {len(got)} objects at separation {separation}")
        return got

    # A level may end up with several differences close together: a round only
    # ever uses a well separated subset (see _pick_spread_diffs in the game
    # module), so the asset just needs five distinct, non-overlapping objects.
    clean = prefer_clean_outlines(candidates)
    if len(clean) < len(candidates):
        log(f"build {scene_id}: {len(candidates) - len(clean)} weak-outline cutout(s) set aside")
    ordered = sorted(clean, key=area_key)
    chosen = pick(clean)
    if len(chosen) < DIFFS_PER_LEVEL and len(clean) < len(candidates):
        # The clean cutouts crowd each other; a weak outline is better than no
        # level at all, so fall back to every cutout.
        ordered = sorted(candidates, key=area_key)
        chosen = pick(candidates)
    if len(chosen) < DIFFS_PER_LEVEL:
        log("build %s: could not separate %d objects from %d cutouts: %s"
            % (scene_id, DIFFS_PER_LEVEL, len(candidates),
               "; ".join("%s %s" % (c["name"], tuple(int(v) for v in c["box"]))
                         for c in candidates)))
        return None

    slot_ops = ["duplicate", "recolor", "flip", "scale", "recolor"]
    fallbacks = {
        "duplicate": ["scale", "recolor", "flip"],
        "recolor": ["flip", "scale", "duplicate"],
        "flip": ["recolor", "scale", "duplicate"],
        "scale": ["recolor", "flip", "duplicate"],
    }

    result = base.copy()
    occupied = [c["box"] for c in chosen]
    used_boxes: List[Tuple[int, int, int, int]] = []
    used_ids: set = set()
    diffs: List[Dict] = []
    used_ops: List[str] = []
    used_hues: List[float] = []

    def place_one(cand: Dict, slot: int, blocked: List[Tuple[int, int, int, int]]):
        wanted = [slot_ops[slot]] + fallbacks[slot_ops[slot]]
        if used_ops.count("recolor") >= 2 and "recolor" in wanted:
            wanted = [op for op in wanted if op != "recolor"] + ["recolor"]
        if cand["note"] == "duplicable" and "duplicate" not in wanted:
            wanted = ["duplicate"] + wanted
        for op in wanted:
            block_list = blocked + every_box if op == "duplicate" else blocked
            attempt = try_op(op, cand, base, result, base_arr, edges, block_list, w, h, used_hues)
            if not attempt:
                continue
            trial = attempt[0]
            full = measure(base_arr, to_array(trial), attempt[1], attempt[2])
            if full["area"] < MIN_DIFF_PIXELS * w * h or full["mean"] < MIN_VISIBLE_DIFF:
                log("  %s %s: too subtle at full size (area=%d mean=%.1f)"
                    % (cand["name"], attempt[3], full["area"], full["mean"]))
                continue
            # Full resolution is not how anyone plays. A 1.24x scale or a mirrored
            # near-symmetric object is obvious across 1600 px and can be a smudge on
            # a phone, so an edit also has to survive the reference downscale.
            small = measure_at_reference(base, trial, full["box"])
            if small["px"] < MIN_REF_PX or small["mean"] < MIN_REF_MEAN:
                log("  %s %s: too subtle at %dpx (px=%d mean=%.1f)"
                    % (cand["name"], attempt[3], REF_WIDTH, small["px"], small["mean"]))
                continue
            return attempt, full, small
        return None

    # The well separated five are tried first. An object whose every edit is too
    # subtle to pass is swapped for the next best cutout that collides with
    # nothing already placed, instead of failing the whole level over one dud.
    # Candidates carry numpy arrays, so membership is tested by identity: a
    # plain "in" would compare arrays element-wise and raise.
    chosen_ids = {id(c) for c in chosen}
    ordered_ids = {id(c) for c in ordered}
    # A duplicate has to land on empty background. Blocking only the objects that
    # already carry a difference let a copy land on a neighbour that happened not
    # to be one of the five (a clock pasted over another clock, a canister lid
    # pasted over a bottle), so the copy is kept clear of every cutout the scene
    # yielded and of every box the vision model proposed - including objects
    # whose own cutout failed and that therefore are not candidates at all.
    every_box = [c["box"] for c in candidates] + [expand_box(p["box"], w, h, 0.0) for p in ranked]
    queue = (list(chosen)
             + [c for c in ordered if id(c) not in chosen_ids]
             + [c for c in candidates if id(c) not in ordered_ids and id(c) not in chosen_ids])
    for slot in range(DIFFS_PER_LEVEL):
        found = None
        for cand in queue:
            if id(cand) in used_ids:
                continue
            if any(overlaps(cand["box"], box, pad=2) for box in used_boxes):
                continue
            if any(overlaps(cand["box"], c["box"], pad=2)
                   for c in chosen if id(c) not in used_ids and c is not cand):
                continue
            found = place_one(cand, slot, occupied + [cand["box"]])
            if found:
                break
            log("build %s: no usable op for %s, trying another object"
                % (scene_id, cand["name"]))
        if not found:
            log("build %s: no usable object for slot %d" % (scene_id, slot))
            return None

        placed, stats, shown = found

        placed_box = placed[4]
        if len(placed) > 5:
            used_hues.append(placed[5])
        result, footprint, pos, kind = placed[0], placed[1], placed[2], placed[3]
        used_ids.add(id(cand))
        used_boxes.extend([cand["box"], placed_box])
        occupied.extend([cand["box"], placed_box])

        bx0, by0, bx1, by1 = stats["box"]
        diffs.append({
            "name": cand["name"],
            "kind": kind,
            "box": [
                round(bx0 / w, 5), round(by0 / h, 5), round(bx1 / w, 5), round(by1 / h, 5),
            ],
            "ref_px": shown["px"],
            "ref_mean": round(shown["mean"], 2),
        })
        used_ops.append(kind)
        log("build %s: %s -> %s area=%d mean=%.1f | at %dpx px=%d mean=%.1f"
            % (scene_id, cand["name"], kind, stats["area"], stats["mean"],
               REF_WIDTH, shown["px"], shown["mean"]))

    a_img = base.resize(FINAL_SIZE, Image.LANCZOS)
    b_img = result.resize(FINAL_SIZE, Image.LANCZOS)
    a_img.save(OUT_DIR / f"{scene_id}_a.jpg", quality=JPEG_QUALITY, subsampling=0)
    write_patches(scene_id, b_img, diffs)
    a_img.save(WORK_DIR / f"{scene_id}_preview_a.jpg", quality=88)
    b_img.save(WORK_DIR / f"{scene_id}_preview_b.jpg", quality=88)
    return {
        "id": scene_id,
        "title": scene["title"],
        "a": f"{scene_id}_a.jpg",
        "diffs": diffs,
        "ops": used_ops,
    }


def _select_spread(candidates: List[Dict], w: int, min_gap: float, pad: int,
                    want: int = DIFFS_PER_LEVEL) -> List[Dict]:
    """Pick up to `want` objects that neither overlap nor crowd each other.

    A plain greedy pass loses sets that exist: when one object overlaps two
    others and happens to come first, it blocks both and the pass ends one short
    even though dropping it would have given a full set. With a dozen or two
    candidates an exact search is cheap, so do that (with a node budget) and
    return the best set found.
    """
    chosen: List[Dict] = []
    best: List[Dict] = []
    budget = [200000]

    def compatible(cand: Dict) -> bool:
        cx = (cand["box"][0] + cand["box"][2]) / 2.0
        cy = (cand["box"][1] + cand["box"][3]) / 2.0
        for c in chosen:
            if overlaps(cand["box"], c["box"], pad=pad):
                return False
            ox = (c["box"][0] + c["box"][2]) / 2.0
            oy = (c["box"][1] + c["box"][3]) / 2.0
            if ((cx - ox) ** 2 + (cy - oy) ** 2) ** 0.5 < min_gap:
                return False
        return True

    def search(start: int) -> bool:
        nonlocal best
        if len(chosen) > len(best):
            best = list(chosen)
        if len(chosen) == want:
            return True
        for index in range(start, len(candidates)):
            budget[0] -= 1
            if budget[0] <= 0:
                return False
            cand = candidates[index]
            if not compatible(cand):
                continue
            chosen.append(cand)
            if search(index + 1):
                return True
            chosen.pop()
        return False

    search(0)
    return best


def try_op(op, cand, base, current, base_arr, edges, occupied, w, h, used_hues):
    rgba = cand["rgba"]
    alpha = cand["alpha"]
    box = cand["box"]
    ow, oh = box[2] - box[0], box[3] - box[1]

    # Mirroring or enlarging a cutout that the vision box chopped pastes the cut
    # edge into the picture as a straight line (a clock face with a flat top, a
    # board with one side shaved off). Recolor and duplicate still work on those
    # cutouts; flip and scale do not.
    clean = is_clean_outline(cand.get("info") or {})

    if op == "flip":
        if (cand["stats"]["asym"] < 16 or flip_cover(alpha) < FLIP_MIN_COVER
                or not clean):
            return None
        patch = rgba.transpose(Image.FLIP_LEFT_RIGHT)
        pos = (box[0], box[1])
        out, fp = place(current, patch, pos)
        return out, fp, pos, "flip", box

    if op == "recolor":
        patch, hue = recolor_patch(rgba, alpha, used_hues)
        pos = (box[0], box[1])
        out, fp = place(current, patch, pos)
        return out, fp, pos, "recolor", box, hue

    if op == "scale":
        if scale_cover(alpha) < SCALE_MIN_COVER or not clean:
            return None
        factor = SCALE_FACTOR
        nw, nh = int(ow * factor), int(oh * factor)
        if nw < 8 or nh < 8:
            return None
        patch = rgba.resize((nw, nh), Image.LANCZOS)
        cx = (box[0] + box[2]) / 2.0
        cy = (box[1] + box[3]) / 2.0
        pos = (int(round(cx - nw / 2)), int(round(cy - nh / 2)))
        if pos[0] < 0 or pos[1] < 0 or pos[0] + nw > w or pos[1] + nh > h:
            return None
        new_box = (pos[0], pos[1], pos[0] + nw, pos[1] + nh)
        if any(overlaps(new_box, o, pad=6) for o in occupied if o != box):
            return None
        out, fp = place(current, patch, pos)
        return out, fp, pos, "scale", new_box

    if op == "duplicate":
        spot = find_duplicate_spot(base_arr, edges, box, alpha, occupied)
        if not spot:
            return None
        pos = spot
        new_box = (pos[0], pos[1], pos[0] + ow, pos[1] + oh)
        out, fp = place(current, rgba, pos)
        return out, fp, pos, "duplicate", new_box

    return None


def load_manifest() -> Dict:
    if MANIFEST.exists():
        return json.loads(MANIFEST.read_text())
    return {"version": 1, "size": list(FINAL_SIZE), "levels": []}


def save_manifest(data: Dict) -> None:
    data["levels"].sort(key=lambda lv: [s["id"] for s in SCENES].index(lv["id"]))
    MANIFEST.write_text(json.dumps(data, ensure_ascii=False, indent=2))


def _safe_build(scene: Dict[str, str], force: bool,
                 max_candidates: int = MAX_CANDIDATES) -> Optional[Dict]:
    try:
        return build_level(scene, force=force, max_candidates=max_candidates)
    except Exception as exc:  # keep going, report at the end
        log(f"build {scene['id']}: FAILED {exc}")
        return None


def _store_level(manifest: Dict, level: Dict) -> None:
    manifest["levels"] = [lv for lv in manifest["levels"] if lv["id"] != level["id"]]
    manifest["levels"].append(level)
    save_manifest(manifest)


def stage_build(only: Optional[str] = None, force: bool = False,
                ids: Optional[str] = None, jobs: int = 1,
                max_candidates: int = MAX_CANDIDATES) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    manifest = load_manifest()
    done = {lv["id"] for lv in manifest["levels"]}
    pending = []
    for scene in _scene_list(only, ids):
        if scene["id"] in done:
            if not force:
                log(f"build {scene['id']}: already in manifest")
                continue
            # A forced rebuild replaces the level. Drop the old entry first, so a
            # rebuild that fails leaves no stale level behind pretending to be good.
            manifest["levels"] = [lv for lv in manifest["levels"] if lv["id"] != scene["id"]]
            save_manifest(manifest)
        pending.append(scene)

    # Levels are built in parallel, but they are merged into the manifest one at a
    # time on this thread, so two builders never write the manifest at once. Each
    # level is stored the moment it is finished: a long batch that gets interrupted
    # keeps everything it already built.
    def finish(level: Optional[Dict]) -> None:
        if not level:
            return
        _store_level(manifest, level)
        log(f"build {level['id']}: OK ({len(level['diffs'])} diffs, ops={level['ops']})")

    if jobs <= 1 or len(pending) <= 1:
        for scene in pending:
            finish(_safe_build(scene, force, max_candidates))
    else:
        with ThreadPoolExecutor(max_workers=jobs) as pool:
            for level in pool.map(
                lambda scene: _safe_build(scene, force, max_candidates), pending
            ):
                finish(level)
    log(f"manifest now has {len(manifest['levels'])} levels")


# --------------------------------------------------------------------------
# stage: verify
# --------------------------------------------------------------------------

def compose_edited(level: Dict) -> Image.Image:
    """Rebuild the fully edited picture from the clean base plus every patch."""
    base = Image.open(OUT_DIR / level["a"]).convert("RGB")
    for diff in level["diffs"]:
        patch = Image.open(OUT_DIR / diff["patch"]).convert("RGB")
        base.paste(patch, tuple(diff["at"]))
    return base


def stage_patches() -> None:
    """Migrate an existing base+edited pair to base+patch assets."""
    manifest = load_manifest()
    levels = manifest.get("levels", [])
    if not levels:
        log("patches: manifest is empty")
        return
    migrated = 0
    for level in levels:
        if all("patch" in d for d in level["diffs"]):
            log(f"patches {level['id']}: already migrated")
            continue
        edited_name = level.get("b")
        if not edited_name or not (OUT_DIR / edited_name).exists():
            log(f"patches {level['id']}: no edited picture to cut from, skip")
            continue
        edited = Image.open(OUT_DIR / edited_name).convert("RGB")
        write_patches(level["id"], edited, level["diffs"])
        level.pop("b", None)
        migrated += 1
        log(f"patches {level['id']}: wrote {len(level['diffs'])} patches")
    if migrated:
        manifest["version"] = 2
        save_manifest(manifest)
        log(f"patches: migrated {migrated} levels, manifest now version 2")

    removed = 0
    freed = 0
    for level in levels:
        edited_name = f"{level['id']}_b.jpg"
        path = OUT_DIR / edited_name
        if path.exists():
            freed += path.stat().st_size
            path.unlink()
            removed += 1
    log(f"patches: removed {removed} answer pictures, freed {freed / 1048576:.1f} MB")


def stage_verify() -> None:
    manifest = load_manifest()
    levels = manifest.get("levels", [])
    log(f"verifying {len(levels)} levels")
    bad = 0
    warned = 0
    for lv in levels:
        a_path = OUT_DIR / lv["a"]
        problems = []
        slab_notes: List[str] = []
        missing = [d["patch"] for d in lv["diffs"] if not (OUT_DIR / d["patch"]).exists()]
        if not a_path.exists():
            problems.append("missing base picture")
        elif missing:
            problems.append(f"missing patches: {', '.join(missing[:3])}")
        else:
            a = to_array(Image.open(a_path))
            b = to_array(compose_edited(lv))
            if a.shape != b.shape:
                problems.append(f"size mismatch {a.shape} vs {b.shape}")
            else:
                height, width = a.shape[:2]
                diff = np.abs(a - b).max(axis=2)
                mask = diff > 26
                boxes = []
                for d in lv["diffs"]:
                    x0, y0, x1, y1 = d["box"]
                    boxes.append((
                        max(0, int(x0 * width)), max(0, int(y0 * height)),
                        min(width, int(x1 * width)), min(height, int(y1 * height)),
                    ))
                allowed = np.zeros(mask.shape, bool)
                for x0, y0, x1, y1 in boxes:
                    allowed[y0:y1, x0:x1] = True

                # A single difference can break into several blobs (a long thin
                # object scaled up often does), so the real question is not "how
                # many blobs" but "is anything visible outside the recorded
                # boxes, and does every recorded box actually change".
                labels, count = label_components(mask)
                thresh = MIN_DIFF_PIXELS * width * height
                stray = []
                for i in range(1, count + 1):
                    sel = labels == i
                    area = int(sel.sum())
                    if area <= thresh:
                        continue
                    inside = float((sel & allowed).sum()) / float(area)
                    if inside < 0.8:
                        ys, xs = np.nonzero(sel)
                        stray.append(
                            f"{area}px at ({int(xs.min())},{int(ys.min())})"
                            f"-({int(xs.max())},{int(ys.max())}) only {inside:.0%} inside"
                        )
                if stray:
                    problems.append(f"{len(stray)} visible region(s) outside the recorded boxes: "
                                    + "; ".join(stray[:3]))
                for index, (x0, y0, x1, y1) in enumerate(boxes):
                    sub = mask[y0:y1, x0:x1]
                    if sub.size == 0 or sub.mean() < 0.05:
                        problems.append(f"diff {index} ({lv['diffs'][index]['name']}) barely changed")

                # Slab check. A recolour repaints the whole cutout in place, so
                # on the clean base the changed region's outline must separate
                # object from background. A duplicate pastes the cutout somewhere
                # new, so its outline has to be judged on the edited picture,
                # where the object exists at all. A region that is really a slab of
                # table or wall is solid, box shaped, and its outline runs through
                # background. Thresholds are conservative: this runs on finished
                # pictures, where a recolour may only change part of an object.
                # Flip and scale are skipped - the pixels they change lie inside
                # the object, not on its outline.
                a_img = Image.open(a_path).convert("RGB")
                b_img = compose_edited(lv)
                for index, (x0, y0, x1, y1) in enumerate(boxes):
                    diff = lv["diffs"][index]
                    if diff.get("kind") not in ("recolor", "duplicate"):
                        continue
                    px0, py0 = max(0, x0 - 8), max(0, y0 - 8)
                    px1, py1 = min(width, x1 + 8), min(height, y1 + 8)
                    sub_mask = mask[py0:py1, px0:px1]
                    if int(sub_mask.sum()) < 60:
                        continue
                    ys, xs = np.nonzero(sub_mask)
                    span = (int(xs.max()) - int(xs.min()) + 1) * (int(ys.max()) - int(ys.min()) + 1)
                    fill = float(sub_mask.sum()) / float(max(1, span))
                    ref = b_img if diff["kind"] == "duplicate" else a_img
                    score = mask_boundary_contrast(ref.crop((px0, py0, px1, py1)), sub_mask)
                    if score is None:
                        continue
                    if score < VERIFY_MIN_CONTRAST or (
                        fill >= MASK_REGION_FILL and score < VERIFY_SLAB_CONTRAST
                    ):
                        slab_notes.append(
                            f"diff {index} ({diff['name']}, {diff['kind']}) may be a slab "
                            f"of background (contrast {score:.1f}, fill {fill:.2f})"
                        )
        if problems:
            bad += 1
            log(f"  FAIL {lv['id']}: {'; '.join(problems)}")
        else:
            log(f"  ok   {lv['id']} ({len(lv['diffs'])} diffs, ops={lv.get('ops')})")
        # Heuristic hints only: a slab of background that slipped past the mask
        # rules looks like this, but a real low-contrast object looks the same,
        # so these are for a human to look at and never fail a level.
        if slab_notes:
            warned += 1
            log(f"  warn {lv['id']}: {'; '.join(slab_notes)}")
    log(f"verify done: {len(levels) - bad} ok, {bad} bad, {warned} with slab warnings")


def stage_prune() -> None:
    """Delete asset files in .find_diff/ that the manifest no longer references."""
    manifest = load_manifest()
    keep = {"manifest.json"}
    for lv in manifest.get("levels", []):
        keep.add(lv["a"])
        for diff in lv["diffs"]:
            keep.add(diff["patch"])
    removed = 0
    freed = 0
    for path in sorted(OUT_DIR.iterdir()):
        if not path.is_file() or path.name in keep:
            continue
        if path.suffix.lower() in (".jpg", ".jpeg", ".png"):
            freed += path.stat().st_size
            path.unlink()
            removed += 1
            log(f"prune: removed {path.name}")
    log(f"prune: removed {removed} unreferenced file(s), freed {freed / 1048576:.1f} MB")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("stage", choices=["base", "propose", "build", "patches", "prune", "verify", "all"])
    ap.add_argument("--only", default=None)
    ap.add_argument("--ids", default=None, help="comma separated scene ids")
    ap.add_argument("--jobs", type=int, default=1, help="scenes handled in parallel")
    ap.add_argument("--candidates", type=int, default=MAX_CANDIDATES,
                    help="usable cutouts gathered per level before picking five")
    ap.add_argument("--spread", action="store_true",
                    help="base: ask for more, clearly separated objects")
    ap.add_argument("--more", action="store_true",
                    help="propose: ask for additional objects and append them")
    ap.add_argument("--tiles", type=int, nargs="?", const=2, default=0,
                    help="propose: also ask per image tile (N x N, default 2) and merge the boxes")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    MASK_DIR.mkdir(parents=True, exist_ok=True)
    if args.stage in ("base", "all"):
        stage_base(args.only, args.force, args.ids, args.jobs, args.spread)
    if args.stage in ("propose", "all"):
        stage_propose(args.only, args.force, args.ids, args.jobs, args.more, args.tiles)
    if args.stage in ("build", "all"):
        stage_build(args.only, args.force, args.ids, args.jobs, args.candidates)
    if args.stage in ("patches", "all"):
        stage_patches()
    if args.stage in ("prune", "all"):
        stage_prune()
    if args.stage in ("verify", "all"):
        stage_verify()


if __name__ == "__main__":
    main()
