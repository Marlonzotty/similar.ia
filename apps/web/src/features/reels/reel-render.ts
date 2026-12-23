export const REEL_TTL_MS = 15 * 60 * 1000;
export const REEL_MAX_BYTES = 100 * 1024 * 1024;
export const REEL_MAX_SECONDS = 10;
export const REEL_WIDTH = 720;
export const REEL_HEIGHT = 1280;
export type TextPosition = "top" | "center" | "bottom";
export type ReelStyle = { text: string; position: TextPosition; size: number };
export function reelRemaining(deadline: number, now = Date.now()) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}
export function reelWindow(sourceDuration: number, start: number, requested: number) {
  const safeDuration = Number.isFinite(sourceDuration) ? Math.max(0, sourceDuration) : 0;
  const length = Math.min(safeDuration, REEL_MAX_SECONDS, Math.max(1, Number.isFinite(requested) ? requested : REEL_MAX_SECONDS));
  return { start: Math.max(0, Math.min(Number.isFinite(start) ? start : 0, safeDuration - length)), duration: length };
}
export function reelCrop(width: number, height: number) {
  const ratio = REEL_WIDTH / REEL_HEIGHT;
  const cropWidth = Math.min(width, height * ratio);
  const cropHeight = Math.min(height, width / ratio);
  return { x: (width - cropWidth) / 2, y: (height - cropHeight) / 2, width: cropWidth, height: cropHeight };
}
export function drawReelFrame(canvas: HTMLCanvasElement, video: HTMLVideoElement, style: ReelStyle) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("O navegador não disponibilizou a prévia.");
  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
  const crop = reelCrop(video.videoWidth, video.videoHeight);
  ctx.fillStyle = "#171717"; ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);
  ctx.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, REEL_WIDTH, REEL_HEIGHT);
  const text = style.text.trim();
  if (!text) return;
  const size = Math.max(32, Math.min(62, style.size));
  ctx.font = `bold ${size}px system-ui, sans-serif`;
  const maxWidth = REEL_WIDTH - 128;
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      if (!word) continue;
      if (line && ctx.measureText(line + " " + word).width > maxWidth) { lines.push(line); line = ""; }
      const combined = line ? line + " " + word : word;
      line = combined;
      while (ctx.measureText(line).width > maxWidth && line.length > 1) {
        let end = line.length - 1;
        while (end > 1 && ctx.measureText(line.slice(0, end)).width > maxWidth) end--;
        lines.push(line.slice(0, end)); line = line.slice(end);
      }
    }
    if (line) lines.push(line);
  }
  const safeLines = lines.slice(0, 12);
  const lineHeight = size * 1.22;
  const blockHeight = safeLines.length * lineHeight + 44;
  const y = style.position === "top" ? 140 : style.position === "bottom" ? REEL_HEIGHT - blockHeight - 180 : (REEL_HEIGHT - blockHeight) / 2;
  ctx.fillStyle = "rgba(18,18,18,0.78)";
  ctx.fillRect(36, y, REEL_WIDTH - 72, blockHeight);
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#ffffff";
  safeLines.forEach((line, index) => ctx.fillText(line, REEL_WIDTH / 2, y + 22 + lineHeight * (index + 0.5), maxWidth));
}
export function seekReel(video: HTMLVideoElement, time: number, signal?: AbortSignal) {
  if (signal?.aborted) return Promise.reject(new Error("Sessão encerrada."));
  if (Math.abs(video.currentTime - time) < 0.02 && video.readyState >= 2) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timer); video.removeEventListener("seeked", ready); video.removeEventListener("error", failed); signal?.removeEventListener("abort", aborted);
      if (error) reject(error); else resolve();
    };
    const ready = () => finish();
    const failed = () => finish(new Error("Não foi possível ler o trecho selecionado."));
    const aborted = () => finish(new Error("Sessão encerrada."));
    const timer = setTimeout(failed, 5000);
    video.addEventListener("seeked", ready, { once: true }); video.addEventListener("error", failed, { once: true }); signal?.addEventListener("abort", aborted, { once: true });
    video.currentTime = time;
  });
}
export function supportsReelExport(canvas: HTMLCanvasElement) {
  return typeof MediaRecorder !== "undefined" && typeof canvas.captureStream === "function";
}
export async function exportLocalReel(canvas: HTMLCanvasElement, video: HTMLVideoElement, window: {start:number;duration:number}, style: ReelStyle, signal: AbortSignal, progress: (value:number)=>void) {
  if (!supportsReelExport(canvas)) throw new Error("Este navegador não permite exportar vídeo localmente. Tente uma versão atualizada do Safari ou Chrome.");
  await seekReel(video, window.start, signal);
  if (signal.aborted) throw new Error("Sessão encerrada.");
  drawReelFrame(canvas, video, style);
  const stream = canvas.captureStream(30);
  const formats = ["video/mp4;codecs=avc1.42001E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  let recorder: MediaRecorder | undefined;
  try {
    for (const mimeType of formats) {
      if (!MediaRecorder.isTypeSupported(mimeType)) continue;
      try { recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_000_000 }); break; } catch { /* try the next supported local codec */ }
    }
    if (!recorder) throw new Error("Não foi possível iniciar um formato de vídeo compatível.");
    const active = recorder;
    return await new Promise<Blob>((resolve, reject) => {
      const chunks: Blob[] = [];
      let frame = 0, finished = false, failure: Error | undefined;
      const cleanup = () => {
        cancelAnimationFrame(frame); clearTimeout(timer); video.pause();
        signal.removeEventListener("abort", abort); document.removeEventListener("visibilitychange", visibility);
      };
      const finish = (error?: Error) => {
        if (finished) return; finished = true; failure = error; cleanup();
        if (active.state !== "inactive") active.stop();
        else reject(error ?? new Error("A gravação terminou antes do esperado."));
      };
      const abort = () => finish(new Error("Sessão encerrada."));
      const visibility = () => { if (document.hidden) finish(new Error("Mantenha o editor aberto enquanto o vídeo é gerado.")); };
      const timer = setTimeout(() => finish(new Error("A exportação demorou além do limite. Tente novamente.")), 25000);
      active.ondataavailable = (event) => { if (!failure && event.data.size) chunks.push(event.data); };
      active.onerror = () => finish(new Error("Erro do navegador ao codificar o vídeo."));
      active.onstop = () => {
        cleanup();
        if (failure) { chunks.length = 0; reject(failure); return; }
        const result = new Blob(chunks, { type: active.mimeType || chunks[0]?.type || "video/webm" });
        chunks.length = 0;
        if (!result.size) reject(new Error("O vídeo exportado ficou vazio.")); else resolve(result);
      };
      const tick = () => {
        if (finished) return;
        try {
          if (signal.aborted) { abort(); return; }
          drawReelFrame(canvas, video, style);
          const elapsed = video.currentTime - window.start;
          progress(Math.min(100, Math.max(0, Math.floor(elapsed / window.duration * 100))));
          if (video.ended || elapsed >= window.duration - 0.03) { finish(); return; }
          frame = requestAnimationFrame(tick);
        } catch { finish(new Error("Não foi possível renderizar o quadro.")); }
      };
      signal.addEventListener("abort", abort, { once: true }); document.addEventListener("visibilitychange", visibility);
      try { active.start(250); video.play().then(tick, () => finish(new Error("O navegador não conseguiu reproduzir este vídeo."))); }
      catch { finish(new Error("Não foi possível iniciar a gravação.")); }
    });
  } finally { video.pause(); stream.getTracks().forEach((track) => track.stop()); }
}
