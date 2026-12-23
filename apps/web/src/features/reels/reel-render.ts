export const REEL_TTL_MS = 15 * 60 * 1000;
export const REEL_MAX_BYTES = 100 * 1024 * 1024;
export const REEL_MAX_SECONDS = 10;
export const REEL_WIDTH = 720;
export const REEL_HEIGHT = 1280;
export type TextPosition = "top" | "center" | "bottom";
export type ReelFont = "classic" | "elegant" | "modern" | "strong";
export type ReelStyle = { text: string; position: TextPosition; size: number; font?: ReelFont; treatment?: "box" | "outline"; boxColor?: string; vertical?: number };
const fonts: Record<ReelFont,string> = { classic: "bold {size}px Georgia, serif", elegant: "{size}px 'Times New Roman', serif", modern: "bold {size}px system-ui, sans-serif", strong: "italic 900 {size}px Arial, sans-serif" };
export function readableInk(hex: string) {
  const color = /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#181818";
  const channels = [1,3,5].map(i => { const v = parseInt(color.slice(i,i+2),16)/255; return v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4; });
  const l = .2126*channels[0]+.7152*channels[1]+.0722*channels[2];
  return l > .179 ? "#111111" : "#ffffff";
}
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
export function drawReelFrame(canvas: HTMLCanvasElement, video: HTMLVideoElement | HTMLImageElement, style: ReelStyle) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("O navegador não disponibilizou a prévia.");
  const isVideo = "videoWidth" in video;
  const width = isVideo ? video.videoWidth : video.naturalWidth;
  const height = isVideo ? video.videoHeight : video.naturalHeight;
  if ((isVideo && video.readyState < 2) || !width || !height) return;
  const crop = reelCrop(width, height);
  ctx.fillStyle = "#171717"; ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);
  ctx.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, REEL_WIDTH, REEL_HEIGHT);
  const text = style.text.trim();
  if (!text) return;
  let size = Math.max(32, Math.min(62, style.size));
  const maxWidth = REEL_WIDTH - 128;
  const wrap = (currentSize:number) => {
    ctx.font = fonts[style.font ?? "modern"].replace("{size}",String(currentSize));
    const lines: string[]=[];
    for (const paragraph of text.split("\n")) {
      let line="";
      for (const word of paragraph.split(/\s+/)) {
        if(!word)continue;
        if(line && ctx.measureText(line+" "+word).width>maxWidth){lines.push(line);line="";}
        line=line?line+" "+word:word;
        while(ctx.measureText(line).width>maxWidth&&line.length>1){let end=line.length-1;while(end>1&&ctx.measureText(line.slice(0,end)).width>maxWidth)end--;lines.push(line.slice(0,end));line=line.slice(end);}
      }
      if(line)lines.push(line);
    }
    return lines;
  };
  let safeLines=wrap(size);
  // Fit long lists within the vertical safe area rather than cutting off text.
  while(safeLines.length*size*1.22+44>REEL_HEIGHT-140 && size>20){size-=2;safeLines=wrap(size);}
  const lineHeight = size * 1.22;
  const blockHeight = safeLines.length * lineHeight + 44;
  const defaultY = style.position === "top" ? 140 : style.position === "bottom" ? REEL_HEIGHT - blockHeight - 180 : (REEL_HEIGHT - blockHeight) / 2;
  const y = Math.max(24, Math.min(REEL_HEIGHT - blockHeight - 24, style.vertical === undefined ? defaultY : (REEL_HEIGHT-blockHeight) * Math.max(0,Math.min(100,style.vertical))/100));
  const color = style.boxColor && /^#[0-9a-f]{6}$/i.test(style.boxColor) ? style.boxColor : "#181818";
  const outline = style.treatment === "outline";
  if (!outline) { ctx.fillStyle = color; ctx.fillRect(36, y, REEL_WIDTH - 72, blockHeight); }
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = outline ? "#ffffff" : readableInk(color);
  if (outline) { ctx.lineJoin = "round"; ctx.lineWidth = Math.max(4,size*.11); ctx.strokeStyle = "#111111"; }
  safeLines.forEach((line,index) => {
    const lineY=y+22+lineHeight*(index+.5);
    if(outline)ctx.strokeText(line,REEL_WIDTH/2,lineY,maxWidth);
    ctx.fillText(line,REEL_WIDTH/2,lineY,maxWidth);
  });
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

// Still photo is rendered locally as a short video. No file upload or persistence.
export async function exportPhotoReel(canvas: HTMLCanvasElement, image: HTMLImageElement, duration: number, style: ReelStyle, signal: AbortSignal, progress: (value:number)=>void) {
  if (!supportsReelExport(canvas) || signal.aborted) throw new Error("Exportação local indisponível.");
  drawReelFrame(canvas,image,style);
  const stream = canvas.captureStream(30);
  let recorder: MediaRecorder | undefined;
  try {
    for (const mimeType of ["video/mp4;codecs=avc1.42001E","video/mp4","video/webm;codecs=vp9","video/webm;codecs=vp8","video/webm"]) {
      if (!MediaRecorder.isTypeSupported(mimeType)) continue;
      try { recorder = new MediaRecorder(stream,{mimeType,videoBitsPerSecond:3_000_000}); break; } catch { /* try next */ }
    }
    if (!recorder) throw new Error("Formato local indisponível.");
    const active=recorder;
    return await new Promise<Blob>((resolve,reject)=>{
      const chunks:Blob[]=[];let frame=0,done=false,failure:Error|undefined;
      const started=performance.now();
      const clean=()=>{cancelAnimationFrame(frame);clearTimeout(timer);signal.removeEventListener("abort",abort);document.removeEventListener("visibilitychange",visibility);};
      const stop=(error?:Error)=>{if(done)return;done=true;failure=error;clean();if(active.state!=="inactive")active.stop();else reject(error??new Error("Gravação interrompida."));};
      const abort=()=>stop(new Error("Sessão encerrada."));
      const visibility=()=>{if(document.hidden)stop(new Error("Mantenha o editor aberto durante a geração."));};
      const timer=setTimeout(()=>stop(new Error("Tempo limite da exportação.")),25000);
      active.ondataavailable=e=>{if(!failure&&e.data.size)chunks.push(e.data);};
      active.onerror=()=>stop(new Error("Erro na exportação."));
      active.onstop=()=>{clean();if(failure){chunks.length=0;reject(failure);return;}const blob=new Blob(chunks,{type:active.mimeType||chunks[0]?.type||"video/webm"});chunks.length=0;blob.size?resolve(blob):reject(new Error("Vídeo vazio."));};
      const tick=()=>{if(done)return;if(signal.aborted){abort();return;}try{drawReelFrame(canvas,image,style);const ms=performance.now()-started;progress(Math.min(100,Math.floor(ms/(duration*10))));if(ms>=duration*1000){stop();return;}frame=requestAnimationFrame(tick);}catch{stop(new Error("Não foi possível renderizar a foto."));}};
      signal.addEventListener("abort",abort,{once:true});document.addEventListener("visibilitychange",visibility);
      try{active.start(250);tick();}catch{stop(new Error("Não foi possível iniciar a gravação."));}
    });
  } finally { stream.getTracks().forEach(track=>track.stop()); }
}
