#!/usr/bin/env python3
"""Build the /fractal/ gallery data from a checkout of github.com/derekw99/Fractal.

For every map in Maps_Newton/, Maps_Man/ and Maps_Julia/ (a .json parameter file plus
a 1920x1080 .png written by GenFractal.py) this script
  * converts the PNG to a progressive JPEG (quality 80) in fractal/img/<type>/,
  * writes fractal/data/<type>.json with the fields the gallery page displays.
A map is filed under the map_type stored in its JSON, not under the folder it sits in.

Usage:
  python3 tools/build_fractal_gallery.py /path/to/Fractal            full rebuild of the three lists
  python3 tools/build_fractal_gallery.py /path/to/Fractal --new-only add the maps that are not listed yet
  python3 tools/build_fractal_gallery.py /path/to/Fractal --new-only --refresh NAME [NAME ...]
                                                                      ... and redo these (re-rendered) maps
  add --bump-version to change the ?v= cache-buster on the gallery assets
Options: --quality 80   --force (reconvert every image)   --allow-shrink
Needs:  Pillow.  An image is converted when its JPG is missing, when --force is given,
        or when the map is named in --refresh. File times are not compared, because a fresh
        git clone gives every file the same time.

Each list is sorted by file name (natural order: Poly2 < Poly10, 100 < 1000), so a map
and its zooms (same name, neighbouring numbers) sit next to each other. gallery.js sorts
the same way, so the order never depends on where a list came from.

The runner (run.py in the Fractal repo) calls this with --new-only --refresh <names> --bump-version.
"""
import argparse, datetime, json, os, re, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "fractal"
FOLDERS = ["Maps_Newton", "Maps_Man", "Maps_Julia"]
TYPES = {"Newton": "newton", "Man": "mandelbrot", "Julia": "julia"}


def r6(x):
    return float(f"{x:.6g}")


def nonzero(lst):
    """[[index, re, im], ...] for the non-zero entries of a coefficient list."""
    out = []
    for m, c in enumerate(lst or []):
        if c["re"] != 0 or c["im"] != 0:
            out.append([m, r6(c["re"]), r6(c["im"])])
    return out


def natural(s):
    return [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", s)]


def convert(args):
    png, jpg, quality, force = args
    if not force and jpg.exists():
        return False
    im = Image.open(png).convert("RGB")
    jpg.parent.mkdir(parents=True, exist_ok=True)
    im.save(jpg, "JPEG", quality=quality, optimize=True, progressive=True, subsampling="4:2:0")
    return True


def entry_for(j, folder, quality):
    t = TYPES[j["map_type"]]
    name = j["gen_name"]
    e = {
        "id": name,
        "img": f"img/{t}/{name}.jpg",
        "func_type": j["func_type"],
        "p": j["p"],
        "q": j["q"],
        "p_sym": j.get("p_sym", 0),
        "q_sym": j.get("q_sym", 0),
        "A": nonzero(j.get("A")),
        "B": nonzero(j.get("B")),
        "C": nonzero(j.get("C")),
        "center": [r6(j["center"]["re"]), r6(j["center"]["im"])],
        "width": r6(j["width"]),
        "height": r6(j["height"]),
        "size": [j["image_width"], j["image_height"]],
        "max_iter": j["max_iter"],
        "tolerance": j["tolerance"],
        "n_attractors": len(j.get("roots") or []),
        "source": folder,
    }
    if t == "mandelbrot":
        e["mapping"] = j["mapping"]
    if j.get("func_type") == "P":  # q is unused for a pure polynomial
        e["q"] = 0
    return t, e


def bump_version():
    """Change the ?v= / ASSET_VER cache-buster everywhere it is written."""
    new = datetime.datetime.now().strftime("%Y%m%d%H%M%S")
    pats = [
        (OUT / "gallery.js", r'(ASSET_VER = ")[^"]*(")'),
        (OUT / "index.html", r"(\?v=)[0-9A-Za-z]+"),
        (OUT / "maps.html", r"(\?v=)[0-9A-Za-z]+"),
        (ROOT / "index.html", r"(fractal/style\.css\?v=)[0-9A-Za-z]+"),
    ]
    for path, pat in pats:
        if not path.exists():
            continue
        txt = path.read_text()
        if "ASSET_VER" in pat:
            txt2 = re.sub(pat, lambda m: m.group(1) + new + m.group(2), txt)
        else:
            txt2 = re.sub(pat, lambda m: m.group(1) + new, txt)
        if txt2 != txt:
            path.write_text(txt2)
    print("VERSION", new)
    return new


def load_manifest(t):
    f = OUT / "data" / f"{t}.json"
    return json.loads(f.read_text()) if f.exists() else []


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("repo", type=Path)
    ap.add_argument("--quality", type=int, default=80)
    ap.add_argument("--force", action="store_true", help="reconvert every image")
    ap.add_argument("--new-only", action="store_true",
                    help="keep the existing lists and add the maps that are not in them yet")
    ap.add_argument("--refresh", nargs="*", default=[], metavar="NAME",
                    help="with --new-only: also redo these maps (they were re-rendered)")
    ap.add_argument("--bump-version", action="store_true", help="change the ?v= cache-buster")
    ap.add_argument("--allow-shrink", action="store_true",
                    help="allow a full rebuild to list fewer maps than the current lists")
    a = ap.parse_args()

    refresh = set(a.refresh)
    if a.refresh and not a.new_only:
        ap.error("--refresh needs --new-only")
    old = {t: load_manifest(t) for t in TYPES.values()}
    known = {e["id"] for lst in old.values() for e in lst}
    entries = {t: ({e["id"]: e for e in old[t]} if a.new_only else {}) for t in TYPES.values()}
    jobs = []
    added = []
    for folder in FOLDERS:
        for jf in sorted((a.repo / folder).glob("*.json")):
            if a.new_only and jf.stem in known and jf.stem not in refresh:
                continue  # already listed (and, in a partial checkout, its PNG may be absent)
            png = jf.with_suffix(".png")
            if not png.exists():
                print("no png for", jf, file=sys.stderr)
                continue
            try:
                j = json.load(open(jf))
                name = j["gen_name"]
                if a.new_only and name in known and name not in refresh:
                    continue
                t, e = entry_for(j, folder, a.quality)
            except (KeyError, ValueError) as exc:
                print("skipping", jf, "-", exc, file=sys.stderr)
                continue
            jobs.append((png, OUT / "img" / t / f"{name}.jpg", a.quality, a.force or name in refresh))
            entries[t][name] = e
            added.append(name)

    with ProcessPoolExecutor() as ex:
        done = sum(ex.map(convert, jobs, chunksize=8))
    print(f"converted {done} of {len(jobs)} images")

    if not a.new_only and not a.allow_shrink:
        before = sum(len(v) for v in old.values())
        after = sum(len(v) for v in entries.values())
        if after < before:
            sys.exit(f"refusing to shrink the lists from {before} to {after} maps "
                     f"(is this a partial checkout?). Use --new-only, or --allow-shrink.")

    (OUT / "data").mkdir(parents=True, exist_ok=True)
    for t, d in entries.items():
        lst = sorted(d.values(), key=lambda e: natural(e["id"]))
        (OUT / "data" / f"{t}.json").write_text(json.dumps(lst, separators=(",", ":")))
        print(t, len(lst), "maps")
    for name in added:
        print("ADDED", name)
    if a.bump_version and added:
        bump_version()


if __name__ == "__main__":
    main()
