#!/usr/bin/env python3
"""pdfmap-api — export of a georeferenced document to GeoTIFF with GDAL.

Standard library only. One method:

  POST /api/export/geotiff
    body: 4 bytes (uint32 BE) JSON length | JSON | image (PNG or JPEG)
    JSON: {name, method: order1|order2|tps, srs: EPSG:3857|EPSG:3346|EPSG:4326,
           gcps: [[px, py, X, Y], ...]  (X, Y — EPSG:3857),
           bounds: [minX, minY, maxX, maxY] (EPSG:3857), width, height}
    response: image/tiff; on error JSON {"error": code, "message": explanation in English},
    codes: bad_request, too_large, busy, timeout, gdal_failed, internal, not_found (translated by the client)

  GET /api/health -> {"ok": true, "gdal": "..."}

Files live only in a temporary directory for the duration of the request.
"""
import json
import math
import os
import re
import shutil
import struct
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_BODY = 64 * 1024 * 1024
MAX_META = 256 * 1024
MAX_DIM = 8192
MAX_GCPS = 400
TIMEOUT = 150
METHODS = {"order1": ["-order", "1"], "order2": ["-order", "2"], "tps": ["-tps"]}
MIN_GCPS = {"order1": 3, "order2": 6, "tps": 3}
SRS = {"EPSG:3857", "EPSG:3346", "EPSG:4326"}
MERC_LIMIT = 20037508.35
SLOTS = threading.BoundedSemaphore(2)


class BadRequest(Exception):
    pass


def num(v, lo, hi):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not lo <= v <= hi:
        raise BadRequest("bad number")
    return float(v)


def parse(meta):
    if not isinstance(meta, dict):
        raise BadRequest("JSON object expected")
    method, srs = meta.get("method"), meta.get("srs")
    if method not in METHODS or srs not in SRS:
        raise BadRequest("unknown method or srs")
    gcps = meta.get("gcps")
    if not isinstance(gcps, list) or not MIN_GCPS[method] <= len(gcps) <= MAX_GCPS:
        raise BadRequest("wrong number of gcps")
    out = []
    for g in gcps:
        if not isinstance(g, list) or len(g) != 4:
            raise BadRequest("gcp must be [px, py, X, Y]")
        out.append((num(g[0], -1e6, 1e6), num(g[1], -1e6, 1e6), num(g[2], -MERC_LIMIT, MERC_LIMIT), num(g[3], -MERC_LIMIT, MERC_LIMIT)))
    b = meta.get("bounds")
    if not isinstance(b, list) or len(b) != 4:
        raise BadRequest("bounds must be [minX, minY, maxX, maxY]")
    b = [num(v, -MERC_LIMIT, MERC_LIMIT) for v in b]
    if not (b[2] > b[0] and b[3] > b[1]):
        raise BadRequest("empty bounds")
    w, h = int(num(meta.get("width"), 2, MAX_DIM)), int(num(meta.get("height"), 2, MAX_DIM))
    name = re.sub(r"[^\w\-]+", "_", str(meta.get("name") or "georef"), flags=re.ASCII).strip("_")[:60] or "georef"
    return {"method": method, "srs": srs, "gcps": out, "bounds": b, "width": w, "height": h, "name": name}


def run(cmd, cwd):
    env = {"PATH": os.environ.get("PATH", ""), "GDAL_PAM_ENABLED": "NO", "GDAL_CACHEMAX": "256", "HOME": cwd,
           "PROJ_NETWORK": "OFF", "CPL_TMPDIR": cwd}
    for k in ("GDAL_DATA", "PROJ_DATA", "PROJ_LIB", "LD_LIBRARY_PATH"):
        if k in os.environ:
            env[k] = os.environ[k]
    p = subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, timeout=TIMEOUT)
    if p.returncode != 0:
        raise RuntimeError(p.stderr.decode("utf-8", "replace")[-400:] or "GDAL failed")


