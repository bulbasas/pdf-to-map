"""Дымовой тест API: шлёт маленький PNG с 4 опорными точками, сохраняет GeoTIFF.
   python tests/api_smoke.py [base_url] [srs] [method] [out.tif]"""
import json, struct, sys, urllib.request, zlib

base = sys.argv[1] if len(sys.argv) > 1 else "https://pdfmap.impulsera.app"
srs = sys.argv[2] if len(sys.argv) > 2 else "EPSG:3857"
method = sys.argv[3] if len(sys.argv) > 3 else "order1"
out = sys.argv[4] if len(sys.argv) > 4 else "out.tif"

W, H = 200, 100
def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
rows = b"".join(b"\x00" + b"".join(bytes((x * 255 // W, y * 255 // H, 128)) for x in range(W)) for y in range(H))
png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")

x0, y0, m = 2814000.0, 7301000.0, 2.0  # 2 м/пикс, без поворота
n = 1 if method == "order1" else 3 if method == "order2" else 6
gcps = [[W * i / n, H * j / n, x0 + m * W * i / n, y0 - m * H * j / n] for j in range(n + 1) for i in range(n + 1)]
meta = json.dumps({"name": "smoke", "method": method, "srs": srs, "gcps": gcps,
                   "bounds": [x0, y0 - m * H, x0 + m * W, y0], "width": W, "height": H}).encode()
req = urllib.request.Request(base + "/api/export/geotiff", data=struct.pack(">I", len(meta)) + meta + png,
                             headers={"Content-Type": "application/octet-stream", "User-Agent": "pdfmap-smoke"})
with urllib.request.urlopen(req, timeout=200) as r:
    data = r.read()
open(out, "wb").write(data)
print(r.status, r.headers["Content-Type"], len(data), "bytes ->", out)
