"""Single-user, loopback-only video workbench. No directory or arbitrary URL access."""

import json
import mimetypes
import re
import secrets
import shutil
import sys
import tempfile
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote

from . import media
from .errors import ToolError
from .export import package
from .techniques import detect, overview
from .visual import ffmpeg_run, video_metadata

WEB = Path(__file__).with_name("web")
LINK = re.compile(
    r"https://(?:(?:www\.|m\.)?youtube\.com/(?:watch\?v=|shorts/)|youtu\.be/|"
    r"(?:www\.)?instagram\.com/(?:p|reel|tv)/|(?:www\.)?(?:x|twitter)\.com/\w+/status/|"
    r"(?:www\.)?tiktok\.com/(?:@[^/]+/video/|t/)|(?:vm|vt)\.tiktok\.com/|"
    r"(?:www\.)?vimeo\.com/)[\w-]+(?:[/?#&][^\s\\]*)?"
)


def valid_url(value):
    return bool(LINK.fullmatch(value))


def prepare(folder, path, source):
    """Normalize container and codecs before using the local CLI pipeline."""
    video = folder / "video.mp4"
    if path == WEB / "sample.mp4":
        shutil.copyfile(path, video)
    else:
        if path.stat().st_size > media.MAX_BYTES:
            raise ToolError("too_large", "Elegí un video de hasta 200 MB.")
        ffmpeg_run(
            [
                "-protocol_whitelist",
                "file",
                "-format_whitelist",
                "mov,matroska,webm",
                "-threads",
                "2",
                "-i",
                str(path),
                "-t",
                str(media.MAX_SECONDS + 1),
                "-map",
                "0:v:0",
                "-map",
                "0:a:0?",
                "-map_metadata",
                "-1",
                "-vf",
                "scale=w='min(1280,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
                "-fpsmax",
                "60",
                "-c:v",
                "libx264",
                "-threads",
                "2",
                "-preset",
                "veryfast",
                "-pix_fmt",
                "yuv420p",
                "-crf",
                "22",
                "-c:a",
                "aac",
                "-movflags",
                "+faststart",
                str(video),
            ]
        )
    metadata = video_metadata(video)
    if metadata["duration_seconds"] > media.MAX_SECONDS:
        raise ToolError("too_long", "El video supera los 5 minutos. Recortalo antes de cargarlo.")
    events = detect(video)
    frames = overview(video, folder, metadata["duration_seconds"], events)
    transcription = media.video_speech(video, metadata, "base", None)
    return dict(
        id=folder.name, source=source, **metadata, frames=frames, events=events, transcription=transcription
    )


class Studio(ThreadingHTTPServer):
    def __init__(self, port, root):
        self.root = root
        self.lock = threading.Lock()
        self.current = None
        self.sample = None
        super().__init__(("127.0.0.1", port), Handler)

    def replace(self, result):
        old, self.current = self.current, result
        if old:
            shutil.rmtree(self.root / old["id"])


