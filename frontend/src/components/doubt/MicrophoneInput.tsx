import {useEffect,useState} from 'react';
import {useLanguage} from '../../context/LanguageContext';

export function MicrophoneInput({selected,disabled,onSelect}:{selected:string;disabled:boolean;onSelect:(id:string)=>void}){
 const {t}=useLanguage();
 const [devices,setDevices]=useState<MediaDeviceInfo[]>([]);
 useEffect(()=>{
  const api=navigator.mediaDevices;
  if(!api?.enumerateDevices)return;
  let active=true;
  async function refresh(){
   try{
    const inputs=(await api.enumerateDevices()).filter(d=>d.kind==='audioinput'&&d.deviceId&&d.deviceId!=='default');
    if(active)setDevices(inputs);
   }catch{
    // Device enumeration is optional. Keep the default microphone usable.
   }
  }
  void refresh();
  api.addEventListener?.('devicechange',refresh);
  return ()=>{active=false;api.removeEventListener?.('devicechange',refresh)};
 },[disabled]);
 return <label className="block text-sm font-semibold">
  {t('mic.input')}
  <select className="mt-1 w-full min-h-11 rounded-xl border border-slate-400 bg-white px-3" value={selected}
   disabled={disabled} onChange={e=>onSelect(e.target.value)}>
   <option value="">{t('mic.default')}</option>
   {selected&&!devices.some(d=>d.deviceId===selected)&&<option disabled value={selected}>{t('mic.missing')}</option>}
   {devices.map((device,i)=><option key={device.deviceId} value={device.deviceId}>{device.label||t('mic.input')+' '+(i+1)}</option>)}
  </select>
 </label>
}

// Analyse only the live stream. Never connect it to the speakers.
export function monitorInput(stream:MediaStream,update:(level:number)=>void){
 if(!window.AudioContext)return;
 let ctx:AudioContext|undefined;
 try{
  ctx=new AudioContext();
  const analyser=ctx.createAnalyser();
  analyser.fftSize=2048;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const samples=new Float32Array(analyser.fftSize);
  void ctx.resume().catch(()=>{});
  const timer=window.setInterval(()=>{
   if(ctx?.state!=='running')return;
   analyser.getFloatTimeDomainData(samples);
   let sum=0;
   for(const sample of samples)sum+=sample*sample;
   const rms=Math.sqrt(sum/samples.length);
   update(Math.max(0,Math.min(100,Math.round(100+20*Math.log10(rms)/0.7))));
  },120);
  return ()=>{window.clearInterval(timer);void ctx?.close().catch(()=>{})};
 }catch{
  void ctx?.close().catch(()=>{});
  console.debug('[VaaniPath mic] meter unavailable');
 }
}
