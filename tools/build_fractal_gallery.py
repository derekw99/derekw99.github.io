#!/usr/bin/env python3
"""Build the /fractal/ gallery data from a checkout of github.com/derekw99/Fractal.

For every map in Maps_Newton/, Maps_Man/ and Maps_Julia/ (a .json parameter file plus
a 1920x1080 .png written by GenFractal.py) this script
  * converts the PNG to a progressive JPEG (quality 80) in fractal/img/<type>/,
  * writes fractal/data/<type>.json with the fields the gallery page displays.
A map is filed under the map_type stored in its JSON, not under the folder it sits in.

Usage:  python3 tools/build_fractal_gallery.py /path/to/Fractal [--quality 80] [--force]
Needs:  Pillow.   Re-running only converts images that are missing or older than the PNG.
"""
import argparse, json, os, re, sys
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
    if not force and jpg.exists() and jpg.stat().st_mtime >= png.stat().st_mtime:
        return False
    im = Image.open(png).convert("RGB")
    jpg.parent.mkdir(parents=True, exist_ok=True)
    im.save(jpg, "JPEG", quality=quality, optimize=True, progressive=True, subsampling="4:2:0")
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("repo", type=Path)
    ap.add_argument("--quality", type=int, default=80)
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()

    entries = {t: [] for t in TYPES.values()}
    jobs = []
    for folder in FOLDERS:
        for jf in sorted((a.repo / folder).glob("*.json")):
            png = jf.with_suffix(".png")
            if not png.exists():
                print("no png for", jf, file=sys.stderr)
                continue
            j = json.load(open(jf))
            t = TYPES[j["map_type"]]
            name = j["gen_name"]
            jobs.append((png, OUT / "img" / t / f"{name}.jpg", a.quality, a.force))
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
            entries[t].append(e)

    with ProcessPoolExecutor() as ex:
        done = sum(ex.map(convert, jobs, chunksize=8))
    print(f"converted {done} of {len(jobs)} images")

    (OUT / "data").mkdir(parents=True, exist_ok=True)
    for t, lst in entries.items():
        lst.sort(key=lambda e: natural(e["id"]))
        (OUT / "data" / f"{t}.json").write_text(json.dumps(lst, separators=(",", ":")))
        print(t, len(lst), "maps")


if __name__ == "__main__":
    main()
