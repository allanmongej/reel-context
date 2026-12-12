import { Input, BlobSource, ALL_FORMATS, CanvasSink } from "mediabunny";
import {
  createArchive,
  detect,
  validLink,
  maxSize,
  MediaError,
  validateMedia,
} from "./analysis.js";
import recipes from "./recipes.json";

async function fetchMedia(link) {
  const url = validLink(link);
  if (
    /(^|\.)(youtube\.com|youtu\.be|tiktok\.com|instagram\.com|vimeo\.com|x\.com|twitter\.com)$/.test(
      url.hostname,
    )
  )
    throw new MediaError(
      "Esa página requiere ClipKit local. En esta web elegí el archivo o pegá un enlace directo al video.",
    );
  const signal = AbortSignal.timeout(45000);
  const response = await fetch(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal,
  });
  if (
    !response.ok ||
    !response.body ||
    response.headers.get("content-type")?.includes("text/")
  )
    throw new MediaError(
      "El sitio no entregó un video. Elegí el archivo desde tu dispositivo.",
    );
  if (Number(response.headers.get("content-length")) > maxSize)
    throw new MediaError("El archivo supera los 64 MB.");
  const reader = response.body.getReader(),
    parts = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > maxSize) {
      await reader.cancel();
      throw new MediaError("El archivo supera los 64 MB.");
    }
    parts.push(value);
  }
  return {
    file: new Blob(parts, {
      type: response.headers.get("content-type") || "video/mp4",
    }),
    source: { title: url.hostname, url: url.origin + url.pathname },
  };
}

function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
async function snapshot(sample, time, index) {
  const view = canvas(sample.width, sample.height);
  view.getContext("2d").drawImage(sample, 0, 0);
  const jpeg = await new Promise((resolve) =>
    view.toBlob(resolve, "image/jpeg", 0.82),
  );
  return {
    time,
    path: "frame-" + String(index).padStart(2, "0") + ".jpg",
    bytes: new Uint8Array(await jpeg.arrayBuffer()),
    url: URL.createObjectURL(jpeg),
  };
}
async function inspect(file, source, status) {
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });
  const frames = [];
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode()))
      throw new MediaError(
        "Tu navegador no puede leer este video. Probá un MP4 H.264 en Chrome o Safari actualizado.",
      );
    const width = track.displayWidth,
      height = track.displayHeight;
    const seconds = await input.computeDuration();
    validateMedia(seconds, file.size, width, height);
    const sink = new CanvasSink(track, {
      width: 420,
      height: 300,
      fit: "fill",
      poolSize: 2,
    });
    const ctx = canvas(48, 27).getContext("2d", { willReadFrequently: true });
    const timestamps = Array.from(
      { length: Math.ceil(seconds * 12) },
      (_, i) => i / 12,
    );
    let previous,
      idx = 0;
    const samples = [];
    for await (const item of sink.canvasesAtTimestamps(timestamps)) {
      const time = +timestamps[idx++].toFixed(3);
      if (!item) continue;
      ctx.drawImage(item.canvas, 0, 0, 48, 27);
      const pixels = ctx.getImageData(0, 0, 48, 27).data;
      let light = 0,
        delta = 0;
      for (let n = 0; n < pixels.length; n++) {
        if (n % 4 === 3) continue;
        light += pixels[n];
        if (previous) delta += Math.abs(pixels[n] - previous[n]);
      }
      samples.push({ time, light: light / 3888, delta: delta / 3888 });
      previous = pixels;
      if (idx % 12 === 0)
        status(
          "Analizando imagen · " +
            Math.round((idx / timestamps.length) * 100) +
            " %",
        );
    }
    if (!samples.length)
      throw new MediaError("No encontramos imágenes en el archivo.");
    const events = detect(samples).map((e) => {
      const [title, evidence, recipe] = recipes[e.kind];
      return { ...e, title, evidence, recipe };
    });
    const times = new Set(
      Array.from({ length: 24 }, (_, n) => +((n / 24) * seconds).toFixed(3)),
    );
    for (const e of events.slice(0, 12)) {
      times.add(Math.max(0, e.time - 0.1));
      times.add(Math.min(seconds - 0.01, e.time + 0.1));
    }
    const stills = new CanvasSink(track, {
      width: Math.max(2, Math.round((480 * width) / Math.max(width, height))),
      poolSize: 2,
    });
    const sorted = [...times].sort((a, b) => a - b);
    let index = 0;
    for await (const item of stills.canvasesAtTimestamps(sorted)) {
      const time = +sorted[index++].toFixed(3);
      if (item) frames.push(await snapshot(item.canvas, time, frames.length));
    }
    if (!frames.length)
      throw new MediaError("El video no tiene fotogramas utilizables.");
    const audio = await input.getPrimaryAudioTrack();
    return {
      source,
      width,
      height,
      duration_seconds: +seconds.toFixed(3),
      events,
      frames,
      video: URL.createObjectURL(file),
      file,
      transcription: { status: audio ? "pending" : "no_audio", segments: [] },
    };
  } catch (error) {
    for (const f of frames) URL.revokeObjectURL(f.url);
    if (error instanceof MediaError) throw error;
    throw new MediaError(
      "No se pudo leer el video. Probá otro archivo MP4 o WebM compatible con tu navegador.",
      { cause: error },
    );
  } finally {
    input.dispose();
  }
}

