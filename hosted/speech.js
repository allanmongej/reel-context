import { env, pipeline } from "./transformers.min.js";
env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.wasmPaths = {
  mjs: new URL("ort-wasm-simd-threaded.asyncify.mjs", self.location.href).href,
  wasm: new URL("ort-wasm-simd-threaded.asyncify.wasm", self.location.href)
    .href,
};
self.onmessage = async ({ data: { audio, language } }) => {
  try {
    self.postMessage({
      status: "Preparando la transcripción en tu dispositivo…",
    });
    const transcribe = await pipeline(
      "automatic-speech-recognition",
      "Xenova/whisper-base",
      {
        dtype: "q8",
        device: "wasm",
        revision: "64da57285918e20ea79ea5c88eed7197933abaa8",
      },
    );
    self.postMessage({ status: "Transcribiendo en tu dispositivo…" });
    const { chunks } = await transcribe(audio, {
      chunk_length_s: 25,
      stride_length_s: 4,
      return_timestamps: true,
      task: "transcribe",
      ...(language ? { language } : {}),
    });
    const segments = chunks
      .filter((c) => c.text.trim())
      .map((c) => ({
        start: c.timestamp[0] ?? 0,
        end: c.timestamp[1] ?? audio.length / 16000,
        text: c.text.trim(),
      }));
    self.postMessage({ segments });
  } catch (error) {
    console.warn("No se pudo iniciar la transcripción", error.message);
    self.postMessage({ error: true });
  }
};