class Handler(BaseHTTPRequestHandler):
    timeout = 60

    def log_message(self, *args):
        pass

    def allowed(self):
        host = f"127.0.0.1:{self.server.server_port}"
        if self.headers.get("Host") != host:
            return False
        origin = self.headers.get("Origin")
        if self.command == "POST" or origin:
            return origin == f"http://{host}"
        return self.path == "/" or self.headers.get("Sec-Fetch-Site") in (None, "none", "same-origin")

    def headers_for(self, status, mime, size):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(size))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
        )

    def reply(self, status, value=None, mime="application/json"):
        body = value if isinstance(value, bytes) else json.dumps(value).encode()
        self.headers_for(status, mime, len(body))
        if mime == "application/zip":
            self.send_header("Content-Disposition", 'attachment; filename="clipkit-context.zip"')
        self.end_headers()
        self.wfile.write(body)

    def send_file(self, path):
        size = path.stat().st_size
        start, end = 0, size - 1
        requested = self.headers.get("Range")
        if requested:
            match = re.fullmatch(r"bytes=(\d+)-(\d*)", requested)
            if not match or len(requested) > 64:
                return self.reply(416)
            start = int(match[1])
            end = min(end, int(match[2] or end))
            if start > end:
                return self.reply(416)
        with path.open("rb") as handle:
            self.headers_for(206 if requested else 200, mimetypes.guess_type(path)[0], end - start + 1)
            self.send_header("Accept-Ranges", "bytes")
            if requested:
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            self.end_headers()
            handle.seek(start)
            while handle.tell() <= end:
                chunk = handle.read(min(256 * 1024, end + 1 - handle.tell()))
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    # A seek can cancel the previous byte range mid-stream.
                    return

    def do_GET(self):
        if not self.allowed():
            return self.reply(403)
        path, _, query = self.path.partition("?")
        if path in ("/", "/app.js", "/prompt.mjs", "/style.css", "/icon.svg", "/preview.jpg", "/manrope.woff2"):
            return self.send_file(WEB / (path[1:] or "index.html"))
        if path == "/current":
            return self.reply(200, self.server.current)
        if path == "/session":
            with self.server.lock:
                if not self.server.current and not self.server.sample:
                    folder = self.server.root / "sample"
                    folder.mkdir()
                    try:
                        self.server.sample = prepare(
                            folder,
                            WEB / "sample.mp4",
                            {
                                "title": "Erupciones solares",
                                "creator": "NASA Goddard / SDO",
                                "url": "https://svs.gsfc.nasa.gov/14536/",
                            },
                        )
                    except Exception:
                        shutil.rmtree(folder)
                        raise
                return self.reply(200, self.server.current or self.server.sample)
        match = re.fullmatch(r"/media/(sample|[a-f0-9]{32})/(video\.mp4|frame-\d{2}\.jpg|context\.zip)", path)
        if match:
            result = self.server.sample if match[1] == "sample" else self.server.current
            folder = self.server.root / match[1]
            if result and result["id"] == match[1]:
                if match[2] == "context.zip":
                    try:
                        params = parse_qs(query)
                        archive = package(folder, result, float(params["start"][0]), float(params["end"][0]))
                        return self.reply(200, archive, "application/zip")
                    except (ValueError, KeyError, ToolError):
                        return self.reply(400)
                if (folder / match[2]).is_file():
                    return self.send_file(folder / match[2])
        self.reply(404)

    def do_POST(self):
        if not self.allowed():
            return self.reply(403)
        if self.path not in ("/upload", "/url", "/clear"):
            return self.reply(404)
        if not self.server.lock.acquire(blocking=False):
            return self.reply(409, "Ya hay otro video en proceso.")
        try:
            if self.path == "/clear":
                self.server.replace(None)
                return self.reply(200)
            limit = 4096 if self.path == "/url" else media.MAX_BYTES
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= limit:
                return self.reply(413, "Usá un enlace más corto o un archivo de hasta 200 MB.")
            with tempfile.TemporaryDirectory(dir=self.server.root) as tmp:
                path, source = self.acquire(Path(tmp), size)
                folder = self.server.root / secrets.token_hex(16)
                folder.mkdir()
                try:
                    result = prepare(folder, path, source)
                except Exception:
                    shutil.rmtree(folder)
                    raise
                self.server.replace(result)
                self.reply(200, result)
        except ToolError as error:
            message = {
                "download_failed": "El proveedor rechazó la descarga. Probá con el archivo local.",
                "video_processing_failed": "No pudimos leer ese video. Probá con MP4, MOV o WebM.",
                "transcription_failed": "No se pudo transcribir el audio. La primera descarga requiere internet.",
            }.get(error.code, str(error))
            self.reply(400, message)
        except (ValueError, OSError):
            self.reply(400, "No pudimos leer el video.")
        finally:
            self.server.lock.release()

    def acquire(self, directory, size):
        if self.path == "/url":
            url = self.rfile.read(size).decode().strip()
            if not valid_url(url):
                raise ToolError("invalid_url", "Pegá el enlace HTTPS de un solo video compatible.")
            path, source = media.download_media(url, directory, None, video=True, web=True)
            return path, {key: source[key] for key in ("title", "url", "creator", "provider")}
        path = directory / "upload"
        with path.open("wb") as output:
            while size:
                chunk = self.rfile.read(min(size, 1024 * 1024))
                if not chunk:
                    raise ValueError
                output.write(chunk)
                size -= len(chunk)
        return path, {"title": Path(unquote(self.headers.get("X-Filename", "Video"))).name[:180]}


def serve(port, launch):
    if not 0 <= port <= 65535:
        raise ToolError("invalid_port", "El puerto debe estar entre 0 y 65535.")
    with tempfile.TemporaryDirectory(prefix="clipkit-") as tmp:
        try:
            server = Studio(port, Path(tmp))
        except OSError as error:
            raise ToolError("port_unavailable", "Puerto ocupado. Probá con --port 0.") from error
        with server:
            url = f"http://127.0.0.1:{server.server_port}"
            print(f"ClipKit · {url} · Ctrl+C para salir", file=sys.stderr)
            if launch:
                webbrowser.open(url)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass
    return 0
