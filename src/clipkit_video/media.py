"""Shared acquisition and local speech recognition."""

import subprocess
import sys
from pathlib import Path

from .errors import ToolError
from .visual import ffmpeg_executable

MAX_BYTES = 200 * 1024 * 1024
MAX_SECONDS = 300


def duration_filter(info, *, incomplete):
    if (info.get("duration") or 0) > MAX_SECONDS or info.get("is_live"):
        return "Usá un video de hasta 5 minutos."


def check_download(state):
    if state.get("downloaded_bytes", 0) > MAX_BYTES:
        raise ToolError("too_large", "El video supera los 200 MB.")


class DownloadLogger:
    def debug(self, message):
        pass

    def warning(self, message):
        print(f"[yt-dlp] {message}", file=sys.stderr)

    def error(self, message):
        # yt-dlp raises DownloadError; main emits the structured error once.
        pass


def download_media(url, directory, cookies, *, video=False, web=False):
    try:
        import yt_dlp
    except ImportError as error:
        raise ToolError(
            "missing_dependency", "Instala las dependencias del proyecto con pip install -e ."
        ) from error
    options = {
        "format": "bestaudio/best",
        "outtmpl": str(directory / "media.%(ext)s"),
        "noplaylist": True,
        "playlist_items": "1",
        "quiet": True,
        "noprogress": True,
        "nocolor": True,
        "socket_timeout": 30,
        "retries": 2,
        "extractor_retries": 2,
        "logger": DownloadLogger(),
    }
    if video:
        options["format"] = "bv*+ba/b/bv"
        options["ffmpeg_location"] = ffmpeg_executable()
    if web:
        options.update(
            max_filesize=MAX_BYTES,
            match_filter=duration_filter,
            progress_hooks=[check_download],
            allowed_extractors=["youtube", "instagram", "twitter", "tiktok", r"vm\.tiktok", "vimeo"],
        )
    if cookies is not None:
        options["cookiefile"] = str(cookies)
    try:
        with yt_dlp.YoutubeDL(options) as downloader:
            info = downloader.extract_info(url, download=True)
            if not info:
                raise ToolError("download_failed", "El proveedor no devolvió un video.")
            if info.get("_type") in ("playlist", "multi_video"):
                raise ToolError(
                    "unsupported_playlist", "Comparte el enlace a un solo video, no a una colección."
                )
            path = Path(downloader.prepare_filename(info))
    except yt_dlp.utils.DownloadError as error:
        raise ToolError(
            "download_failed",
            f"No se pudo descargar el video: {error}. También puedes usar un archivo local.",
        ) from error
    if not path.is_file():
        raise ToolError("download_failed", "La descarga no produjo un archivo de audio o video.")
    source = {
        "kind": "url",
        "url": info.get("webpage_url") or url,
        "provider": info.get("extractor_key") or info.get("extractor"),
        "id": info.get("id"),
        "title": info.get("title"),
        "creator": info.get("uploader") or info.get("creator"),
        "description": info.get("description"),
    }
    return path, source


def transcribe_media(path, model_name, language):
    try:
        import numpy as np
        import whisper
    except ImportError as error:
        raise ToolError(
            "missing_dependency", "Instala las dependencias del proyecto con pip install -e ."
        ) from error
    ffmpeg = ffmpeg_executable()
    try:
        decoded = subprocess.run(
            [
                ffmpeg,
                "-nostdin",
                "-hide_banner",
                "-loglevel",
                "error",
                "-threads",
                "1",
                "-i",
                str(path),
                "-vn",
                "-ac",
                "1",
                "-ar",
                "16000",
                "-f",
                "f32le",
                "pipe:1",
            ],
            capture_output=True,
            timeout=300,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as error:
        raise ToolError(
            "audio_decode_failed", "No se pudo ejecutar la conversión de audio con FFmpeg."
        ) from error
    if decoded.returncode:
        detail = decoded.stderr.decode("utf-8", errors="replace").strip()[-500:]
        raise ToolError("invalid_media", f"No se pudo leer el audio: {detail}")
    audio = np.frombuffer(decoded.stdout, dtype=np.float32).copy()
    if not audio.size or not np.any(audio):
        raise ToolError("no_audio", "El archivo no contiene audio utilizable.")
    try:
        model = whisper.load_model(model_name, device="cpu")
        result = model.transcribe(audio, language=language, fp16=False, verbose=None)
    except (RuntimeError, ValueError, OSError) as error:
        raise ToolError(
            "transcription_failed", f"Whisper no pudo completar la transcripción: {error}"
        ) from error
    return {
        "engine": "openai-whisper",
        "model": model_name,
        "language": result["language"],
        "duration_seconds": round(len(audio) / 16000, 3),
        "text": result["text"].strip(),
        "segments": [
            {
                "start": round(float(segment["start"]), 3),
                "end": round(float(segment["end"]), 3),
                "text": segment["text"].strip(),
            }
            for segment in result["segments"]
        ],
    }


def video_speech(path, metadata, model, language):
    if metadata["has_audio"]:
        try:
            speech = transcribe_media(path, model, language)
            return {**speech, "status": "completed" if speech["text"].strip() else "no_speech"}
        except ToolError as error:
            if error.code != "no_audio":
                raise
    return {
        "engine": "openai-whisper",
        "model": model,
        "language": language,
        "duration_seconds": metadata["duration_seconds"],
        "status": "no_audio",
        "text": "",
        "segments": [],
    }
