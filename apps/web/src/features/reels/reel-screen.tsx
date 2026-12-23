"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell } from "../../components/layout/app-shell";
import { getStoredSessionToken } from "../../lib/auth";
import { drawReelFrame, exportLocalReel, reelRemaining, reelWindow, seekReel, REEL_HEIGHT, REEL_MAX_BYTES, REEL_TTL_MS, REEL_WIDTH, type ReelStyle, type TextPosition } from "./reel-render";

const fieldClass = "min-h-11 w-full min-w-0 rounded-md border border-border-muted bg-white px-3 py-2 text-base";
const secondary = "min-h-11 rounded-md border border-border-muted bg-white px-3 py-2 text-sm font-semibold text-bordeaux disabled:opacity-50";
const primary = "min-h-11 rounded-md bg-bordeaux px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
type MediaState = { name: string; duration: number };
type Output = { url: string; filename: string; mp4: boolean };

export function ReelScreen() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sourceUrl = useRef("");
  const outputUrl = useRef("");
  const deadline = useRef(0);
  const generation = useRef(0);
  const activeRender = useRef<AbortController | null>(null);
  const previewFrame = useRef(0);
  const previewVersion = useRef(0);
  const [authenticated, setAuthenticated] = useState(false);
  const [media, setMedia] = useState<MediaState | null>(null);
  const [reading, setReading] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [start, setStart] = useState(0);
  const [length, setLength] = useState(10);
  const [text, setText] = useState("");
  const [caption, setCaption] = useState("");
  const [position, setPosition] = useState<TextPosition>("center");
  const [size, setSize] = useState(48);
  const [busy, setBusy] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [output, setOutput] = useState<Output | null>(null);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const style: ReelStyle = { text, position, size };

  const release = useCallback((keepDownloadUrl = false) => {
    generation.current++;
    activeRender.current?.abort(); activeRender.current = null;
    previewVersion.current++;
    cancelAnimationFrame(previewFrame.current);
    const video = videoRef.current;
    if (video) { video.onloadedmetadata = null; video.onerror = null; video.pause(); video.removeAttribute("src"); video.load(); }
    if (sourceUrl.current) URL.revokeObjectURL(sourceUrl.current);
    if (outputUrl.current) {
      const url = outputUrl.current;
      if (keepDownloadUrl) window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      else URL.revokeObjectURL(url);
    }
    sourceUrl.current = ""; outputUrl.current = ""; deadline.current = 0;
    const canvas = canvasRef.current;
    canvas?.getContext("2d")?.clearRect(0, 0, REEL_WIDTH, REEL_HEIGHT);
  }, []);
  const clear = useCallback((notice: string, keepDownloadUrl = false) => {
    release(keepDownloadUrl);
    setMedia(null); setReading(false); setRemaining(0); setBusy(false); setPreviewing(false); setOutput(null); setProgress(0); setStart(0); setLength(10);
    setError(""); setMessage(notice);
  }, [release]);
  const check = useCallback(() => {
    if (!deadline.current) return false;
    const seconds = reelRemaining(deadline.current);
    if (!seconds) { clear("A sessão de 15 minutos expirou. O vídeo foi removido do editor."); return false; }
    setRemaining(seconds); return true;
  }, [clear]);
  useEffect(() => {
    setAuthenticated(Boolean(getStoredSessionToken()));
    const timer = window.setInterval(check, 1000);
    const onPageHide = () => clear("A sessão foi encerrada ao sair do editor.");
    document.addEventListener("visibilitychange", check); window.addEventListener("focus", check); window.addEventListener("pagehide", onPageHide);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", check); window.removeEventListener("focus", check); window.removeEventListener("pagehide", onPageHide); release(); };
  }, [check, clear, release]);

  function invalidateOutput() {
    if (outputUrl.current) URL.revokeObjectURL(outputUrl.current);
    outputUrl.current = ""; setOutput(null); setProgress(0);
  }
  function stopPreview() {
    previewVersion.current++; cancelAnimationFrame(previewFrame.current); videoRef.current?.pause(); setPreviewing(false);
  }
  function choose(file?: File) {
    if (!file) return;
    clear("");
    if (file.size === 0 || file.size > REEL_MAX_BYTES || (file.type && !file.type.startsWith("video/"))) {
      setError("Selecione um vídeo válido de até 100 MB."); return;
    }
    const video = videoRef.current;
    if (!video) return;
    const session = generation.current;
    const name = file.name;
    const url = URL.createObjectURL(file);
    sourceUrl.current = url; deadline.current = Date.now() + REEL_TTL_MS;
    setReading(true); setRemaining(reelRemaining(deadline.current));
    video.onloadedmetadata = () => {
      if (session !== generation.current || !check()) return;
      if (!Number.isFinite(video.duration) || video.duration < 0.5 || !video.videoWidth) { clear(""); setError("O vídeo precisa ter duração mínima de 0,5 segundo."); return; }
      setMedia({ name, duration: video.duration }); setLength(Math.min(10, video.duration)); setReading(false);
    };
    video.onerror = () => { if (session === generation.current && sourceUrl.current) { clear(""); setError("O navegador não conseguiu abrir esse vídeo."); } };
    video.src = url; video.load();
  }
  // Source and output never enter an API call, storage, query string or database.
  useEffect(() => {
    const video = videoRef.current, canvas = canvasRef.current;
    if (!media || busy || previewing || !video || !canvas || !deadline.current) return;
    const draw = () => { if (deadline.current) drawReelFrame(canvas, video, { text, position, size }); };
    video.addEventListener("loadeddata", draw); video.addEventListener("seeked", draw);
    if (Math.abs(video.currentTime - start) >= 0.02) video.currentTime = start; else draw();
    return () => { video.removeEventListener("loadeddata", draw); video.removeEventListener("seeked", draw); };
  }, [media, start, text, position, size, busy, previewing]);

  async function playPreview() {
    if (!media || !check() || busy || !videoRef.current || !canvasRef.current) return;
    if (previewing) { stopPreview(); return; }
    const video = videoRef.current, canvas = canvasRef.current, session = generation.current, preview = ++previewVersion.current;
    setPreviewing(true); setError("");
    try {
      await seekReel(video, start);
      if (session !== generation.current || preview !== previewVersion.current || !check()) return;
      await video.play();
      if (preview !== previewVersion.current) { video.pause(); return; }
      const tick = () => {
        if (preview !== previewVersion.current || session !== generation.current) return;
        if (!reelRemaining(deadline.current)) { stopPreview(); check(); return; }
        drawReelFrame(canvas, video, style);
        if (video.ended || video.currentTime >= start + length) { stopPreview(); return; }
        previewFrame.current = requestAnimationFrame(tick);
      };
      tick();
    } catch { if (session === generation.current && preview === previewVersion.current) { stopPreview(); setError("Não foi possível reproduzir a prévia."); } }
  }

  async function generate() {
    const video = videoRef.current, canvas = canvasRef.current;
    if (!media || !video || !canvas || !check() || busy) return;
    stopPreview(); invalidateOutput(); setBusy(true); setError(""); setMessage("");
    const session = generation.current, controller = new AbortController();
    activeRender.current = controller;
    try {
      const blob = await exportLocalReel(canvas, video, reelWindow(media.duration, start, length), style, controller.signal, setProgress);
      if (session !== generation.current || !check()) return;
      const mp4 = blob.type.includes("mp4");
      const url = URL.createObjectURL(blob); outputUrl.current = url;
      setOutput({ url, filename: `similaria-reel.${mp4 ? "mp4" : "webm"}`, mp4 }); setProgress(100);
    } catch (err) {
      if (session === generation.current) setError(err instanceof Error ? err.message : "Não foi possível gerar o vídeo.");
    } finally { if (session === generation.current) { activeRender.current = null; setBusy(false); } }
  }
  function download() {
    if (!output || !check()) return;
    const a = document.createElement("a"); a.href = output.url; a.download = output.filename; document.body.append(a); a.click(); a.remove();
    clear("Download iniciado. O vídeo foi removido do editor.", true);
  }
  async function copyCaption() {
    if (!caption.trim()) return;
    try { await navigator.clipboard.writeText(caption); setMessage("Legenda copiada. Nenhuma publicação foi enviada."); }
    catch { setError("Selecione e copie a legenda manualmente."); }
  }

  return (
    <AppShell title="Estúdio de Reels" description="Crie um vídeo vertical com um trecho e um texto sobreposto. O arquivo fica somente no navegador.">
      <Link href="/crm" className="text-sm font-semibold text-bordeaux underline">Voltar ao CRM</Link>
      {!authenticated ? <p className="mt-5 text-sm">Entre na sua conta para abrir o editor.</p> : (
        <div className="mt-5 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
          <div className="min-w-0 space-y-5">
            <section className="rounded-lg border border-border-muted bg-white p-4 sm:p-5">
              <h2 className="font-serif text-xl text-bordeaux">Vídeo de origem</h2>
              <p className="mt-2 text-sm">MP4, MOV ou WebM, até 100 MB. Exporte um trecho de até 10 segundos, sem áudio, para adicionar a música na rede social.</p>
              <label className={`mt-4 inline-flex min-h-11 cursor-pointer items-center rounded-md border border-bordeaux px-3 text-sm font-semibold text-bordeaux focus-within:ring-2 focus-within:ring-bordeaux ${busy || previewing ? "opacity-50" : ""}`}>Selecionar vídeo
                <input type="file" accept="video/*,.mp4,.mov,.webm" className="sr-only" disabled={busy || previewing}
                  onChange={(event) => { choose(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
              </label>
              {(media || reading) && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <p className="min-w-0 break-all">{reading ? "Abrindo vídeo…" : media?.name}</p><button className={secondary} onClick={() => clear("Vídeo removido.")} type="button">Remover vídeo</button>
              </div>}
              {remaining > 0 && <p className="mt-3 text-sm font-semibold text-bordeaux">Sessão restante: <span className="tabular-nums">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2,"0")}</span></p>}
              <p className="mt-2 text-xs text-ink-charcoal/75">O vídeo fica no dispositivo por até 15 minutos e é removido ao baixar ou sair.</p>
            </section>
            <section className="rounded-lg border border-border-muted bg-white p-4 sm:p-5">
              <h2 className="font-serif text-xl text-bordeaux">Personalizar</h2>
              {media && <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-medium">Início do trecho (segundos)<input className={fieldClass} type="number" min="0" step="0.1" max={Math.max(0, media.duration-length)} value={Number(start.toFixed(2))} disabled={busy || previewing} onChange={e => { invalidateOutput(); setStart(reelWindow(media.duration, Number(e.target.value), length).start); }} /></label>
                <label className="grid gap-1 text-sm font-medium">Duração (segundos)<input className={fieldClass} type="number" min={Math.min(1,media.duration)} max={Math.min(10,media.duration)} step="0.1" value={Number(length.toFixed(2))} disabled={busy || previewing} onChange={e => { invalidateOutput(); const next=reelWindow(media.duration,start,Number(e.target.value)); setStart(next.start); setLength(next.duration); }} /></label>
              </div>}
              <label className="mt-3 grid gap-1 text-sm font-medium">Texto no vídeo<textarea className={fieldClass} rows={3} maxLength={150} value={text} disabled={busy || previewing} placeholder="Ex.: O que você precisa saber sobre a documentação" onChange={e => { invalidateOutput(); setText(e.target.value); }} /></label>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-medium">Posição do texto<select className={fieldClass} aria-label="Posição do texto" value={position} disabled={busy || previewing} onChange={e => { invalidateOutput();setPosition(e.target.value as TextPosition); }}><option value="top">Superior</option><option value="center">Central</option><option value="bottom">Inferior</option></select></label>
                <label className="grid gap-1 text-sm font-medium">Tamanho do texto<input className="accent-bordeaux" type="range" min={32} max={62} step={2} value={size} disabled={busy || previewing} onChange={e => { invalidateOutput();setSize(Number(e.target.value)); }} /></label>
              </div>
              <label className="mt-3 grid gap-1 text-sm font-medium">Legenda da publicação<textarea className={fieldClass} rows={4} maxLength={5000} value={caption} onChange={e => setCaption(e.target.value)} placeholder="Escreva ou cole a legenda revisada." /></label>
              <button className={`${secondary} mt-3`} type="button" disabled={!caption.trim()} onClick={() => void copyCaption()}>Copiar legenda</button>
            </section>
            {error && <p className="text-sm font-semibold text-bordeaux" role="alert">{error}</p>}
            {message && <p className="text-sm font-semibold text-success-deep" role="status">{message}</p>}
          </div>
          <section className="min-w-0 rounded-lg border border-border-muted bg-white p-4 sm:p-5">
            <h2 className="font-serif text-xl text-bordeaux">Prévia 9:16</h2>
            <div className="relative mx-auto mt-3 w-full max-w-[280px] overflow-hidden rounded-lg bg-ink-charcoal">
              <canvas ref={canvasRef} width={REEL_WIDTH} height={REEL_HEIGHT} className="block h-auto w-full" />
              {!media && <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white">Selecione um vídeo para conferir a prévia.</p>}
            </div>
            <video ref={videoRef} playsInline muted preload="metadata" aria-hidden="true" className="pointer-events-none fixed bottom-0 right-0 h-px w-px opacity-0" />
            <div className="mt-4 grid gap-2">
              <button type="button" className={secondary} disabled={!media || busy} onClick={() => void playPreview()}>{previewing ? "Pausar prévia" : "Reproduzir prévia"}</button>
              <button type="button" className={primary} disabled={!media || busy || previewing} onClick={() => void generate()}>{busy ? `Gerando vídeo… ${progress}%` : output ? "Gerar novamente" : "Gerar vídeo"}</button>
              {output && <><button type="button" className={primary} onClick={download}>Baixar {output.mp4 ? "MP4" : "WebM"}</button><p className="text-xs">{output.mp4 ? "Vídeo pronto. O editor descartará os arquivos após iniciar o download." : "O navegador exportou WebM. Para MP4, tente outro navegador compatível."}</p></>}
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
