/* eslint-disable react-hooks/set-state-in-effect -- these components intentionally sync props, storage,
   or fetched data into local UI state inside effects; the React Compiler heuristic rule is too strict here. */
import {useEffect,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {Check,ImagePlus,Loader2,Plus,Sparkles} from 'lucide-react';
import {COVER_STYLES,renderGeneratedCover,trimThumbnailBars} from '../lib/artwork';
import type {CoverStyle} from '../lib/artwork';

type Props={
 mode:'create'|'edit';
 initialName?:string;
 initialDescription?:string;
 initialImage?:string;
 busy?:boolean;
 onSubmit:(payload:{name:string;description:string;image:string})=>Promise<void>;
};

export default function PlaylistCoverModal({mode,initialName='',initialDescription='',initialImage='',busy=false,onSubmit}:Props){
 const [name,setName]=useState(initialName);
 const [description,setDescription]=useState(initialDescription);
 const [coverMode,setCoverMode]=useState<'existing'|'preset'|'upload'>(initialImage?'existing':'preset');
 const [preset,setPreset]=useState<CoverStyle>(COVER_STYLES[0]);
 const [rawFile,setRawFile]=useState<File|null>(null);
 const [autoTrim,setAutoTrim]=useState(true);
 const [uploadPreview,setUploadPreview]=useState('');
 const [trimmedBars,setTrimmedBars]=useState(false);
 const [processing,setProcessing]=useState(false);
 const [localError,setLocalError]=useState('');
 const [presetPreview,setPresetPreview]=useState('');
 const fileInput=useRef<HTMLInputElement>(null);

 useEffect(()=>{
  setPresetPreview(renderGeneratedCover(preset,name));
 },[preset,name]);

 useEffect(()=>{
  if(!rawFile)return;
  let active=true;
  setProcessing(true);setLocalError('');
  trimThumbnailBars(rawFile,{autoTrim,size:512}).then(result=>{
   if(!active)return;
   setUploadPreview(result.dataUrl);
   setTrimmedBars(result.trimmed);
  }).catch(err=>{
   if(active)setLocalError((err as Error).message||'Could not process image.');
  }).finally(()=>{
   if(active)setProcessing(false);
  });
  return()=>{active=false;};
 },[rawFile,autoTrim]);

 const activeCover=coverMode==='upload'?uploadPreview:coverMode==='existing'?initialImage:presetPreview;

 const handleFile=(file?:File)=>{
  if(!file)return;
  if(!file.type.startsWith('image/')){setLocalError('Please choose an image file (JPG, PNG, WebP).');return;}
  setRawFile(file);
  setCoverMode('upload');
 };

 const submit=async(event:FormEvent)=>{
  event.preventDefault();
  if(!name.trim()||busy||processing)return;
  await onSubmit({
   name:name.trim(),
   description:description.trim()||'Your music. Your way.',
   image:activeCover||renderGeneratedCover(preset,name),
  });
 };

 return <>
  <span className="s-overline">{mode==='create'?'A SOUNDTRACK THAT’S ALL YOURS':'MAKE IT FEEL EVEN MORE LIKE YOU'}</span>
  <h2 id="dialog-title">{mode==='create'?'Keep a feeling.':'Customize playlist.'}</h2>
  <form className="s-playlist-studio" onSubmit={submit}>
   <div className="s-cover-studio">
    <div className="s-cover-studio-preview">
     {activeCover?<img src={activeCover} alt="Playlist cover preview"/>:<div className="s-cover-studio-empty"/>}
     {processing&&<div className="s-cover-studio-busy"><Loader2 size={18} className="s-spin"/></div>}
     {coverMode==='upload'&&trimmedBars&&autoTrim&&!processing&&<span className="s-trim-badge"><Sparkles size={11}/> Black bars removed</span>}
    </div>
    <div className="s-cover-studio-controls">
     <div className="s-cover-presets" role="group" aria-label="Cover styles">
      {COVER_STYLES.map(style=><button type="button" key={style.id} title={style.label} className={'s-cover-dot '+(coverMode==='preset'&&preset.id===style.id?'is-active':'')} style={{background:`linear-gradient(135deg,${style.bg[0]},${style.accent})`}} onClick={()=>{setPreset(style);setCoverMode('preset');}}/>)}
      <button type="button" className={'s-cover-upload-btn '+(coverMode==='upload'?'is-active':'')} onClick={()=>fileInput.current?.click()}>
       <ImagePlus size={14}/><span>{rawFile?'Change photo':'Upload cover'}</span>
      </button>
      <input ref={fileInput} type="file" accept="image/*" hidden onChange={e=>handleFile(e.target.files?.[0])}/>
     </div>
     {coverMode==='upload'&&<label className="s-trim-toggle">
      <input type="checkbox" checked={autoTrim} onChange={e=>setAutoTrim(e.target.checked)}/>
      <span>Auto-remove black bars & side borders</span>
     </label>}
     <p className="s-cover-hint">Pick a Mochy-style gradient cover or upload your own photo — black letterbox spots are trimmed automatically.</p>
    </div>
   </div>
   <label>Playlist name<input required autoFocus maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="Give your mood a name"/></label>
   <label>Description<input maxLength={240} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Late-night drives, slow mornings, whatever it feels like…"/></label>
   {localError&&<p className="s-form-error" role="alert">{localError}</p>}
   <button className="s-pill" type="submit" disabled={busy||processing||!name.trim()}>
    {busy?<Loader2 size={15} className="s-spin"/>:mode==='create'?<Plus size={15}/>:<Check size={15}/>}
    {mode==='create'?'Create playlist':'Save changes'}
   </button>
  </form>
 </>;
}
