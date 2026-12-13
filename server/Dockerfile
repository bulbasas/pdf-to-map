FROM ghcr.io/osgeo/gdal:ubuntu-small-3.12.1
COPY app.py /app/app.py
ENV PYTHONUNBUFFERED=1 TMPDIR=/tmp
USER 65534:65534
EXPOSE 8000
CMD ["python3", "/app/app.py"]
