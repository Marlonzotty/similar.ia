"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell } from "../../components/layout/app-shell";
import { generateReelHooks, generateReelCaption, type ReelBrief, type ReelGoal } from "../../lib/api-client";
import { getStoredSessionUser, getStoredSessionToken } from "../../lib/auth";
import { drawReelFrame, exportLocalReel, exportPhotoReel, reelRemaining, reelWindow, seekReel, REEL_HEIGHT, REEL_MAX_BYTES, REEL_TTL_MS, REEL_WIDTH, type ReelStyle, type TextPosition, type ReelFont } from "./reel-render";

const fieldClass = "min-h-11 w-full min-w-0 rounded-md border border-border-muted bg-white px-3 py-2 text-base";
const secondary = "min-h-11 rounded-md border border-border-muted bg-white px-3 py-2 text-sm font-semibold text-bordeaux disabled:opacity-50";
const primary = "min-h-11 rounded-md bg-bordeaux px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
type MediaState = { name: string; duration: number; kind: "video" | "photo" };
type Output = { url: string; filename: string; mp4: boolean };
const goals: Record<ReelGoal, string> = {
  educate: "Explicar um assunto",
  clarify: "Responder uma dúvida",
  practical: "Dar orientações gerais",
  myths: "Esclarecer mitos"
};

