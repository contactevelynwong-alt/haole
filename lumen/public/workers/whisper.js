// Whisper speech-to-text in a Web Worker (fallback when the Web Speech API is unavailable, e.g. Firefox).
let asr = null;
let loading = null;

async function load() {
  if (asr) return asr;
  if (loading) return loading;
  loading = (async () => {
    const { pipeline } = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/+esm");
    let device = "wasm";
    try {
      if (self.navigator?.gpu && (await self.navigator.gpu.requestAdapter())) device = "webgpu";
    } catch {}
    asr = await pipeline("automatic-speech-recognition", "onnx-community/whisper-base.en", {
      device,
      dtype: device === "webgpu" ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8",
      progress_callback: (p) => {
        if (p.status === "progress" && p.total) self.postMessage({ type: "progress", file: p.file, loaded: p.loaded, total: p.total });
      },
    });
    self.postMessage({ type: "ready", device });
    return asr;
  })();
  return loading;
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === "load") await load();
    else if (m.type === "transcribe") {
      const p = await load();
      const out = await p(m.audio);
      self.postMessage({ type: "text", id: m.id, text: (out.text || "").trim() });
    }
  } catch (err) {
    self.postMessage({ type: "error", id: m.id, message: String(err?.message ?? err) });
  }
};
