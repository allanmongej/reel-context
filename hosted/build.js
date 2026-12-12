import { build } from "esbuild";
import { copyFileSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
const source = "../src/clipkit_video/web/";
mkdirSync("dist", { recursive: true });
for (const file of [
  "sample.mp4",
  "manrope.woff2",
  "preview.jpg",
  "style.css",
  "icon.svg",
  "app.js",
  "prompt.mjs",
])
  copyFileSync(source + file, "dist/" + file);
const local = readFileSync(source + "index.html", "utf8");
if (!local.includes('data-edition="local"'))
  throw Error("Revisá la plantilla de ClipKit");
const html = local
  .replace('data-edition="local"', 'data-edition="browser"')
  .replace(
    "video/mp4,video/quicktime,video/webm,.mov,.m4v",
    "video/mp4,video/webm",
  );
writeFileSync("dist/index.html", html);
await build({
  entryPoints: ["browser.js"],
  outfile: "dist/browser.js",
  bundle: true,
  minify: true,
  target: "es2022",
  legalComments: "inline",
});
copyFileSync("assistant.js", "dist/assistant.js");
copyFileSync("speech.js", "dist/speech.js");
for (const file of [
  "transformers.min.js",
  "ort-wasm-simd-threaded.asyncify.mjs",
  "ort-wasm-simd-threaded.asyncify.wasm",
])
  copyFileSync(
    (file.startsWith("ort-")
      ? "node_modules/onnxruntime-web/dist/"
      : "node_modules/@huggingface/transformers/dist/") + file,
    "dist/" + file,
  );
const notices = [
  "../LICENSE",
  source + "OFL.txt",
  "../THIRD_PARTY_NOTICES.md",
  "node_modules/mediabunny/LICENSE",
  "node_modules/fflate/LICENSE",
  "node_modules/@huggingface/transformers/LICENSE",
  "ONNX-LICENSE",
];
writeFileSync(
  "dist/licenses.txt",
  "Mediabunny source: https://github.com/Vanilagy/mediabunny/tree/v1.66.7\n" +
    notices
      .map((file) => file + "\n" + readFileSync(file, "utf8"))
      .join("\n\n"),
);
