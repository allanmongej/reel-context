"""Transcribe or prepare a complete media reference. Stdout is the result contract."""

import argparse
import contextlib
import json
import os
import sys
import tempfile
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlsplit

from . import media as engine
from .errors import ToolError
from .visual import inspect_media, video_metadata


class Parser(argparse.ArgumentParser):
    def error(self, message):
        raise ToolError("invalid_arguments", message)


def parser():
    command = Parser(
        prog="reel-context" if Path(sys.argv[0]).name == "reel-context" else "clipkit-video",
        description="Referencias locales de audio y video para agentes.",
    )
    command.add_argument("--version", action="version", version="ClipKit 0.2.0")
    commands = command.add_subparsers(dest="command", required=True, parser_class=Parser)
    transcribe = commands.add_parser("transcribe", help="Transcribe un enlace o archivo con Whisper local.")
    transcribe.add_argument(
        "--output", type=Path, help="Guarda el JSON en esta ruta sin sobrescribir archivos."
    )
    inspect = commands.add_parser(
        "inspect", help="Prepara transcripción, fotogramas y secuencias de un video."
    )
    inspect.add_argument(
        "--output-dir", required=True, type=Path, help="Carpeta nueva para el video, imágenes, clips y JSON."
    )
    for subcommand in (transcribe, inspect):
        subcommand.add_argument("source", help="URL HTTP(S) o ruta de un archivo local.")
        subcommand.add_argument(
            "--model", choices=("tiny", "base", "small", "medium", "large", "turbo"), default="small"
        )
        subcommand.add_argument(
            "--language", help="Código del idioma, por ejemplo es o en. Por defecto se detecta."
        )
        subcommand.add_argument(
            "--cookies", type=Path, help="Archivo de cookies de una sesión autorizada para yt-dlp."
        )
    web = commands.add_parser("web", help="Abre ClipKit en tu navegador local.")
    web.add_argument("--port", type=int, default=8765)
    web.add_argument("--no-browser", action="store_true")
    return command


def identify_source(value):
    try:
        url = urlsplit(value)
    except ValueError as error:
        raise ToolError("invalid_input", "El enlace no es válido.") from error
    if url.scheme in ("http", "https") and url.hostname:
        return "url", value
    if url.scheme:
        raise ToolError("invalid_input", "Utiliza un enlace HTTP(S) o un archivo local.")
    path = Path(value).expanduser()
    try:
        if path.is_file():
            return "file", path.resolve()
    except OSError as error:
        raise ToolError("invalid_input", "No se pudo leer la ruta indicada.") from error
    raise ToolError("input_not_found", f"No existe el archivo: {path}")


@contextlib.contextmanager
def output_destination(destination):
    """Check write access early; publish atomically without replacing another file."""
    if destination is None:
        yield None, None
        return
    destination = destination.expanduser().absolute()
    if destination.exists() or destination.is_symlink():
        raise ToolError("output_exists", f"El destino ya existe: {destination}")
    temporary = None
    try:
        try:
            destination.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(
                dir=destination.parent, prefix=".tools-", suffix=".tmp", delete=False
            ) as handle:
                temporary = Path(handle.name)
        except OSError as error:
            raise ToolError(
                "output_unwritable", f"No se puede escribir en el destino: {destination}"
            ) from error
        yield destination, temporary
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def run(args):
    kind, source_value = identify_source(args.source)
    cookies = args.cookies.expanduser().resolve() if args.cookies else None
    if cookies is not None and not cookies.is_file():
        raise ToolError("cookies_not_found", "No existe el archivo de cookies indicado.")
    if args.command == "inspect":
        return run_inspect(args, kind, source_value, cookies)
    with output_destination(args.output) as (destination, temporary_output):
        with tempfile.TemporaryDirectory(prefix="agent-tools-") as directory:
            if kind == "url":
                media, source = engine.download_media(source_value, Path(directory), cookies)
            else:
                media = source_value
                source = {"kind": "file", "path": str(media), "title": media.name}
            transcription = engine.transcribe_media(media, args.model, args.language)
        if not transcription["text"].strip():
            raise ToolError("no_speech", "Whisper no detectó palabras. Revisa si el video contiene voz.")
        result = {
            "schema_version": 1,
            "created_at": datetime.now(UTC).isoformat(),
            "source": source,
            "transcription": transcription,
        }
        serialized = json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
        if destination is not None:
            try:
                temporary_output.write_text(serialized, encoding="utf-8")
                os.link(temporary_output, destination)
            except FileExistsError as error:
                raise ToolError("output_exists", f"El destino ya existe: {destination}") from error
            except OSError as error:
                raise ToolError(
                    "output_unwritable", f"No se pudo guardar el resultado: {destination}"
                ) from error
        return serialized


