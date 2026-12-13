# PDF to Map

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE) [![Live demo](https://img.shields.io/badge/demo-pdfmap.impulsera.app-3b82f6)](https://pdfmap.impulsera.app/)

**Put any plan, drawing, scan or photo on a real map — in the browser.**
Upload an image or PDF, mark three or more matching points, and the document is warped onto the map with adjustable opacity. Export the result as a GeoTIFF.

**Live:** https://pdfmap.impulsera.app/ — press **Demo** to see it without uploading anything.

![PDF to Map: a rotated plan on the left, the same plan laid over the map on the right](docs/img/overview.png)

## Features

- **Images and PDFs** — PNG, JPEG, WebP, photos from a phone camera; PDF pages are rendered with pdf.js, with a page selector.
- **Point pairs** — click a point on the document, then the same point on the map. Points are numbered, draggable, and the overlay updates while you drag.
- **Five transformations** — similarity, affine, perspective (homography), 2nd-order polynomial and thin plate spline. *Auto* picks one from the number of points.
- **Error control** — RMS error in metres, a residual for every point, and automatic detection of the one point that spoils the fit.
- **Early preview** — the document appears on the map after the second pair, which makes the remaining points much easier to place.
- **Phone friendly** — a crosshair mode: move the view under the crosshair and press *Place point*, so your finger never covers the target.
- **Export** — GeoTIFF (Web Mercator, LKS94 or WGS84), PNG with a world file, and a JSON file with the control points and ready-to-run GDAL commands.
- **Private by default** — georeferencing runs entirely in the browser. The file is sent to the server only when you press *GeoTIFF*, and is not stored.
- **Three languages** — Lithuanian, English, Russian.
- **No build step, no framework** — plain ES modules, Leaflet and pdf.js.

## Screenshots

<table>
<tr>
<td width="68%"><b>A bad point is found automatically</b><br><img src="docs/img/outlier.png" alt='Point 3 is highlighted in red and the hint says "Check point #3"'></td>
<td width="32%"><b>Crosshair mode on a phone</b><br><img src="docs/img/mobile.png" alt='Stacked document and map panes with a crosshair and "Place point" buttons'></td>
</tr>
</table>

## How it works

```mermaid
flowchart LR
    A[Image / photo / PDF] --> B[Rasterise<br>canvas, pdf.js]
    B --> C[Point editor<br>document ↔ map]
    C --> D[georef-core<br>fit, residuals, RMS]
    D --> E[georef-warp<br>WebGL mesh]
    E --> F[Map overlay<br>Leaflet]
    D --> G[JSON / PNG + world file]
    D --> H[GDAL service] --> I[GeoTIFF]
```

1. The document is drawn to a canvas (PDF pages via pdf.js).
2. Point pairs are fitted in Web Mercator metres. Inputs are normalised first, so the least-squares systems stay well conditioned.
3. A 64×64 mesh is laid over the document, every vertex is pushed through the fitted transformation, and WebGL draws the triangles into a map-aligned canvas. One renderer serves every transformation type.
4. That canvas is shown as an ordinary image overlay, so panning, zooming and opacity cost nothing.

### Transformations

| Transformation | Min. points | Use it for |
|---|---|---|
| Similarity (shift, rotation, scale) | 2 | An accurate plan drawn to scale; also the early preview |
| **Affine** | **3** | Scans and PDFs of plans and drawings — the default |
| Perspective (homography) | 4 | A photo of a sheet taken at an angle |
| Polynomial, 2nd order | 6 | Old maps with mild distortion |
| Thin plate spline | 3 (useful from 5) | Crumpled sheets, stitched scans, local distortion |

With more points than the minimum the fit is least squares, and each point gets a residual: the distance between where it landed and where you put it. A plain residual is misleading, because least squares spreads one mistake over all points. The bad point is therefore found by leave-one-out: the point whose removal at least halves the RMS of the others is flagged.

## Quick start

```bash
git clone https://github.com/bulbasas/pdf-to-map.git
cd pdf-to-map
python -m http.server 8765 --directory web
```

Open http://127.0.0.1:8765/. Everything works except the *GeoTIFF* button, which needs the GDAL service:

```bash
docker compose up -d --build        # API on 127.0.0.1:8111
```

Then serve `web/` and proxy `/api/` to that port — see [`deploy/nginx-pdfmap.conf`](deploy/nginx-pdfmap.conf).

Tests:

```bash
node --test tests/core.test.mjs                                     # the math
python tests/api_smoke.py https://pdfmap.impulsera.app EPSG:3346 tps out.tif   # a live API
```

## Project layout

| Path | What |
|---|---|
| `web/js/georef-core.js` | The math: five transformations, residuals, RMS, outlier search. No DOM, no dependencies — runs in the browser and in Node |
| `web/js/georef-warp.js` | WebGL mesh warp into a map-aligned canvas. Independent of the map library |
| `web/js/app.js` | The editor: two panes, points, crosshair mode, address search, export |
| `web/js/i18n.js` | Translations (lt, en, ru) |
| `web/vendor/` | Leaflet 1.9.4 and pdf.js 3.11.174, unmodified |
| `server/app.py` | GeoTIFF export service: Python standard library + GDAL 3.12 in a container |
| `deploy/` | nginx config and a deploy script |
| [`docs/ANALYSIS.md`](docs/ANALYSIS.md) | Design notes: survey of existing tools, the math, browser versus server, architecture, plan |

## Export formats

| Format | Made by | Notes |
|---|---|---|
| **GeoTIFF** | server (GDAL) | RGBA, DEFLATE, tiled; EPSG:3857, EPSG:3346 (LKS94) or EPSG:4326; up to 8192 px per side |
| **PNG + PGW** | browser | The warped image with a world file (EPSG:3857); opens in QGIS |
| **JSON** | browser | Control points, transformation type, RMS, and `gdal_translate` / `gdalwarp` commands to reproduce the result |

So that the GeoTIFF matches the screen for every transformation, the browser does not send your raw points. It samples the already fitted transformation on a grid and sends those points: 2×2 for the linear types, 4×4 for the polynomial, 15×15 with thin plate spline for perspective and TPS.

## API

`POST /api/export/geotiff`

The body is one binary frame: a 4-byte big-endian length, a JSON object of that length, then the image (PNG or JPEG).

```json
{
  "name": "plan",
  "method": "order1",
  "srs": "EPSG:3346",
  "gcps": [[0, 0, 2814000.0, 7301000.0], [200, 0, 2814400.0, 7301000.0]],
  "bounds": [2814000.0, 7300800.0, 2814400.0, 7301000.0],
  "width": 200,
  "height": 100
}
```

- `method`: `order1`, `order2` or `tps`. `gcps`: `[pixelX, pixelY, X, Y]` with X and Y in EPSG:3857.
- Success returns `image/tiff`. Errors return `{"error": code, "message": text}` with one of `bad_request`, `too_large`, `busy`, `timeout`, `gdal_failed`, `internal`.
- Limits: 64 MB per request, two jobs at a time, 150 s per job.

`GET /api/health` returns the GDAL version.

## Deployment

`bash deploy/deploy.sh` copies `web/`, `server/` and `docker-compose.yml` to `/srv/pdfmap` on the server and rebuilds the container. Put the connection settings in `deploy/.env`, which is not tracked:

```bash
PDFMAP_HOST=user@server
PDFMAP_KEY=~/.ssh/key
PDFMAP_URL=https://your.domain/
```

The host nginx serves the static files and proxies `/api/` to the container on `127.0.0.1:8111`; TLS comes from Let's Encrypt. The container runs read-only, as an unprivileged user, with memory and CPU limits; nginx adds a per-address rate limit.

## Roadmap

- Save georeferences on the server and share them by link
- Import a saved JSON, crop by polygon, a magnifier for precise clicks
- Draw directly into the map layer (sharper at deep zoom); a MapLibre adapter
- A `<georef-editor>` web component and npm packages for embedding in other projects
- Tiles and Cloud Optimized GeoTIFF for very large sheets

## Notes

- The base maps (OpenStreetMap, Esri World Imagery) and the address search (Nominatim) are public services with usage policies. For heavy use, plug in your own sources.
- Accuracy is limited by the base map, typically 1–3 m, not by the math.

## Licence

[MIT](LICENSE) — use it, change it, ship it.

Third-party code: `web/vendor/` contains Leaflet 1.9.4 (BSD-2-Clause) and pdf.js 3.11.174 (Apache-2.0), unmodified and with their own copyright notices.