def export(req, image, tmp):
    if image[:8] == b"\x89PNG\r\n\x1a\n":
        src, fmt = "in.png", "PNG"
    elif image[:3] == b"\xff\xd8\xff":
        src, fmt = "in.jpg", "JPEG"
    else:
        raise BadRequest("image must be PNG or JPEG")
    with open(os.path.join(tmp, src), "wb") as f:
        f.write(image)
    cmd = ["gdal_translate", "-q", "-if", fmt, "-of", "VRT", "-a_srs", "EPSG:3857"]
    for px, py, x, y in req["gcps"]:
        cmd += ["-gcp", repr(px), repr(py), repr(x), repr(y)]
    run(cmd + [src, "gcp.vrt"], tmp)
    cmd = ["gdalwarp", "-q", "-overwrite", "-t_srs", req["srs"], *METHODS[req["method"]], "-r", "bilinear", "-dstalpha",
           "-wm", "256", "-co", "COMPRESS=DEFLATE", "-co", "PREDICTOR=2", "-co", "TILED=YES"]
    if req["srs"] == "EPSG:3857":  # same extent and size as on screen
        cmd += ["-te", *[repr(v) for v in req["bounds"]], "-ts", str(req["width"]), str(req["height"])]
    else:  # in another projection GDAL computes the extent, we only cap the width
        cmd += ["-ts", str(req["width"]), "0"]
    run(cmd + ["gcp.vrt", "out.tif"], tmp)
    return os.path.join(tmp, "out.tif")


class Handler(BaseHTTPRequestHandler):
    server_version = "pdfmap-api/0.1"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        print("%s %s" % (self.headers.get("X-Real-IP") or self.address_string(), fmt % args), flush=True)

    def reply(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        if code >= 400:
            self.send_header("Connection", "close")
            self.close_connection = True
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/health":
            try:
                v = subprocess.run(["gdalinfo", "--version"], capture_output=True, timeout=10).stdout.decode().strip()
                self.reply(200, {"ok": True, "gdal": v})
            except Exception:
                self.reply(500, {"ok": False})
        else:
            self.reply(404, {"error": "not_found", "message": "not found"})

    def do_POST(self):
        if self.path != "/api/export/geotiff":
            return self.reply(404, {"error": "not_found", "message": "not found"})
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = 0
        if n <= 4 or n > MAX_BODY:
            return self.reply(413, {"error": "too_large", "message": "body over 64 MB"})
        if not SLOTS.acquire(blocking=False):
            return self.reply(503, {"error": "busy", "message": "all workers are busy"})
        tmp = tempfile.mkdtemp(prefix="pdfmap-")
        try:
            body = self.rfile.read(n)
            if len(body) != n:
                raise BadRequest("truncated body")
            (m,) = struct.unpack(">I", body[:4])
            if m > MAX_META or 4 + m >= n:
                raise BadRequest("bad frame header")
            try:
                meta = json.loads(body[4:4 + m].decode("utf-8"))
            except (ValueError, RecursionError):
                raise BadRequest("invalid JSON")
            req = parse(meta)
            path = export(req, body[4 + m:], tmp)
            del body
            size = os.path.getsize(path)
            self.send_response(200)
            self.send_header("Content-Type", "image/tiff")
            self.send_header("Content-Length", str(size))
            self.send_header("Content-Disposition", 'attachment; filename="%s.tif"' % req["name"])
            self.end_headers()
            with open(path, "rb") as f:
                shutil.copyfileobj(f, self.wfile)
        except BadRequest as e:
            self.reply(400, {"error": "bad_request", "message": str(e)})
        except subprocess.TimeoutExpired:
            self.reply(504, {"error": "timeout", "message": "processing took too long"})
        except RuntimeError as e:
            print("gdal error:", e, flush=True)
            self.reply(422, {"error": "gdal_failed", "message": "GDAL could not process the file"})
        except Exception as e:  # noqa: BLE001
            print("error:", repr(e), flush=True)
            self.reply(500, {"error": "internal", "message": "internal error"})
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
            SLOTS.release()


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "8000"))), Handler).serve_forever()
