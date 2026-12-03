// Kokoro TTS in a Web Worker. Model (~90 MB, q8) downloads once from the Hugging Face hub and is cached by the browser.
let tts = null;
let loading = null;

async function load(device) {
  if (tts) return tts;
  if (loading) return loading;
  loading = (async () => {
    const { KokoroTTS } = await import("https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm");
    tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
      dtype: device === "webgpu" ? "fp32" : "q8",
      device,
      progress_callback: (p) => {
        if (p.status === "progress" && p.total) self.postMessage({ type: "progress", file: p.file, loaded: p.loaded, total: p.total });
      },
    });
    return tts;
  })();
  return loading;
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === "load") {
      let device = "wasm";
      try {
        if (m.webgpu && self.navigator?.gpu && (await self.navigator.gpu.requestAdapter())) device = "webgpu";
      } catch {}
      await load(device);
      self.postMessage({ type: "ready", device });
    } else if (m.type === "generate") {
      const t = await load("wasm");
      const audio = await t.generate(m.text, { voice: m.voice || "af_heart", speed: m.speed || 1 });
      const samples = audio.audio;
      self.postMessage({ type: "audio", id: m.id, samples, sampleRate: audio.sampling_rate }, [samples.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: "error", id: m.id, message: String(err?.message ?? err) });
  }
};