def publish_inspection(stage, destination):
    """Reserve a new directory and link complete files without replacing drafts."""
    linked = []
    created = False
    try:
        destination.mkdir()
        created = True
        # The manifest becomes visible only after all its referenced assets exist.
        for source in sorted(stage.iterdir(), key=lambda path: (path.name == "inspection.json", path.name)):
            target = destination / source.name
            os.link(source, target)
            linked.append((source, target))
    except BaseException as error:
        # Roll back only our own links; never remove files inserted by another writer.
        for source, target in linked:
            try:
                if not target.is_symlink() and target.samefile(source):
                    target.unlink()
            except OSError:
                pass
        if created:
            try:
                destination.rmdir()
            except OSError:
                pass
        if isinstance(error, FileExistsError):
            raise ToolError("output_exists", f"El destino ya existe: {destination}") from error
        if isinstance(error, OSError):
            raise ToolError(
                "output_unwritable", f"No se pudo guardar la inspección: {destination}"
            ) from error
        raise


def run_inspect(args, kind, source_value, cookies):
    destination = args.output_dir.expanduser().absolute()
    if destination.exists() or destination.is_symlink():
        raise ToolError("output_exists", f"El destino ya existe: {destination}")
    try:
        destination.parent.mkdir(parents=True, exist_ok=True)
        staging = tempfile.TemporaryDirectory(prefix=".tools-inspect-", dir=destination.parent)
    except OSError as error:
        raise ToolError("output_unwritable", f"No se puede escribir en el destino: {destination}") from error
    with staging as directory, tempfile.TemporaryDirectory(prefix="agent-tools-") as downloads:
        stage = Path(directory)
        if kind == "url":
            media, source = engine.download_media(source_value, Path(downloads), cookies, video=True)
        else:
            media = source_value
            source = {"kind": "file", "path": str(media), "title": media.name}
        metadata = video_metadata(media)
        print("[inspect] Preparando fotogramas y secuencias con FFmpeg…", file=sys.stderr)
        try:
            visual = inspect_media(media, stage, destination, metadata)
            if metadata["duration_seconds"] <= engine.MAX_SECONDS:
                from .techniques import detect

                visual["techniques"] = detect(media)
            transcription = engine.video_speech(media, metadata, args.model, args.language)
            result = {
                "schema_version": 1,
                "created_at": datetime.now(UTC).isoformat(),
                "source": source,
                "transcription": transcription,
                "visual": visual,
                "output_dir": str(destination),
            }
            serialized = json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
            (stage / "inspection.json").write_text(serialized, encoding="utf-8")
            publish_inspection(stage, destination)
            return serialized
        except OSError as error:
            raise ToolError("output_unwritable", "No se pudo guardar el material de inspección.") from error


def main(argv=None):
    try:
        args = parser().parse_args(argv)
        if args.command == "web":
            from .studio import serve

            return serve(args.port, not args.no_browser)
        # Library progress must never corrupt the JSON consumed by an agent.
        with contextlib.redirect_stdout(sys.stderr):
            serialized = run(args)
        sys.stdout.write(serialized)
        return 0
    except ToolError as error:
        print(
            json.dumps({"error": {"code": error.code, "message": str(error)}}, ensure_ascii=False),
            file=sys.stderr,
        )
        return 2
    except KeyboardInterrupt:
        print(
            json.dumps({"error": {"code": "interrupted", "message": "Operación cancelada."}}), file=sys.stderr
        )
        return 130
    except BrokenPipeError:
        return 141


if __name__ == "__main__":
    raise SystemExit(main())
