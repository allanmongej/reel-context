import { test } from "node:test";
import assert from "node:assert/strict";
import { unzipSync, strFromU8 } from "fflate";
import { detect, createArchive, validLink, validateMedia } from "./analysis.js";
test("bound browser work and restrict remote inputs", () => {
  assert.throws(() => validateMedia(91, 1, 640, 360));
  assert.throws(() => validateMedia(10, 100 * 1024 * 1024, 640, 360));
  assert.throws(() => validateMedia(Infinity, 1, 640, 360));
  assert.throws(() => validateMedia(10, 1, 8192, 8192));
  assert.equal(
    validLink("https://example.org/demo.mp4?sig=private").pathname,
    "/demo.mp4",
  );
  for (const url of [
    "http://localhost/",
    "file:///etc/hosts",
    "https://user:pass@host/a.mp4",
    "https://127.0.0.1/movie.mp4",
  ])
    assert.throws(() => validLink(url));
});
test("distinguish a cut, fade and short flash", () => {
  const values = [
    ...Array(12).fill(120),
    ...Array(12).fill(55),
    255,
    ...Array(12).fill(55),
    50,
    45,
    40,
    35,
    30,
    25,
    20,
    15,
    10,
    5,
    0,
  ];
  assert.deepEqual(
    detect(
      values.map((light, i) => ({
        light,
        delta: Math.abs(light - values[i - 1]) || 0,
        time: i / 12,
      })),
    ).map((e) => e.kind),
    ["cut", "flash", "fade-out"],
  );
});
test("export only the selected content and no object URLs", () => {
  const result = {
    source: { title: "file.mp4" },
    duration_seconds: 10,
    transcription: {
      segments: [
        { text: "skip", start: 0, end: 1 },
        { text: "keep", start: 3, end: 4 },
      ],
      status: "completed",
    },
    events: [],
    frames: [
      { path: "frame-01.jpg", time: 3, bytes: new Uint8Array([42]) },
      { path: "frame-02.jpg", time: 6, bytes: new Uint8Array([43]) },
    ],
    video: "blob:secret",
  };
  const files = unzipSync(createArchive(result, 2, 5, "# Notes"));
  assert.deepEqual(Object.keys(files).sort(), [
    "context.json",
    "context.md",
    "frame-01.jpg",
  ]);
  assert.doesNotMatch(strFromU8(files["context.json"]), /skip|secret/);
  assert.match(strFromU8(files["context.md"]), /frame-01.jpg/);
  assert.throws(() => createArchive(result, 4, 2, ""));
});