async function run(path, body, status) {
  const demo = path === "/session";
  const { file, source } = demo
    ? {
        file: await (await fetch("sample.mp4")).blob(),
        source: {
          title: "Erupciones solares",
          creator: "NASA Goddard / SDO",
          url: "https://svs.gsfc.nasa.gov/14536/",
        },
      }
    : path === "/url"
      ? await fetchMedia(body)
      : { file: body, source: { title: body.name } };
  const data = await inspect(file, source, status);
  data.id = demo ? "sample" : "local";
  return data;
}

async function download(data, start, end, summary) {
  let added;
  try {
    if (!data.frames.some((f) => f.time >= start && f.time <= end)) {
      const input = new Input({
        source: new BlobSource(data.file),
        formats: ALL_FORMATS,
      });
      try {
        const stills = new CanvasSink(await input.getPrimaryVideoTrack(), {
          width: 360,
        });
        const item = await stills.getCanvas(start);
        if (!item) throw new MediaError("Ampliá el intervalo.");
        added = await snapshot(item.canvas, start, data.frames.length);
        data = { ...data, frames: [added] };
      } finally {
        input.dispose();
      }
    }
    const archive = new Blob([createArchive(data, start, end, summary)], {
      type: "application/zip",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(archive);
    a.download = "clipkit-context.zip";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  } finally {
    if (added) URL.revokeObjectURL(added.url);
  }
}

let worker;
function release(data) {
  worker?.terminate();
  worker = null;
  if (!data) return;
  URL.revokeObjectURL(data.video);
  for (const frame of data.frames) URL.revokeObjectURL(frame.url);
}
function speech(data, panel, done) {
  const hint = document.createElement("p");
  hint.setAttribute("role", "status");
  hint.textContent =
    "Whisper Base transcribe en tu navegador. La primera vez descarga el modelo y el motor (aprox. 105 MB). El audio se queda en tu dispositivo.";
  const button = document.createElement("button");
  button.className = "primary";
  button.textContent = "Transcribir en este dispositivo";
  const language = document.createElement("select");
  language.setAttribute("aria-label", "Idioma de la voz");
  for (const [text, value] of [
    ["Español", "es"],
    ["Inglés", "en"],
    ["Portugués", "pt"],
    ["Francés", "fr"],
    ["Italiano", "it"],
    ["Alemán", "de"],
    ["Detectar idioma", ""],
  ])
    language.add(new Option(text, value));
  panel.append(hint, language, button);
  button.onclick = async () => {
    language.disabled = button.disabled = true;
    const fail = () => {
      worker?.terminate();
      worker = null;
      hint.textContent =
        "No se pudo transcribir en este navegador. Probá de nuevo o usá ClipKit local.";
      language.disabled = button.disabled = false;
    };
    try {
      hint.textContent = "Preparando el audio…";
      const context = new OfflineAudioContext(
        1,
        Math.ceil(16000 * data.duration_seconds),
        16000,
      );
      const node = context.createBufferSource();
      node.buffer = await context.decodeAudioData(
        await data.file.arrayBuffer(),
      );
      if (!panel.contains(button)) return;
      node.connect(context.destination);
      node.start();
      const audio = (await context.startRendering()).getChannelData(0);
      if (!panel.contains(button)) return;
      worker = new Worker("speech.js", { type: "module" });
      worker.onerror = fail;
      worker.onmessage = ({ data: message }) => {
        if (message.error) return fail();
        if (message.status) {
          hint.textContent = message.status;
          return;
        }
        data.transcription = {
          status: message.segments.length ? "completed" : "no_speech",
          segments: message.segments,
        };
        worker.terminate();
        worker = null;
        done();
      };
      worker.postMessage({ audio, language: language.value }, [audio.buffer]);
    } catch {
      if (panel.contains(button)) fail();
    }
  };
}
window.clipkitBrowser = { run, release, download, speech };
