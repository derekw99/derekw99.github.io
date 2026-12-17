#!/usr/bin/env python3
"""Build the /fractal/ gallery data from a checkout of github.com/derekw99/Fractal.

For every map in Maps_Newton/, Maps_Man/ and Maps_Julia/ (a .json parameter file plus
a 1920x1080 .png written by GenFractal.py) this script
  * converts the PNG to a progressive JPEG (quality 80) in fractal/img/<type>/,
  * writes fractal/data/<type>.json with the fields the gallery page displays.
A map is filed under the map_type stored in its JSON, not under the folder it sits in.
The map JSON ``summary`` describes the colouring scheme. A short name of that
scheme is stored as ``color``. When the map JSON also has ``colors`` (one to
three sentences on the two dominant colours, and on black and white when they
appear), that string is stored as ``colors`` and the caption shows it. The
caption falls back to ``color`` when ``colors`` is missing.

Usage:
  python3 tools/build_fractal_gallery.py /path/to/Fractal            full rebuild of the three lists
  python3 tools/build_fractal_gallery.py /path/to/Fractal --new-only add the maps that are not listed yet
  python3 tools/build_fractal_gallery.py /path/to/Fractal --new-only --refresh NAME [NAME ...]
                                                                      ... and redo these (re-rendered) maps
  python3 tools/build_fractal_gallery.py /path/to/Fractal --colors-only
                                                                      copy ``colors`` onto every listed map; no images
  add --bump-version to change the ?v= cache-buster on the gallery assets
Options: --quality 80   --force (reconvert every image)   --allow-shrink
Needs:  Pillow.  An image is converted when its JPG is missing, when --force is given,
        or when the map is named in --refresh. File times are not compared, because a fresh
        git clone gives every file the same time.

Each list is sorted by file name (natural order: Poly2 < Poly10, 100 < 1000), so a map
and its zooms (same name, neighbouring numbers) sit next to each other. gallery.js sorts
the same way, so the order never depends on where a list came from.

The runner (run.py in the Fractal repo) calls this with --new-only --refresh <names> --bump-version.
That command rebuilds the named maps (images included). It also copies ``colors`` from
every listed map's JSON onto the gallery entry, without reconverting the other images.
"COLORS_CHANGED <n>" is how many entries gained, lost, or replaced that text.
--colors-only does the same copy and skips images entirely.

Analysis text: when the Fractal checkout has Maps_<Type>/analysis/<name>.md (written by
what_fractal.py), its text (without the version comment and the title line) goes into the
list entry as "analysis", and gallery.js shows it at the bottom of the description box.
This is refreshed for every listed map on every run, also with --new-only; the line
"ANALYSIS_CHANGED <n>" tells the runner whether anything changed. --analysis-only skips
the image work and only refreshes that text. --colors-only skips images and analysis.

fractal/selected/ is the HiRes Selected page (selected.json and thumbs). This
script does not write or delete that directory. A rebuild only replaces
fractal/data/<type>.json and the JPEGs under fractal/img/.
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


def colors_text(value):
    """The map JSON ``colors`` string, or None when it is missing or blank.

    The field is one to three plain sentences. Anything else is ignored so the
    caption can fall back to the short scheme name.
    """
    if not isinstance(value, str):
        return None
    text = " ".join(value.split())
    return text or None


def color_code(summary):
    """Short colour-scheme name from the map JSON ``summary`` paragraph.

    GenFractal summary_text writes one of two colour sentences, and has done
    so since the first version of that function. A Mandelbrot summary says the
    landing value is coloured by its direction, in 30 wedges. A Newton or Julia
    summary says each landing value takes an evenly spaced hue. Anything else
    is left unset so the caption can omit the line.
    """
    if not isinstance(summary, str) or not summary.strip():
        return None
    if "30 wedges" in summary or "coloured by the direction" in summary:
        return "direction wedges"
    if "evenly spaced hues" in summary or "colour of that landing value" in summary:
        return "landing hues"
    return None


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
    # Taken from the summary's colour sentence, not from map type, so a future
    # scheme shows up only when the summary actually describes it.
    color = color_code(j.get("summary"))
    if color:
        e["color"] = color
    # Per-map sentences. Absent on older JSON, so the caption keeps ``color``.
    colors = colors_text(j.get("colors"))
    if colors:
        e["colors"] = colors
    if t == "mandelbrot":
        e["mapping"] = j["mapping"]
    if j.get("func_type") == "P":  # q is unused for a pure polynomial
        e["q"] = 0
    return t, e


ANALYSIS_DIR = "analysis"


def analysis_text(repo, folder, name):
    f = repo / folder / ANALYSIS_DIR / (name + ".md")
    if not f.exists():
        return None
    lines = f.read_text(encoding="utf-8").splitlines()
    version = None
    out = []
    for ln in lines:
        m = re.match(r"^<!--\s*what_fractal\s+(\S+)", ln)
        if m:
            version = m.group(1)
            continue
        if ln.startswith("# ") and not out:
            continue
        out.append(ln)
    text = "\n".join(out).strip()
    return {"v": version, "md": text} if text else None


def map_json_path(repo, folder, name):
    """The source map JSON, using the gallery's source folder, then the three map folders."""
    if folder:
        direct = repo / folder / (name + ".json")
        if direct.is_file():
            return direct
    for d in FOLDERS:
        candidate = repo / d / (name + ".json")
        if candidate.is_file():
            return candidate
    return None


