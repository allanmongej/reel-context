import { zipSync, strToU8 } from "fflate";

export class MediaError extends Error {}
export const maxSize = 64 * 1024 * 1024;
export function validateMedia(seconds, bytes, w, h) {
  if (!(
    seconds > 0 &&
    seconds <= 90 &&
    bytes > 0 &&
    bytes <= maxSize &&
    w > 0 &&
    h > 0 &&
    w * h <= 4096 * 2160
  ))
    throw new MediaError(
      "Elegí un video de hasta 90 segundos, 64 MB y resolución 4K.",
    );
}
export function validLink(value) {
  const u = new URL(value);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(u.hostname) ||
    /\.(local|internal|localhost)$/.test(u.hostname)
  )
    throw new MediaError("Usá un enlace HTTPS público a un archivo de video.");
  return u;
}
export function detect(samples) {
  const events = [];
  const add = (kind, i, j = i) =>
    events.push({ kind, time: samples[i].time, end: samples[j].time });
  for (let i = 1; i < samples.length; i++) {
    const light = samples[i].light,
      prev = samples[i - 1].light;
    if (light > 210 && prev < 145) {
      for (let j = i + 1; j < Math.min(i + 4, samples.length); j++) {
        if (samples[j].light < 145) {
          add("flash", i, j);
          break;
        }
      }
    }
    if (light < 5 !== prev < 5) {
      const d = light >= 5 ? 1 : -1,
        start = d === 1 ? i : i - 1;
      let j = start;
      while (samples[j + d] && Math.abs(j - start) < 24) {
        const change = samples[j + d].light - samples[j].light;
        if (change < 0.4 || change > 30) break;
        j += d;
      }
      if (
        Math.abs(j - start) >= 4 &&
        samples[j].light - samples[start].light > 18
      )
        add(
          d === 1 ? "fade-in" : "fade-out",
          Math.min(start, j),
          Math.max(start, j),
        );
    }
  }
  const lighting = events.slice();
  for (let i = 1; i < samples.length; i++) {
    const { delta, time } = samples[i];
    if (
      delta < 24 ||
      lighting.some((e) => e.time - 0.1 <= time && time <= e.end + 0.1)
    )
      continue;
    const values = samples
      .slice(Math.max(1, i - 5), i + 6)
      .map((x) => x.delta)
      .sort((a, b) => a - b);
    if (delta >= 3 * values[Math.floor(values.length / 2)]) add("cut", i);
  }
  return events.sort((a, b) => a.time - b.time);
}
export function createArchive(data, start, end, summary) {
  if (!(start >= 0 && start < end && end <= data.duration_seconds))
    throw new MediaError("Revisá el intervalo.");
  const { source, width, height, duration_seconds, transcription } = data;
  const frames = data.frames.filter((f) => f.time >= start && f.time <= end);
  const context = {
    source,
    width,
    height,
    duration_seconds,
    start,
    end,
    speech_status: transcription.status,
    segments: transcription.segments.filter(
      (s) => s.start < end && s.end > start,
    ),
    events: data.events.filter((e) => e.time < end && e.end >= start),
    frames: frames.map(({ path, time }) => ({ path, time })),
  };
  const markdown =
    summary +
    "\n\n## Fotogramas\n" +
    frames.map((f) => "![" + f.time + " s](" + f.path + ")").join("\n");
  return zipSync(
    {
      "context.md": strToU8(markdown),
      "context.json": strToU8(JSON.stringify(context, null, 2)),
      ...Object.fromEntries(frames.map((f) => [f.path, f.bytes])),
    },
    { level: 0 },
  );
}
