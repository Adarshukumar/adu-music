/* eslint-disable react-hooks/set-state-in-effect -- these components intentionally sync props, storage,
   or fetched data into local UI state inside effects; the React Compiler heuristic rule is too strict here. */
import {useState,useEffect,useLayoutEffect,useMemo,useRef} from 'react';
import {motion} from 'framer-motion';
import gsap from 'gsap';
import {Music2,ArrowUpRight,RefreshCw,AudioLines,SlidersHorizontal,Heart,Check,ChevronDown,MonitorPlay,Maximize2,Minimize2,Eye,EyeOff,Film} from 'lucide-react';
import type {Track,LyricLine,FullVideo,PlaybackStatus} from '../lib/media';
import {parseLrc,clock} from '../lib/media';
import {upgradeArtworkUrl} from '../lib/artwork';
import CleanThumb from './CleanThumb';
type Lyrics={status:string;synced:string;plain:string;instrumental:boolean;source:string;source_url:string};
type Props={track:Track;initialTab:'lyrics'|'video';progress:number;duration:number;playing:boolean;liked:boolean;ambient:boolean;source:FullVideo|null;playbackStatus:PlaybackStatus;videoFit:'fill'|'fit';onToggleVideoFit:()=>void;onSelectSource:(choice:FullVideo)=>void;onLike:()=>void;onClose:()=>void;onSeek:(time:number)=>void;onModeChange:(tab:'lyrics'|'video')=>void};
export default function TrackExperience({track,initialTab:tab,progress,duration,playing,liked,ambient,source,videoFit,onToggleVideoFit,onSelectSource,onLike,onClose,onSeek,onModeChange}:Props){
 const [lyrics,setLyrics]=useState<Lyrics|null>(null),[lyricsBusy,setLyricsBusy]=useState(true),[lyricsError,setLyricsError]=useState(''),[retry,setRetry]=useState(0),[timing,setTiming]=useState(false),[follow,setFollow]=useState(true),[offset,setOffset]=useState(0);
 const [showCinemaLyrics,setShowCinemaLyrics]=useState(true),[pickerOpen,setPickerOpen]=useState(false);
 const rootRef=useRef<HTMLElement>(null),artRef=useRef<HTMLDivElement>(null),lyricsPaneRef=useRef<HTMLDivElement>(null);
 const lyricScroll=useRef<HTMLDivElement>(null),lastLine=useRef(-1),resumeFollow=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),closeRef=useRef(onClose);
 useEffect(()=>{closeRef.current=onClose;},[onClose]);
 const lines=useMemo(()=>parseLrc(lyrics?.synced||''),[lyrics]);
 const offsetKey=`lf-lyric-timing:${track.id}:${source?.video_id||'pending'}`;
 const updateTiming=(value:number)=>{if(!Number.isFinite(value))return;const next=Math.max(-track.duration,Math.min(track.duration,value));setOffset(next);lastLine.current=-1;setFollow(true);try{localStorage.setItem(offsetKey,JSON.stringify({offset:next}));}catch{/* storage unavailable */}};
 useEffect(()=>{try{const saved=JSON.parse(localStorage.getItem(offsetKey)||'null');setOffset(Number.isFinite(saved?.offset)?saved.offset:0);}catch{setOffset(0);}lastLine.current=-1;setFollow(true);},[offsetKey]);
 useEffect(()=>{setPickerOpen(false);},[track.id,tab]);
 const position=progress+offset;
 const activeIndex=lines.reduce((last,line,index)=>line.time<=position?index:last,-1);
 useEffect(()=>{
  let active=true;setLyricsBusy(true);setLyricsError('');setLyrics(null);
  fetch('/api/lyrics?id='+track.id).then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error);if(active)setLyrics(data);}).catch(error=>{if(active)setLyricsError(error.message);}).finally(()=>{if(active)setLyricsBusy(false);});
  return()=>{active=false;};
 },[track.id,retry]);
 useEffect(()=>{
  if(!follow||activeIndex<0||activeIndex===lastLine.current)return;
  const parent=lyricScroll.current,line=parent?.querySelector<HTMLElement>(`[data-line="${activeIndex}"]`);if(!parent||!line)return;
  lastLine.current=activeIndex;parent.scrollTo({top:Math.max(0,line.offsetTop-parent.clientHeight*.38),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 },[activeIndex,follow,tab]);
 useLayoutEffect(()=>{
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const ctx=gsap.context(()=>{
   if(tab==='lyrics'&&artRef.current){
    gsap.fromTo(artRef.current,{y:24,scale:0.93,opacity:0},{y:0,scale:1,opacity:1,duration:0.55,ease:'power3.out',clearProps:'transform,opacity'});
    gsap.fromTo('.s-big-track, .s-source-note',{y:16,opacity:0},{y:0,opacity:1,duration:0.48,stagger:0.06,delay:0.06,ease:'power3.out',clearProps:'transform,opacity'});
   }
   if(lyricsPaneRef.current){
    gsap.fromTo(lyricsPaneRef.current,{x:tab==='video'?32:0,y:tab==='video'?0:20,opacity:0},{x:0,y:0,opacity:1,duration:0.5,ease:'power3.out',clearProps:'transform,opacity'});
   }
  },rootRef);
  return()=>ctx.revert();
 },[track.id,tab,showCinemaLyrics]);
 useEffect(()=>{
  if(!artRef.current||tab!=='lyrics')return;
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  gsap.to(artRef.current,{scale:playing?1.02:0.97,duration:0.65,ease:'power3.out'});
 },[playing,tab]);
 useEffect(()=>{const key=(event:KeyboardEvent)=>{if(event.key==='Escape')closeRef.current();};document.addEventListener('keydown',key);const previous=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.removeEventListener('keydown',key);document.body.style.overflow=previous;if(resumeFollow.current)clearTimeout(resumeFollow.current);};},[]);
 const manuallyScroll=()=>{setFollow(false);if(resumeFollow.current)clearTimeout(resumeFollow.current);resumeFollow.current=setTimeout(()=>{lastLine.current=-1;setFollow(true);},4500);};
 const clickLine=(line:LyricLine)=>{onSeek(Math.max(0,line.time-offset));lastLine.current=-1;setFollow(true);};
 const watchUrl=source?.watch_url||'https://www.youtube.com/results?search_query='+encodeURIComponent(track.artist+' '+track.title+' official');
 const videoChoices=useMemo(()=>{
  if(!source)return [];
  const all=[source,...(source.alternatives||[])];
  return [...new Map(all.map(v=>[v.video_id,v])).values()];
 },[source]);
 const artSrc=upgradeArtworkUrl(track.image);
 return <motion.section ref={rootRef} className={'s-experience '+(ambient?'has-ambient ':'')+(tab==='video'?'s-cinema':'')+(tab==='video'&&!showCinemaLyrics?' s-cinema-clean':'')} role="dialog" aria-modal="true" aria-labelledby="experience-title" aria-owns="listenfree-main-controller" initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} exit={{opacity:0,y:12}} transition={{duration:.35,ease:[.2,0,0,1]}}>
  {ambient&&tab!=='video'&&<div className="s-experience-ambient" style={{backgroundImage:`url("${artSrc}")`}}/>}
  <header className="s-experience-header">
   <button className="s-icon s-close-experience" onClick={onClose} aria-label="Close now playing"><ChevronDown size={25}/></button>
   <div className="s-segmented">
    <button className={tab==='lyrics'?'selected':''} onClick={()=>onModeChange('lyrics')}><AudioLines size={15}/> Lyrics</button>
    <button className={tab==='video'?'selected':''} onClick={()=>onModeChange('video')}><MonitorPlay size={15}/> Music video</button>
   </div>
   <div className="s-exp-right-actions">
    {tab==='video'&&<>
     <button className="s-icon" onClick={onToggleVideoFit} aria-label={videoFit==='fill'?'Show full frame':'Zoom to fill'} title={videoFit==='fill'?'Fit whole video':'Fill screen (crop bars)'}>{videoFit==='fill'?<Minimize2 size={18}/>:<Maximize2 size={18}/>}</button>
     <button className={'s-icon '+(showCinemaLyrics?'is-on':'')} onClick={()=>setShowCinemaLyrics(v=>!v)} aria-label={showCinemaLyrics?'Hide lyrics overlay':'Show lyrics overlay'} title={showCinemaLyrics?'Hide lyrics':'Show lyrics'}>{showCinemaLyrics?<Eye size={18}/>:<EyeOff size={18}/>}</button>
     {videoChoices.length>1&&<button className={'s-icon '+(pickerOpen?'is-on':'')} onClick={()=>setPickerOpen(v=>!v)} aria-label="Switch video version" title="Wrong video? Pick another"><Film size={18}/></button>}
    </>}
    <button className={'s-icon '+(liked?'s-liked':'')} onClick={onLike} aria-label="Like this song"><Heart size={21} fill={liked?'currentColor':'none'}/></button>
   </div>
  </header>
  {tab==='video'&&pickerOpen&&videoChoices.length>1&&<div className="s-video-picker" role="region" aria-label="Choose music video">
   <div className="s-video-picker-head"><span>CHOOSE VIDEO VERSION</span><button onClick={()=>setPickerOpen(false)}>Done</button></div>
   <div className="s-video-picker-list">{videoChoices.map(choice=><button key={choice.video_id} className={choice.video_id===source?.video_id?'is-current':''} onClick={()=>{onSelectSource(choice);setPickerOpen(false);}}>
    <img src={choice.thumbnail} alt=""/>
    <span><strong>{choice.title}</strong><small>{choice.artist}{choice.video_duration?` · ${clock(choice.video_duration)}`:''}</small></span>
    {choice.video_id===source?.video_id&&<Check size={15}/>}
   </button>)}</div>
  </div>}
  <div className="s-experience-grid">
   {tab==='lyrics'&&<div className="s-experience-media">
    <div ref={artRef} className={'s-big-art s-cover-art-clean'+(playing?' is-playing':'')}><CleanThumb src={track.image} alt={`${track.title} artwork`} loading="eager"/></div>
    <div className="s-big-track"><div><span className="s-overline">NOW PLAYING · FULL ARTIST RELEASE</span><h1 id="experience-title">{track.title}</h1><p>{track.artist}</p></div><span className={'s-lyrics-live '+(playing?'is-playing':'')}><i/>{clock(progress)} / {clock(duration||track.duration)}</span></div>
    <div className="s-source-note"><AudioLines size={13}/><span>One song. One clock. Use the main music controller below.</span><a className="s-watch-source" href={watchUrl} target="_blank" rel="noreferrer">YouTube <ArrowUpRight size={13}/></a></div>
   </div>}
   {(tab==='lyrics'||showCinemaLyrics)&&<div ref={lyricsPaneRef} className="s-lyrics-pane"><div className="s-lyrics-top"><div><span className="s-overline">EVERY WORD. A LITTLE CLOSER.</span><h2>Know it by heart.</h2></div><button className={'s-icon '+(timing?'is-on':'')} onClick={()=>setTiming(!timing)} aria-label="Adjust lyric timing"><SlidersHorizontal size={19}/></button></div>
   {timing&&<div className="s-timing"><div><span>Lyrics timing</span><button onClick={()=>updateTiming(0)}>Reset</button></div><label>Song time offset <input type="number" step=".5" min={-track.duration} max={track.duration} value={Math.round(offset*10)/10} onChange={event=>updateTiming(Number(event.target.value))}/><span>sec</span></label><p>Lyrics follow the main player automatically. If the artist video has a spoken intro or a different edit, adjust the offset here. Positive values move lyrics forward. This setting is remembered for both modes.</p></div>}
   {!lyricsBusy&&!lyricsError&&lines.length>0&&<div className="s-timing-note"><AudioLines size={13}/><span>{activeIndex<0?'Listening for the first lyric…':'Live timing from the main music player.'}{offset!==0?` · ${offset>0?'+':''}${Math.round(offset*10)/10}s`:''}</span></div>}
   <div className="s-lyrics-scroll" ref={lyricScroll} onWheel={manuallyScroll} onTouchMove={manuallyScroll}>
    {lyricsBusy?<div className="s-lyric-loading"><span className="s-spinner"/><p>Finding the words…</p><div/><div/><div/><div/></div>:lyricsError?<div className="s-media-message"><Music2 size={34}/><h3>The words can wait.</h3><p>{lyricsError}</p><button className="s-pill" onClick={()=>setRetry(n=>n+1)}><RefreshCw size={14}/> Try again</button></div>:lyrics?.instrumental?<div className="s-media-message"><AudioLines size={40}/><h3>Let the music speak.</h3><p>This is an instrumental track.</p></div>:lyrics?.status!=='found'?<div className="s-media-message"><Music2 size={40}/><h3>No lyrics, just the feeling.</h3><p>We couldn’t find a reliable match for this song. Try another track.</p></div>:lines.length?lines.map((line,index)=><button key={index} data-line={index} aria-current={index===activeIndex?'true':undefined} className={'s-lyric-line '+(index===activeIndex?'is-active':index<activeIndex?'is-past':'is-upcoming')} onClick={()=>clickLine(line)} title={'Jump to '+clock(line.time)}>{line.text}</button>):<div className="s-plain-lyrics"><p className="s-timing-note">Timed lyrics aren’t available for this version. Here are the words to read along.</p>{lyrics.plain.split('\n').map((line,index)=><p key={index}>{line||'\u00a0'}</p>)}</div>}
   </div><div className="s-lyrics-bottom"><a href={lyrics?.source_url||'https://lrclib.net'} target="_blank" rel="noreferrer">LYRICS VIA {lyrics?.source||'LRCLIB'} <ArrowUpRight size={11}/></a>{lines.length>0&&<button className={follow?'following':''} onClick={()=>{lastLine.current=-1;setFollow(true);}}>{follow?<Check size={12}/>:<AudioLines size={12}/>} {follow?'Following the music':'Follow along'}</button>}</div>
  </div>}
  </div>
 </motion.section>;
}
