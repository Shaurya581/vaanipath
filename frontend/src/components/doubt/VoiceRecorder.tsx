import {Mic,Square} from 'lucide-react';
import {useEffect,useRef,useState} from 'react';
import {useLanguage} from '../../context/LanguageContext';
import {useAuth} from '../../context/AuthContext';
import {apiClient,ApiError} from '../../services/apiClient';
import {failureKey} from '../../services/useHistory';
import type {LanguageCode} from '../../types';
import {MicrophoneInput,monitorInput} from './MicrophoneInput';

type Clip={audio:Blob;language:LanguageCode;durationMs:number;chunks:number};
const diagnostic='[VaaniPath mic]';
function inputError(error:unknown){
 switch((error as {name?:string})?.name){
  case 'NotAllowedError':case 'SecurityError':return 'mic.denied';
  case 'NotFoundError':case 'OverconstrainedError':return 'mic.missing';
  case 'NotReadableError':case 'AbortError':return 'mic.busy';
  case 'NotSupportedError':return 'mic.unsupported';
  default:return 'doubtSolver.micError';
 }
}

export function VoiceRecorder({onText,onBusy}:{onText:(s:string)=>void;onBusy:(b:boolean)=>void}){
 const {t,language}=useLanguage();
 const {token,sampleAnswers}=useAuth();
 const [phase,setPhase]=useState<'idle'|'asking'|'recording'|'stopping'|'sending'>('idle');
 const [device,setDevice]=useState('');
 const [actual,setActual]=useState('');
 const [level,setLevel]=useState<number>();
 const [elapsed,setElapsed]=useState(0);
 const [muted,setMuted]=useState(false);
 const [error,setError]=useState('');
 const [clip,setClip]=useState<Clip>();
 const [url,setUrl]=useState('');
 const preview=useRef<HTMLAudioElement>(null);
 const recorder=useRef<MediaRecorder|null>(null);
 const cleanup=useRef<()=>void>(()=>{});
 const generation=useRef(0);
 const recording=phase==='recording';
 const busy=phase!=='idle';

 useEffect(()=>()=>{generation.current++;cleanup.current()},[]);
 useEffect(()=>{
  if(!clip){setUrl('');return}
  const src=URL.createObjectURL(clip.audio);
  setUrl(src);
  return ()=>URL.revokeObjectURL(src);
 },[clip]);

 function finish(id:number,key=''){
  if(id!==generation.current)return;
  generation.current++;
  cleanup.current();
  cleanup.current=()=>{};
  recorder.current=null;
  if(key)console.debug(diagnostic,'failure',{code:key});
  setError(key);setPhase('idle');onBusy(false);
 }

 async function send(){
  if(!token||!clip||busy)return;
  if(preview.current&&!preview.current.paused)preview.current.pause();
  const id=++generation.current;
  setPhase('sending');onBusy(true);setError('');
  console.debug(diagnostic,'upload',{bytes:clip.audio.size,language:clip.language});
  try{
   const {transcript}=await apiClient.transcribeAudio(token,clip.audio,clip.language);
   if(id!==generation.current)return;
   console.debug(diagnostic,'transcribed',{language:clip.language});
   setClip(undefined);
   onText(transcript);
   finish(id);
  }catch(err){
   if(id!==generation.current)return;
   if(err instanceof ApiError)console.debug(diagnostic,'response',{status:err.status});
   finish(id,failureKey(err));
  }
 }

 async function start(){
  if(!token||busy||clip)return;
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){
    setError('mic.unsupported');return;
  }
  const id=++generation.current;
  setError('');setLevel(undefined);setElapsed(0);setMuted(false);setActual('');
  onBusy(true);setPhase('asking');
  console.debug(diagnostic,'request',{selected:!!device,secure:window.isSecureContext});
  const timer=window.setTimeout(()=>finish(id,'mic.timeout'),20000);
  cleanup.current=()=>window.clearTimeout(timer);
  try{
   const source=await navigator.mediaDevices.getUserMedia({audio:device?{deviceId:{exact:device}}:true});
   window.clearTimeout(timer);
   const release=()=>source.getTracks().forEach(track=>track.stop());
   if(id!==generation.current){release();return}
   cleanup.current=release;
   const track=source.getAudioTracks?.()[0]??source.getTracks()[0];
   if(!track||track.readyState==='ended')return finish(id,'mic.missing');
   const settings=track.getSettings?.();
   setActual(track.label||t('mic.default'));
   setMuted(!!track.muted);
   console.debug(diagnostic,'input',{state:track.readyState,muted:track.muted,enabled:track.enabled,sampleRate:settings?.sampleRate,channels:settings?.channelCount});
   const mimeType=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(type=>MediaRecorder.isTypeSupported?.(type));
   const media=new MediaRecorder(source,mimeType?{mimeType}:undefined);
   recorder.current=media;
   const chunks:Blob[]=[];
   let bytes=0;
   let interrupted=false;
   const startTime=performance.now();
   const duration=()=>Math.round(performance.now()-startTime);
   track.onmute=()=>setMuted(true);
   track.onunmute=()=>setMuted(false);
   track.onended=()=>{interrupted=true;if(media.state==='recording')media.stop()};
   const stopMeter=monitorInput(source,setLevel);
   const clock=window.setInterval(()=>setElapsed(Math.floor(duration()/1000)),500);
   cleanup.current=()=>{
    window.clearInterval(clock);stopMeter?.();
    track.onended=track.onmute=track.onunmute=null;
    release();
   };
   media.ondataavailable=e=>{
    if(id!==generation.current||!e.data.size)return;
    bytes+=e.data.size;
    if(bytes>10*1024*1024)return finish(id,'errors.PAYLOAD_TOO_LARGE');
    chunks.push(e.data);
   };
   media.onerror=()=>finish(id,'mic.failed');
   media.onstop=()=>{
    if(id!==generation.current)return;
    if(!bytes)return finish(id,'errors.NO_AUDIO');
    const audio=new Blob(chunks,{type:chunks[0].type||media.mimeType||mimeType});
    const stats={durationMs:duration(),chunks:chunks.length};
    console.debug(diagnostic,'stopped',{...stats,bytes:audio.size,mime:audio.type});
    setClip({audio,language,...stats});
    finish(id,interrupted?'mic.interrupted':'');
   };
   media.start(1000);
   console.debug(diagnostic,'started',{state:media.state,mime:media.mimeType});
   setPhase('recording');
  }catch(err){finish(id,inputError(err))}
 }

 function stop(){
  const media=recorder.current;
  if(!media||media.state==='inactive')return;
  setPhase('stopping');
  try{media.stop()}catch{finish(generation.current,'mic.failed')}
 }

 // Demo mode has no speech recognition, so do not let a student record something that cannot be used.
 if(sampleAnswers)return <div className="space-y-2 min-w-0">
  <button type="button" disabled className="study-action bg-soft-yellow text-navy"><Mic/>{t('doubtSolver.micStart')}</button>
  <p className="text-sm text-muted">{t('doubtSolver.voiceDemoOff')}</p>
 </div>;

 return <div className="space-y-3 min-w-0">
  <MicrophoneInput selected={device} disabled={busy||!!clip} onSelect={setDevice}/>
  {(recording||clip)&&actual&&<p className="text-sm text-muted">{t('mic.active')} · {actual}</p>}
  {recording&&<div>
    <div className="flex gap-3 items-center">
     <span className="tabular-nums shrink-0">{Math.floor(elapsed/60)}:{String(elapsed%60).padStart(2,'0')}</span>
     {level!==undefined&&<meter className="w-full" min={0} max={100} value={level} aria-label={t('mic.level')}/>}
    </div>
    {(muted||(elapsed>=2&&level===0))&&<p role="status" className="text-sm text-red-800">{t('mic.quiet')}</p>}
  </div>}
  {!clip?<button type="button" disabled={busy&&!recording} onClick={()=>recording?stop():void start()} className={recording?'study-action bg-red-700 hover:bg-red-800':'study-action bg-soft-yellow hover:bg-soft-yellow-dark text-navy'}>
   {recording?<Square fill="currentColor" size={16}/>:<Mic/>}
   <span aria-live="polite">{t(recording?'doubtSolver.micStop':busy?'common.loading':'doubtSolver.micStart')}</span>
  </button>:<>
   <p className="text-sm" role="status">{t('mic.preview')} · {(clip.durationMs/1000).toFixed(1)} s · {Math.ceil(clip.audio.size/1024)} KB · {clip.audio.type.split(';')[0]}</p>
   {url&&<audio ref={preview} controls className="block w-full min-w-0" src={url} aria-label={t('mic.preview')} onEnded={()=>console.debug(diagnostic,'preview ended')} onError={()=>setError('mic.playback')}/>}
   <div className="flex flex-wrap gap-2">
    <button className="study-action" type="button" disabled={busy} onClick={()=>void send()}>
     {t(busy?'doubtSolver.transcribing':error&&error!=='mic.interrupted'&&error!=='mic.playback'?'common.retry':'mic.send')}
    </button>
    <button className="study-outline" type="button" disabled={busy} onClick={()=>{setClip(undefined);setError('')}}>{t('mic.discard')}</button>
   </div>
  </>}
  {error&&<p role="alert" className="text-red-700">{t(error)}</p>}
 </div>
}
