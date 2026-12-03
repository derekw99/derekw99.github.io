# derekw99.github.io

Personal site of Huangxin (Derek) Wang. Static HTML, no build step.

- `index.html`: landing page with links to SML Molecules (`/sml-molecules/`, a separate repo with its own Pages) and Fractal Maps (`/fractal/`).
- `fractal/`: gallery of Newton, Mandelbrot and Julia Fractal Maps (`index.html`, `gallery.js`, `style.css`), the explanation page `maps.html`, `data/<type>.json` (per-map fields) and `img/<type>/*.jpg`.
- `tools/build_fractal_gallery.py`: regenerates `fractal/data/` and `fractal/img/` from a checkout of the private `derekw99/Fractal` repo:
  `python3 tools/build_fractal_gallery.py /path/to/Fractal` (needs Pillow).
