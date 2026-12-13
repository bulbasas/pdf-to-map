# PDF to Map — design notes

*December 2026.* The goal: an embeddable module that takes an image or PDF, lets the user mark three or more matching points, and lays the document over a map with adjustable opacity.

These notes record why the project is built the way it is: what already exists, the math, the choice between browser and server, the storage format, the interface, and the plan.

> **Reliability of the survey.** Items marked **[✓]** were checked against the projects' own pages in December 2026. Unmarked items are from memory. Verify licences against each repository before depending on them.

## Contents

1. [Summary](#summary)
2. [Existing tools and libraries](#1-existing-tools-and-libraries)
3. [The math](#2-the-math)
4. [Is a GIS server needed?](#3-is-a-gis-server-needed)
5. [Storage and delivery](#4-storage-and-delivery)
6. [Interface](#5-interface)
7. [Stack and architecture](#6-stack-and-architecture)
8. [Plan and effort](#7-plan-and-effort)
9. [Risks and open questions](#8-risks-and-open-questions)
10. [Status](#9-status)

## Summary

A heavy GIS server is not needed. Georeferencing — the math, the warp and the display — runs entirely in the browser:

- a small transformation core of about 300 lines with no dependencies;
- a WebGL mesh warp;
- thin adapters for Leaflet, MapLibre and OpenLayers.

What gets stored is the source file and a JSON file with the control points, not a "baked" raster. GDAL is needed only for GeoTIFF and tile export, as a small separate service.

## 1. Existing tools and libraries

| Project | What it gives | Licence | Maturity | Fit |
|---|---|---|---|---|
| **Leaflet** `ImageOverlay` | An image in a bounding box, with opacity | BSD-2 | Very mature | Yes, as the container for an already warped raster. This is what the app uses |
| **Leaflet.ImageOverlay.Rotated** | An image placed by 3 corners (affine, via CSS) | Beerware | Small, old, works | No: affine only, no points, no error figures |
| **Leaflet.DistortableImage** (Public Lab) | Drag 4 corners (CSS `matrix3d`), a toolbar | MIT in `package.json`; some catalogues list BSD-2 **[✓ they disagree]** | v0.21.x, slow development **[✓]** | No: it is "drag the corners", not point-based georeferencing |
| **MapLibre GL JS** `image` source | An image placed by 4 corners, `raster-opacity`, `setCoordinates` **[✓]** | BSD-3 | Very mature | Partly: 4 corners are drawn as two triangles, which is exact for affine and wrong for perspective. TPS needs a custom layer |
| **OpenLayers** `ImageStatic` + reprojection | A raster in any projection (proj4), reprojected on the fly | BSD-2 | Very mature | Good when the host project already uses OpenLayers |
| **ol-ext** `GeoImage` | Centre, rotation and scale; crop by polygon **[✓]** | BSD-3 / CeCILL-B | Active | Similarity only. Its Map-georeferencer demo is a useful reference |
| **Allmaps** (`@allmaps/transform`, `render`, `leaflet` / `maplibre` / `openlayers`) | The full set: Helmert, polynomials 1–3, TPS, projective; a WebGL renderer; the IIIF Georeference Annotation format | MIT **[✓]** | 1.0 beta, actively developed **[✓]** | `transform` can be used as is. The renderer needs an IIIF Image API server, which is extra infrastructure for "I uploaded a photo" |
| **MapWarper** | A web app for georeferencing old maps | MIT | Mature, but Rails + GDAL + PostGIS + MapServer | No: a heavy monolith, not a module. Useful as an interface reference |
| **QGIS Georeferencer** | The reference: every transformation type, a residual table | GPL-2+ | The reference | Desktop only, cannot be embedded. Used to check results |
| **GDAL** (`gdal_translate -gcp`, `gdalwarp -order` / `-tps`) | The reference warp; GeoTIFF, COG, tiles | MIT | The reference | Yes, for export |
| **gdal3.js** (GDAL in WebAssembly) | `gdalwarp` in the browser **[✓]** | LGPL-2.1+ **[✓]** | Works, GDAL 3.8 | A way to export GeoTIFF without a server, at the cost of a download of tens of megabytes |
| **georeferencer.com** (MapTiler) | A hosted georeferencing service | Proprietary SaaS | Mature | Cannot be embedded. Interface reference: two panes, a magnifier |
| **pdf.js** | Renders PDF pages to a canvas | Apache-2.0 | Very mature | Yes |
| **proj4js** | Coordinate conversion, such as LKS94 (EPSG:3346) ↔ WGS84 | MIT | Very mature | Yes, when coordinates in a national grid are needed |
| **geotiff.js** | Reads and writes simple GeoTIFFs in the browser | MIT | Mature | A fallback for export without GDAL |

**Licences.** Everything the project needs is MIT, BSD or Apache. GPL (QGIS) and LGPL (gdal3.js) code stays out of the core; gdal3.js would be acceptable as a separately loaded optional module.

**Conclusion.** No existing library does the whole job. The corner-dragging plugins have no control points or error figures. Allmaps comes closest, but its renderer is built around IIIF. MapWarper and QGIS are applications, not modules.

## 2. The math

All fitting is done in EPSG:3857 (Web Mercator metres), because a web map is linear in exactly that system. Document coordinates are pixels with the Y axis flipped. Both point sets are normalised before solving — centroid to zero, mean radius to one — otherwise the systems are badly conditioned.

| Transformation | Min. points | Parameters | Use it for |
|---|---|---|---|
| Similarity (Helmert): shift, rotation, scale | 2 | 4 | An accurate plan drawn to scale. Also gives a preview after the second point |
| **Affine** | **3** | 6 | A scan or PDF of a plan or drawing. The default |
| Projective (homography) | 4 | 8 | A photo of a sheet taken at an angle |
| Polynomial, 2nd order | 6 | 12 | Old maps with mild distortion |
| Thin plate spline (TPS) | 3 (useful from 5) | 2·(n+3) | Crumpled sheets, stitched scans, local distortion |

**Residuals and RMS.** With more points than the minimum, the fit is least squares. A point's residual is the distance between where the transformation puts it and where the user put it, in metres on the ground (Mercator distance times cos φ). RMS is the root of the mean squared residual.

**No check at the minimum.** Exactly the minimum number of points — and TPS always — gives zero residuals, so there is nothing to check. The app therefore asks for one point more than the minimum, and for TPS it shows the deviation from the affine fit.

**Finding the bad point.** A plain residual is misleading: least squares spreads one mistake over every point. In a test, moving one point by 40 pixels gave all points a residual of about 13 m. Leave-one-out is more reliable: drop each point in turn, and the one whose removal at least halves the RMS of the rest is the culprit.

**Degenerate perspective.** A homography breaks down when the horizon line crosses the sheet. The app checks the sign of the denominator over the whole mesh and refuses with a clear message.

**Which distortion needs what.** Only the projective transformation corrects a photo taken at an angle. Crumpled paper and lens distortion need TPS or a polynomial.

**Accuracy.** The limit is the base map, not the math: OpenStreetMap and orthophotos are good to about 1–3 m. Centimetre accuracy needs surveyed coordinates typed in as numbers.

## 3. Is a GIS server needed?

| | In the browser (WebGL / canvas) | Backend with GDAL |
|---|---|---|
| Interactivity | Instant; redraws while a point is dragged | Seconds per edit |
| Infrastructure | None | A GDAL container, a queue, storage |
| Quality | Bilinear with mipmaps; enough for the screen | Lanczos or cubic; the reference |
| Size | Texture limit of 4096–16384 px (4096 on phones) | Any |
| Large PDFs (A0 at 600 dpi) | Rasterised to about 4–6 thousand pixels; blurry at deep zoom | A tile pyramid at full resolution |
| GeoTIFF, COG, tiles | PNG with a world file; GeoTIFF via geotiff.js or gdal3.js | Native |
| Privacy | The file never leaves the device | The file goes to the server |

**Decision: georeferencing and display run entirely in the browser; GDAL is an optional export service.** No GeoServer, no PostGIS. An ordinary table (or JSONB) and file storage are enough. Tiles become necessary only for very large sheets or hundreds of layers on one map.

**How the warp is drawn.** A 64×64 mesh is laid over the document, every vertex is pushed through the transformation, and WebGL draws the triangles. One renderer serves every transformation type. There are two ways to show the result:

1. Into a separate canvas aligned with Mercator, shown as an ordinary image overlay. Simple, and works with any map library. This is what the app does.
2. Directly into the map's own layer (for example a MapLibre custom layer). Sharper at deep zoom. This is the next step.

## 4. Storage and delivery

**What to store.** The source file (or the rasterised page) plus a JSON file: source size, PDF page, the list of control points `{image: [x, y], geo: [lon, lat]}`, the transformation type and the RMS. Geographic coordinates are WGS84. The raster is not baked in, so points can be corrected later with no loss of quality.

**Compatibility.** Export to and import from the IIIF Georeference Annotation (the Allmaps format) and `-gcp` lines for GDAL and QGIS. A native JSON format is simpler, and a converter is a dozen lines.

**Export.** PNG with a `.pgw` world file opens in QGIS. GeoTIFF, COG and XYZ tiles come from the GDAL service (`gdal_translate` plus `gdalwarp`); the exported JSON carries the commands.

**Packaging.**

- `georef-core` — pure math, no DOM, runs in the browser and in Node, tested against `gdaltransform`.
- `georef-warp` — the WebGL renderer plus adapters for Leaflet, MapLibre and OpenLayers.
- `<georef-editor>` — a web component with the editor. It embeds in any site or app regardless of framework, fires `change` and `save` events, and exposes the JSON as `value`.
- A REST service (optional): `POST /georefs`, `GET /georefs/:id`, `GET /georefs/:id/export?format=geotiff|tiles`.

## 5. Interface

- **Two panes** — side by side on a desktop, stacked on a phone — with a *Document / Both / Map* switch.
- **Numbered pairs.** The two halves of a pair share a number. Clicks can come in any order. An unfinished pair is highlighted.
- **Early preview.** After the second pair the document is already on the map, placed by similarity. The third and later points are much easier to set.
- **Live editing.** Points can be dragged and the overlay is recomputed on the fly. An opacity slider; a map or satellite base layer.
- **Phones.** A finger covers the target, so there is a crosshair mode: a crosshair in the centre, the image moves under it, and a *Place point* button sets the point. On a desktop, the full version should add a magnifier at the cursor and arrow keys to nudge by one pixel.
- **Finding the place.** Address search through Nominatim. The public instance allows one request per second, so a product needs its own geocoder or a cache. Also worth adding: a "my location" button and typing coordinates in.
- **Guidance.** Step-by-step hints, RMS in metres, "check point #N", and advice to spread points to the corners rather than along one line.
- **Later.** Crop by polygon to remove margins and legends; automatic georeferencing from a title block or coordinate grid; a swipe comparison.

## 6. Stack and architecture

- TypeScript and Vite in library mode, with no framework in the core.
- An own transformation core: it is small and already written. `@allmaps/transform` (MIT) is the fallback and a source for cross-checking.
- pdf.js for PDFs, proj4js for national grids, Leaflet and MapLibre through adapters.
- Export: PNG with a world file in the browser; a GDAL service (the `ghcr.io/osgeo/gdal` container) for GeoTIFF and tiles.

```mermaid
flowchart TD
    A[File, photo or PDF] --> B[Rasterise: canvas / pdf.js]
    B --> C[Point editor]
    C --> D[Control points, JSON]
    D --> E[georef-core: fit, RMS, leave-one-out]
    E --> F[georef-warp: WebGL mesh]
    F --> G[Adapter: Leaflet / MapLibre / OpenLayers]
    D --> H[Storage: file + JSON]
    H -.optional.-> I[GDAL service] --> J[GeoTIFF / tiles]
```

## 7. Plan and effort

| Step | Content | Estimate |
|---|---|---|
| 1 | `georef-core` in TypeScript: five transformations, the inverse transformation, RMS, leave-one-out, tests against GDAL | 1–2 days |
| 2 | `georef-warp`: the WebGL renderer, Leaflet and MapLibre adapters, including drawing into the map layer | 2–3 days |
| 3 | `<georef-editor>`: two panes, points, crosshair, magnifier, search, PDF pages, saving and loading JSON | 3–4 days |
| 4 | Export: PNG with a world file, the IIIF annotation, GDAL commands | 1 day |
| 5 | Embedding in a first host project, storage in its database | 1–2 days |
| 6 | Optional: the GDAL service (GeoTIFF, COG, tiles), crop by polygon | 2–3 days |

Steps 1–5 come to **about 8–12 working days**; with step 6, about three weeks.

## 8. Risks and open questions

- **Large sheets on phones.** The texture limit is 4096 px, so an A0 sheet at full resolution needs tiles (step 6).
- **HEIC from iPhones.** Chrome cannot decode it; Safari hands over a JPEG when a photo is picked from the gallery. This needs testing on a device.
- **Public base maps and geocoder.** OpenStreetMap and Esri tiles and Nominatim are fine for light use only. A product needs its own base map sources and geocoder.
- **To decide.** The first host project; whether national-grid coordinates are needed in the editor; where files are stored.

## 9. Status

The prototype has grown into a standalone service at **https://pdfmap.impulsera.app/**. See the [README](../README.md) for the layout and deployment.

**Done**

- `web/js/georef-core.js` — the core (step 1; still JavaScript, with tests in `tests/core.test.mjs`).
- `web/js/georef-warp.js` — the WebGL warp into a canvas. One adapter so far, for Leaflet (part of step 2).
- `web/js/app.js` — the editor: two panes, points, crosshair mode, address search, PDF pages, export to JSON, PNG with a world file, and GeoTIFF.
- `server/app.py` — the GDAL service (step 6): GeoTIFF in Web Mercator, LKS94 or WGS84.
- An interface in Lithuanian, English and Russian.

**Not yet done**

- Saving georeferences on the server and sharing them by link
- Importing a saved JSON
- A magnifier and crop by polygon
- Drawing directly into the map layer; a MapLibre adapter
- The `<georef-editor>` web component and npm packages
- Tiles and Cloud Optimized GeoTIFF
- Cross-checking the core against `gdaltransform`