def attach_colors(entries, repo):
    """Copy each map JSON's ``colors`` string onto its list entry. No images.

    A missing file (a partial checkout) leaves the entry alone. A file with no
    ``colors`` string drops a stale one, so the caption falls back to ``color``.
    Returns how many entries changed.
    """
    changed = 0
    for d in entries.values():
        for name, e in d.items():
            path = map_json_path(repo, e.get("source", ""), name)
            if path is None:
                continue
            try:
                with open(path, encoding="utf-8") as f:
                    j = json.load(f)
            except (OSError, json.JSONDecodeError, ValueError) as exc:
                print("colors skip", path, "-", exc, file=sys.stderr)
                continue
            new = colors_text(j.get("colors"))
            if new is None:
                if "colors" in e:
                    del e["colors"]
                    changed += 1
            elif e.get("colors") != new:
                e["colors"] = new
                changed += 1
    return changed


def attach_analysis(entries, repo):
    """Put each map's analysis .md into its list entry. Returns how many entries changed."""
    changed = 0
    for t, d in entries.items():
        for name, e in d.items():
            new = analysis_text(repo, e.get("source", ""), name)
            if new is None:
                if "analysis" in e:
                    del e["analysis"]
                    changed += 1
            elif e.get("analysis") != new:
                e["analysis"] = new
                changed += 1
    return changed


def bump_version():
    """Change the ?v= / ASSET_VER cache-buster everywhere it is written."""
    new = datetime.datetime.now().strftime("%Y%m%d%H%M%S")
    pats = [
        (OUT / "gallery.js", r'(ASSET_VER = ")[^"]*(")'),
        (OUT / "selected.js", r'(ASSET_VER = ")[^"]*(")'),
        (OUT / "selected-menu.js", r'(ASSET_VER = ")[^"]*(")'),
        (OUT / "index.html", r"(\?v=)[0-9A-Za-z]+"),
        (OUT / "maps.html", r"(\?v=)[0-9A-Za-z]+"),
        (OUT / "selected.html", r"(\?v=)[0-9A-Za-z]+"),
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
    ap.add_argument("--analysis-only", action="store_true",
                    help="only refresh the analysis text of the listed maps (no images)")
    ap.add_argument("--colors-only", action="store_true",
                    help="refresh colors on every listed map from its JSON; do not reconvert images")
    ap.add_argument("--allow-shrink", action="store_true",
                    help="allow a full rebuild to list fewer maps than the current lists")
    a = ap.parse_args()

    if a.analysis_only or a.colors_only:
        a.new_only = True
    refresh = set(a.refresh)
    if a.refresh and not a.new_only:
        ap.error("--refresh needs --new-only")
    old = {t: load_manifest(t) for t in TYPES.values()}
    known = {e["id"] for lst in old.values() for e in lst}
    entries = {t: ({e["id"]: e for e in old[t]} if a.new_only else {}) for t in TYPES.values()}
    jobs = []
    added = []
    skip_images = a.analysis_only or a.colors_only
    for folder in ([] if skip_images else FOLDERS):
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

    # --colors-only leaves the analysis text alone. Every other run still refreshes it.
    n_analysis = 0
    if not a.colors_only or a.analysis_only:
        n_analysis = attach_analysis(entries, a.repo)
    print("ANALYSIS_CHANGED", n_analysis)

    # Same pass as --new-only --refresh: update colors from JSON, images untouched
    # except for the maps named in --refresh, which were rebuilt above.
    n_colors = attach_colors(entries, a.repo)
    print("COLORS_CHANGED", n_colors)

    # Only the three list files are replaced. fractal/selected/ stays as it is.
    (OUT / "data").mkdir(parents=True, exist_ok=True)
    for t, d in entries.items():
        lst = sorted(d.values(), key=lambda e: natural(e["id"]))
        (OUT / "data" / f"{t}.json").write_text(json.dumps(lst, separators=(",", ":")))
        print(t, len(lst), "maps")
    for name in added:
        print("ADDED", name)
    if a.bump_version and (added or n_analysis or n_colors):
        bump_version()


if __name__ == "__main__":
    main()