export function ReelScreen() {
  const imageRef = useRef<HTMLImageElement | null>(null);
  const profileKey = useRef("");
  const [step, setStep] = useState(1);
  const [brief, setBrief] = useState<ReelBrief>({ niche: "Advocacia", topic: "", audience: "", context: "", goal: "educate", language: "pt-BR", format: "hook_caption" });
  const [handle, setHandle] = useState("");
  const [hooks, setHooks] = useState<string[]>([]);
  const [chosenHook, setChosenHook] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [embeddedBrowser, setEmbeddedBrowser] = useState(false);
  const [font,setFont] = useState<ReelFont>("modern");
  const [treatment,setTreatment] = useState<"box"|"outline">("box");
  const [boxColor,setBoxColor] = useState("#ffffff");
  const [vertical,setVertical] = useState(66);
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
  const position: TextPosition = "center";
  const [size, setSize] = useState(48);
  const [busy, setBusy] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [output, setOutput] = useState<Output | null>(null);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const style: ReelStyle = { text, position, size, font, treatment, boxColor, vertical };

  const release = useCallback((keepDownloadUrl = false) => {
    generation.current++;
    activeRender.current?.abort(); activeRender.current = null;
    previewVersion.current++;
    cancelAnimationFrame(previewFrame.current);
    const video = videoRef.current;
    if (video) { video.onloadedmetadata = null; video.onerror = null; video.pause(); video.removeAttribute("src"); video.load(); }
    if (imageRef.current) { imageRef.current.onload=null; imageRef.current.onerror=null; imageRef.current.src=""; imageRef.current=null; }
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
    const user = getStoredSessionUser();
    setAuthenticated(Boolean(getStoredSessionToken()));
    setEmbeddedBrowser(/Instagram|FBAN|FBAV/i.test(navigator.userAgent));
    if (user?.id) {
      profileKey.current = "similaria.reels.profile." + user.id;
      try {
        const stored = JSON.parse(localStorage.getItem(profileKey.current) || "{}");
        setHandle(typeof stored.handle === "string" ? stored.handle.slice(0,80) : "");
        setBrief(current => ({ ...current,
          niche: typeof stored.niche === "string" ? stored.niche.slice(0,120) : current.niche,
          language: ["pt-BR","en","es"].includes(stored.language) ? stored.language : current.language,
          format: ["hook_caption","list"].includes(stored.format) ? stored.format : current.format
        }));
      } catch { /* optional device preferences */ }
    }

    const timer = window.setInterval(check, 1000);
    const onPageHide = () => clear("A sessão foi encerrada ao sair do editor.");
    document.addEventListener("visibilitychange", check); window.addEventListener("focus", check); window.addEventListener("pagehide", onPageHide);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", check); window.removeEventListener("focus", check); window.removeEventListener("pagehide", onPageHide); release(); };
  }, [check, clear, release]);

  function saveProfile() {
    if (profileKey.current) try { localStorage.setItem(profileKey.current,JSON.stringify({handle,niche:brief.niche,language:brief.language,format:brief.format})); } catch { /* optional */ }
  }
  function updateBrief(patch: Partial<ReelBrief>) {
    if (!Object.entries(patch).some(([key, value]) => brief[key as keyof ReelBrief] !== value)) return;
    const hadContent = Boolean(chosenHook || hooks.length || caption || output);
    setBrief(current => ({ ...current, ...patch }));
    if (hadContent) {
      setHooks([]); setChosenHook(""); setText(""); setCaption("");
      invalidateOutput();
      setMessage("Contexto alterado. Gere ou escreva um novo gancho para continuar.");
    }
  }
  async function suggestHooks() {
    if(aiBusy || brief.niche.trim().length<2 || brief.topic.trim().length<2)return;
    saveProfile(); invalidateOutput(); setAiBusy(true); setError(""); setMessage(""); setHooks([]); setChosenHook(""); setText(""); setCaption("");
    setStep(2);
    try { const result = await generateReelHooks(brief,getStoredSessionToken()); setHooks(result.hooks); }
    catch(error){setError(error instanceof Error?error.message:"Não foi possível gerar ganchos. Escreva um manualmente.");}
    finally{setAiBusy(false);}
  }
  function chooseHook(hook:string) {
    invalidateOutput(); setChosenHook(hook);setText(hook);setCaption("");setError("");
  }
  async function suggestCaption() {
    if(aiBusy || !chosenHook.trim())return;
    setStep(4); setAiBusy(true);setError("");
    try {
      const result=await generateReelCaption({...brief,hook:chosenHook.trim()},getStoredSessionToken());
      setCaption(result.caption);
      if(brief.format==="list"){invalidateOutput();setText(chosenHook+"\n"+result.items.map((item,index)=>(index+1)+". "+item).join("\n"));setSize(48);}
    } catch(error) {setError(error instanceof Error?error.message:"Não foi possível gerar a legenda. Edite manualmente.");}
    finally {setAiBusy(false);}
  }
  function manualStart() {
    saveProfile(); setStep(2);setError("");setMessage("");
  }
  function goTo(next:number) {
    if(busy||previewing||aiBusy)return;
    setError("");setStep(next);
  }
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
    const photo=/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) || (!file.type && /\.(png|jpe?g|webp|heic|heif)$/i.test(file.name));
    if (file.size === 0 || file.size > REEL_MAX_BYTES || (file.type && !file.type.startsWith("video/") && !photo)) {
      setError("Selecione um vídeo ou foto válido de até 100 MB."); return;
    }
    const video = videoRef.current;
    if (!video) return;
    const session = generation.current;
    const name = file.name;
    const url = URL.createObjectURL(file);
    sourceUrl.current = url; deadline.current = Date.now() + REEL_TTL_MS;
    setReading(true); setRemaining(reelRemaining(deadline.current));
    if(photo){
      const image=new Image();imageRef.current=image;
      image.onload=()=>{if(session!==generation.current||!check())return;setMedia({name,duration:10,kind:"photo"});setLength(10);setReading(false);};
      image.onerror=()=>{if(session===generation.current){clear("");setError("Não foi possível abrir a foto neste navegador.");}};
      image.src=url;return;
    }
    video.onloadedmetadata = () => {
      if (session !== generation.current || !check()) return;
      if (!Number.isFinite(video.duration) || video.duration < 0.5 || !video.videoWidth) { clear(""); setError("O vídeo precisa ter duração mínima de 0,5 segundo."); return; }
      setMedia({ name, duration: video.duration, kind: "video" }); setLength(Math.min(10, video.duration)); setReading(false);
    };
    video.onerror = () => { if (session === generation.current && sourceUrl.current) { clear(""); setError("O navegador não conseguiu abrir esse vídeo."); } };
    video.src = url; video.load();
  }
  // Source and output never enter an API call, storage, query string or database.
  useEffect(() => {
    const video = videoRef.current, canvas = canvasRef.current;
    if (!media || busy || previewing || !video || !canvas || !deadline.current) return;
    const currentStyle={text,position,size,font,treatment,boxColor,vertical};
    if(media.kind==="photo" && imageRef.current){drawReelFrame(canvas,imageRef.current,currentStyle);return;}
    const draw = () => { if (deadline.current) drawReelFrame(canvas, video, currentStyle); };
    video.addEventListener("loadeddata", draw); video.addEventListener("seeked", draw);
    if (Math.abs(video.currentTime - start) >= 0.02) video.currentTime = start; else draw();
    return () => { video.removeEventListener("loadeddata", draw); video.removeEventListener("seeked", draw); };
  }, [media, start, text, position, size, font, treatment, boxColor, vertical, busy, previewing, step]);

  async function playPreview() {
    if (!media || !check() || busy || !videoRef.current || !canvasRef.current) return;
    if(media.kind==="photo"){ if(imageRef.current)drawReelFrame(canvasRef.current,imageRef.current,style);return; }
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
      const blob = media.kind==="photo" && imageRef.current
        ? await exportPhotoReel(canvas,imageRef.current,length,style,controller.signal,setProgress)
        : await exportLocalReel(canvas, video, reelWindow(media.duration, start, length), style, controller.signal, setProgress);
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

  const title=["Contexto","Gancho","Vídeo ou foto","Legenda","Baixar"];
  const panel="rounded-lg border border-border-muted bg-white p-4 sm:p-5";
  return (
    <AppShell title="Estúdio de Reels" description="Crie conteúdos educativos para as redes sociais do seu escritório.">
      <Link href="/crm" className="text-sm font-semibold text-bordeaux underline">Voltar ao CRM</Link>
      {!authenticated ? <p className="mt-5 text-sm">Entre na sua conta para abrir o editor.</p> : <>
        {embeddedBrowser && <div className="mt-4 border border-border-muted bg-white p-3 text-sm">
          <p className="font-semibold text-bordeaux">Abra no Safari ou Chrome para baixar o vídeo.</p>
          <p>O navegador interno das redes sociais pode impedir o download.</p>
          <button type="button" className={`${secondary} mt-2`} onClick={async()=>{try{await navigator.clipboard.writeText(location.origin+location.pathname);setMessage("Link copiado.");}catch{setError("Copie o endereço da página manualmente.");}}}>Copiar link do editor</button>
        </div>}
        <nav aria-label="Etapas do estúdio" className="mt-5 flex flex-wrap gap-1 border-b border-border-muted pb-3">{title.map((label,index)=>
          <button className={`${secondary} aria-[current=step]:bg-bordeaux aria-[current=step]:text-white`} key={label} type="button" aria-current={step===index+1?"step":undefined} disabled={index+1>step||busy||previewing||aiBusy} onClick={()=>goTo(index+1)}>{index+1}. {label}</button>
        )}</nav>
        <div className="mt-5 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
          <div className="min-w-0 space-y-4">
            {step>=2 && <details className="rounded-md border border-border-muted bg-white px-4 py-3 text-sm">
              <summary className="cursor-pointer break-words font-semibold text-bordeaux">Contexto usado: {brief.topic.trim() || "Pauta manual"}</summary>
              <dl className="mt-3 space-y-2 break-words text-ink-charcoal">
                <div><dt className="font-semibold">Especialidade</dt><dd>{brief.niche}</dd></div>
                {brief.audience?.trim() && <div><dt className="font-semibold">Público</dt><dd>{brief.audience}</dd></div>}
                <div><dt className="font-semibold">Objetivo</dt><dd>{goals[brief.goal ?? "educate"]}</dd></div>
                {brief.context?.trim() && <div><dt className="font-semibold">Recorte da pauta</dt><dd className="whitespace-pre-wrap">{brief.context}</dd></div>}
              </dl>
              <button className={secondary+" mt-3"} type="button" disabled={busy||previewing||aiBusy} onClick={()=>goTo(1)}>Editar contexto</button>
            </details>}
            {step===1 && <section className={panel}>
              <h2 className="font-serif text-xl text-bordeaux">Contexto da publicação</h2>
              <p className="mt-2 text-sm">Conte o que você quer comunicar. A IA usa este mesmo briefing para criar os ganchos, a legenda e os tópicos na tela.</p>
              <label className="mt-3 grid gap-1 text-sm font-medium">Seu @ (opcional)<input className={fieldClass} maxLength={80} value={handle} onChange={e=>setHandle(e.target.value)} placeholder="@seuescritorio"/></label>
              <label className="mt-3 grid gap-1 text-sm font-medium">Especialidade ou nicho<input className={fieldClass} maxLength={120} value={brief.niche} onChange={e=>updateBrief({niche:e.target.value})} placeholder="Ex.: Direito previdenciário"/></label>
              <label className="mt-3 grid gap-1 text-sm font-medium">Tema da pauta<input className={fieldClass} maxLength={200} value={brief.topic} onChange={e=>updateBrief({topic:e.target.value})} placeholder="Ex.: Organização de documentos para aposentadoria"/></label>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-medium">Público-alvo (opcional)<input className={fieldClass} maxLength={120} value={brief.audience ?? ""} onChange={e=>updateBrief({audience:e.target.value})} placeholder="Ex.: trabalhadores próximos da aposentadoria"/></label>
                <label className="grid gap-1 text-sm font-medium">Objetivo<select className={fieldClass} value={brief.goal ?? "educate"} onChange={e=>updateBrief({goal:e.target.value as ReelGoal})}>{Object.entries(goals).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
              </div>
              <label className="mt-3 grid gap-1 text-sm font-medium">Contexto e pontos da pauta (opcional)<textarea className={fieldClass} rows={4} maxLength={700} value={brief.context ?? ""} onChange={e=>updateBrief({context:e.target.value})} placeholder="Ex.: explicar o que reunir antes da consulta, com foco no CNIS, carteira de trabalho e PPP. Evitar prometer benefícios."/><span className="text-xs font-normal text-ink-charcoal/75">Inclua o recorte, dúvidas ou fatos públicos que você quer abordar. Não insira nomes, dados pessoais, laudos ou processos de clientes. A IA não realiza pesquisa jurídica na internet.</span></label>
              <label className="mt-3 grid gap-1 text-sm font-medium">Idioma<select className={fieldClass} aria-label="Idioma" value={brief.language} onChange={e=>updateBrief({language:e.target.value as ReelBrief["language"]})}><option value="pt-BR">Português</option><option value="en">Inglês</option><option value="es">Espanhol</option></select></label>
              <fieldset className="mt-4"><legend className="text-sm font-semibold">Formato</legend><div className="mt-2 grid grid-cols-2 gap-2">
                {([["hook_caption","Gancho + legenda","Texto curto na tela, explicação na legenda."],["list","Lista na tela","Gancho e tópicos no vídeo."]] as const).map(([value,label,desc])=><button key={value} type="button" className={`${secondary} text-left aria-pressed:border-bordeaux aria-pressed:bg-surface-warm`} aria-pressed={brief.format===value} onClick={()=>updateBrief({format:value})}>{label}<span className="mt-1 block text-xs font-normal text-ink-charcoal/75">{desc}</span></button>)}
              </div></fieldset>
              <div className="mt-5 flex flex-wrap gap-2"><button type="button" className={primary} disabled={brief.niche.trim().length<2||brief.topic.trim().length<2||aiBusy} onClick={()=>void suggestHooks()}>Ver meus ganchos</button><button type="button" className={secondary} onClick={manualStart}>Escrever manualmente</button></div>
            </section>}
            {step===2 && <section className={panel}>
              <h2 className="font-serif text-xl text-bordeaux">Escolha o gancho</h2>
              <p className="mt-2 text-sm">Os ganchos seguem o contexto informado. Escolha o ângulo ou edite com suas próprias palavras.</p>
              {aiBusy ? <p role="status" className="mt-3 text-sm">Gerando ganchos…</p> : <div className="mt-3 grid gap-2">{hooks.map(hook=><button type="button" className={`${secondary} text-left [overflow-wrap:anywhere] aria-pressed:border-bordeaux aria-pressed:bg-surface-warm`} key={hook} aria-pressed={hook===chosenHook} onClick={()=>chooseHook(hook)}>{hook}</button>)}</div>}
              <label className="mt-3 grid gap-1 text-sm font-medium">Gancho escolhido<textarea className={fieldClass} maxLength={150} rows={3} value={chosenHook} disabled={aiBusy} onChange={e=>chooseHook(e.target.value)} placeholder="Digite ou selecione um gancho"/></label>
              <div className="mt-4 flex flex-wrap gap-2"><button className={primary} type="button" disabled={!chosenHook.trim()||aiBusy} onClick={()=>goTo(3)}>Continuar para vídeo ou foto</button><button type="button" className={secondary} disabled={aiBusy||brief.topic.trim().length<2} onClick={()=>void suggestHooks()}>Gerar novas opções</button></div>
            </section>}
            {step===3 && <section className={panel}>
              <h2 className="font-serif text-xl text-bordeaux">Envie seu vídeo ou foto</h2>
              <p className="mt-2 text-sm">Até 100 MB, com trecho de até 10 segundos. O arquivo fica no dispositivo.</p>
              <label className={`mt-4 inline-flex min-h-11 cursor-pointer items-center rounded-md border border-bordeaux px-3 text-sm font-semibold text-bordeaux focus-within:ring-2 focus-within:ring-bordeaux ${busy||previewing?"opacity-50":""}`}>Selecionar vídeo ou foto
                <input type="file" accept="video/*,image/jpeg,image/png,image/webp,.mov,.heic" className="sr-only" disabled={busy||previewing} onChange={e=>{choose(e.currentTarget.files?.[0]);e.currentTarget.value="";}}/>
              </label>
              {(media||reading)&&<div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm"><p className="min-w-0 break-all">{reading?"Abrindo arquivo…":media?.name}</p><button className={secondary} type="button" onClick={()=>clear("Arquivo removido.")}>Remover arquivo</button></div>}
              {media && <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {media.kind==="video" && <label className="grid gap-1 text-sm font-medium">Início do trecho (segundos)<input className={fieldClass} type="number" min="0" step="0.1" max={Math.max(0,media.duration-length)} value={Number(start.toFixed(2))} disabled={busy||previewing} onChange={e=>{invalidateOutput();setStart(reelWindow(media.duration,Number(e.target.value),length).start);}}/></label>}
                <label className="grid gap-1 text-sm font-medium">Duração (segundos)<input className={fieldClass} type="number" min={Math.min(1,media.duration)} max={Math.min(10,media.duration)} step="0.1" value={Number(length.toFixed(2))} disabled={busy||previewing} onChange={e=>{invalidateOutput();const next=reelWindow(media.duration,start,Number(e.target.value));setStart(next.start);setLength(next.duration);}}/></label>
              </div>}
              <div className="mt-4 flex flex-wrap gap-2"><button className={primary} type="button" disabled={!media||reading||previewing||aiBusy||brief.topic.trim().length<2} onClick={()=>void suggestCaption()}>Gerar minha legenda</button><button className={secondary} type="button" disabled={!media||reading||previewing} onClick={()=>goTo(4)}>Escrever legenda manualmente</button></div>
            </section>}
            {step===4 && <section className={panel}>
              <h2 className="font-serif text-xl text-bordeaux">Legenda da publicação</h2>
              <p className="mt-2 text-sm">A legenda desenvolve o gancho escolhido com o mesmo contexto. Revise fatos e informações antes de publicar.</p>
              {aiBusy && <p role="status" className="mt-2 text-sm">Escrevendo a legenda…</p>}
              <label className="mt-3 grid gap-1 text-sm font-medium">Legenda<textarea className={fieldClass} rows={7} maxLength={5000} value={caption} disabled={aiBusy} onChange={e=>setCaption(e.target.value)}/></label>
              <div className="mt-4 flex flex-wrap gap-2"><button type="button" className={secondary} disabled={aiBusy||!caption.trim()} onClick={()=>void copyCaption()}>Copiar legenda</button><button type="button" className={secondary} disabled={aiBusy||!chosenHook.trim()||brief.topic.trim().length<2} onClick={()=>void suggestCaption()}>Gerar novamente</button><button type="button" className={primary} disabled={aiBusy||!media} onClick={()=>goTo(5)}>Preparar vídeo</button></div>
            </section>}
            {step===5 && <section className={panel}><h2 className="font-serif text-xl text-bordeaux">Pronto para postar</h2><p className="mt-2 text-sm">Confira a prévia, gere o vídeo e baixe o arquivo. A publicação e a música ficam a seu critério na rede social.</p><button type="button" className={secondary+" mt-3"} disabled={!caption.trim()} onClick={()=>void copyCaption()}>Copiar legenda</button>{!media&&<button type="button" className={secondary+" mt-3 ml-2"} onClick={()=>goTo(3)}>Selecionar outro arquivo</button>}</section>}
            {step>=2 && <section className={panel}>
              <h2 className="font-serif text-xl text-bordeaux">Ajustes do texto</h2>
              <label className="mt-3 grid gap-1 text-sm font-medium">Texto na tela<textarea className={fieldClass} rows={4} maxLength={brief.format==="list"?500:150} value={text} disabled={busy||previewing||aiBusy} onChange={e=>{invalidateOutput();setText(e.target.value);if(brief.format==="hook_caption")setChosenHook(e.target.value.slice(0,150));}}/></label>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-medium">Fonte<select className={fieldClass} aria-label="Fonte" value={font} disabled={busy||previewing} onChange={e=>{invalidateOutput();setFont(e.target.value as ReelFont);}}><option value="classic">Clássica</option><option value="elegant">Elegante</option><option value="modern">Moderna</option><option value="strong">Forte</option></select></label>
                <label className="grid gap-1 text-sm font-medium">Estilo<select className={fieldClass} aria-label="Estilo" value={treatment} disabled={busy||previewing} onChange={e=>{invalidateOutput();setTreatment(e.target.value as "box"|"outline");}}><option value="box">Caixa</option><option value="outline">Contorno</option></select></label>
                {treatment==="box"&&<label className="grid gap-1 text-sm font-medium">Cor da caixa<input className="h-11 w-full" type="color" value={boxColor} disabled={busy||previewing} onChange={e=>{invalidateOutput();setBoxColor(e.target.value);}}/></label>}
                <label className="grid gap-1 text-sm font-medium">Tamanho do texto<input className="accent-bordeaux" type="range" min={32} max={62} step={2} value={size} disabled={busy||previewing} onChange={e=>{invalidateOutput();setSize(Number(e.target.value));}}/></label>
                <label className="grid gap-1 text-sm font-medium sm:col-span-2">Posição na tela ({vertical}%)<input className="accent-bordeaux" type="range" min={10} max={90} value={vertical} disabled={busy||previewing} onChange={e=>{invalidateOutput();setVertical(Number(e.target.value));}}/></label>
              </div>
            </section>}
            {error&&<p className="text-sm font-semibold text-bordeaux" role="alert">{error}</p>}
            {message&&<p className="text-sm font-semibold text-success-deep" role="status">{message}</p>}
          </div>
          <section className={panel}>
            <h2 className="font-serif text-xl text-bordeaux">Prévia 9:16</h2>
            <div className="relative mx-auto mt-3 w-full max-w-[280px] overflow-hidden rounded-lg bg-ink-charcoal">
              <canvas ref={canvasRef} width={REEL_WIDTH} height={REEL_HEIGHT} className="block h-auto w-full"/>
              {!media&&<p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white">Selecione um vídeo ou foto para conferir a prévia.</p>}
            </div>
            <video ref={videoRef} playsInline muted preload="metadata" aria-hidden="true" className="pointer-events-none fixed bottom-0 right-0 h-px w-px opacity-0"/>
            {media&&remaining>0&&<p className="mt-3 text-sm text-bordeaux">Sessão restante: <span className="tabular-nums">{Math.floor(remaining/60)}:{String(remaining%60).padStart(2,"0")}</span></p>}
            <div className="mt-4 grid gap-2">
              {media?.kind==="video"&&<button type="button" className={secondary} disabled={busy} onClick={()=>void playPreview()}>{previewing?"Pausar prévia":"Reproduzir prévia"}</button>}
              {step===5&&<><button type="button" className={primary} disabled={!media||busy||previewing} onClick={()=>void generate()}>{busy?`Gerando vídeo… ${progress}%`:output?"Gerar novamente":"Gerar meu vídeo"}</button>
                {output&&<><button type="button" className={primary} onClick={download}>Baixar {output.mp4?"MP4":"WebM"}</button>{!output.mp4&&<p className="text-xs">Este navegador exportou WebM. Para MP4, tente outro navegador compatível.</p>}</>}</>}
            </div>
            <p className="mt-3 text-xs text-ink-charcoal/75">Arquivos locais, removidos ao baixar, sair ou expirar em 15 minutos.</p>
          </section>
        </div>
      </>}
    </AppShell>
  );
}
