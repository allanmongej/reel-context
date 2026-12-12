import { build } from "esbuild";
import {
  appendFileSync,
  copyFileSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
const source = "../src/clipkit_video/web/";
mkdirSync("dist", { recursive: true });
for (const file of ["sample.mp4", "style.css", "icon.svg", "app.js"])
  copyFileSync(source + file, "dist/" + file);
const local = readFileSync(source + "index.html", "utf8");
const help = local.indexOf("<h3>1.");
const end = local.indexOf('<form method="dialog">');
if (help < 0 || end < help || !local.includes("<!-- engine -->"))
  throw Error("Revisá la plantilla de ClipKit");
const html = (
  local.slice(0, help) +
  `
<h3>1. Elegí un video</h3>
<p>Abrí un MP4 o WebM compatible con tu navegador, de hasta 90 segundos y 64 MB. El archivo se analiza en este dispositivo. Para enlaces directos HTTPS, el sitio de origen debe permitir CORS y recibirá la solicitud desde tu navegador.</p>
<p>Para páginas de Instagram, YouTube, TikTok, X o Vimeo, usá <a href="https://github.com/allanmongej/reel-context/tree/feat/video-workbench" target="_blank" rel="noreferrer"><u>ClipKit local ↗</u></a> o elegí un archivo autorizado.</p>
<h3>2. Explorá los momentos</h3>
<p>Detectamos posibles cortes, destellos y fundidos a 12 muestras por segundo. Verificá cada sugerencia. Para reconocer la voz elegí Transcripción. El modelo se descarga desde Hugging Face a tu dispositivo solo si lo pedís.</p>
<h3>3. Exportá el contexto</h3>
<p>En Contexto elegí el intervalo en segundos. El ZIP incluye Markdown, JSON y fotogramas. Los segmentos de voz pueden extenderse fuera del intervalo. Al recargar la página se descarta el análisis.</p>
<p>Ejemplo de NASA Goddard / SDO. <a href="licenses.txt" target="_blank"><u>Créditos y licencias ↗</u></a></p>
` +
  local.slice(end)
)
  .replace("<!-- engine -->", '<script defer src="browser.js"></script>')
  .replace("Pegá el enlace de un video", "Enlace directo a MP4 o WebM")
  .replace(
    "YouTube · Instagram · TikTok · X · Vimeo",
    "MP4 o WebM · 90 s · 64 MB",
  )
  .replace("Subir archivo", "Elegir archivo")
  .replace("Whisper + FFmpeg", "Whisper + WebCodecs")
  .replace(
    "video/mp4,video/quicktime,video/webm,.mov,.m4v",
    "video/mp4,video/webm",
  );
writeFileSync("dist/index.html", html);
appendFileSync(
  "dist/style.css",
  "#voice select{display:block;font:inherit;color:inherit;background:var(--panel);border:1px solid #555;border-radius:8px;padding:11px;margin:14px 0;width:100%}",
);
await build({
  entryPoints: ["browser.js"],
  outfile: "dist/browser.js",
  bundle: true,
  minify: true,
  target: "es2022",
  legalComments: "inline",
});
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
