"""Measure visible changes, without guessing what editor or plugin was used."""

import numpy as np

from .visual import extract_frame, ffmpeg_run, spaced

RATE = 12
TECHNIQUES = {
    "cut": (
        "Corte directo",
        "La imagen cambia de golpe entre dos muestras consecutivas.",
        "Alineá el final del primer plano con el inicio del siguiente. Cortá sobre una acción y uní los clips sin transición.",
    ),
    "fade-out": (
        "Fundido a negro",
        "La luminosidad disminuye gradualmente hasta casi negro.",
        "Poné un fondo negro debajo del plano. Animá la opacidad del 100 % al 0 % durante el intervalo marcado.",
    ),
    "fade-in": (
        "Entrada desde negro",
        "La imagen gana luz de forma progresiva desde negro.",
        "Empezá con el clip sobre un fondo negro y subí su opacidad del 0 % al 100 % con dos fotogramas clave.",
    ),
    "flash": (
        "Destello",
        "Un pico muy breve de luz separa dos imágenes más oscuras.",
        "Superponé una capa blanca durante dos o tres cuadros. Subí la opacidad al centro y bajala enseguida.",
    ),
}


def detect(media):
    raw = ffmpeg_run(
        [
            "-i",
            str(media),
            "-map",
            "0:v:0",
            "-an",
            "-vf",
            f"fps={RATE},scale=48:27",
            "-pix_fmt",
            "rgb24",
            "-f",
            "rawvideo",
            "pipe:1",
        ]
    ).stdout
    frames = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 48 * 27 * 3)
    light = frames.mean(axis=1)
    delta = np.abs(np.diff(frames.astype(np.int16), axis=0)).mean(axis=1)
    events = []

    def add(kind, start, end):
        title, why, how = TECHNIQUES[kind]
        events.append(
            {
                "kind": kind,
                "time": round(start / RATE, 3),
                "end": round(end / RATE, 3),
                "title": title,
                "evidence": why,
                "recipe": how,
            }
        )

    for i in range(1, len(light)):
        if light[i] > 210 and light[i - 1] < 145:
            for j in range(i + 1, min(i + 4, len(light))):
                if light[j] < 145:
                    add("flash", i, j)
                    break
        if (light[i] < 5) != (light[i - 1] < 5):
            direction = 1 if light[i] >= 5 else -1
            start = i if direction == 1 else i - 1
            j = start
            while 0 <= j + direction < len(light) and abs(j - start) < RATE * 2:
                change = light[j + direction] - light[j]
                if change < 0.4 or change > 30:
                    break
                j += direction
            if abs(j - start) >= 4 and light[j] - light[start] > 18:
                add("fade-in" if direction == 1 else "fade-out", min(j, start), max(j, start))
    light_events = list(events)
    for i, change in enumerate(delta, 1):
        if change < 24 or change < 3 * np.median(delta[max(0, i - 6) : i + 5]):
            continue
        if not any(e["time"] - 0.1 <= i / RATE <= e["end"] + 0.1 for e in light_events):
            add("cut", i, i)
    return sorted(events, key=lambda e: e["time"])


def overview(media, folder, duration, events):
    last = max(0, duration - 0.1)
    times = {round(i * last / 11, 3) for i in range(12)}
    for event in spaced(events, 12):
        times.update(round(max(0, min(last, event["time"] + offset)), 3) for offset in (-0.12, 0.12))
    frames = []
    for i, time in enumerate(sorted(times)):
        name = f"frame-{i:02}.jpg"
        extract_frame(media, time, folder / name)
        frames.append({"time": time, "path": name})
    return frames
