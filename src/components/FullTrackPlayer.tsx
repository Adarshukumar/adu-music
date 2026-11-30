import {forwardRef,useEffect,useRef,useState} from 'react';
import gsap from 'gsap';
import YouTubeVideo from './YouTubeVideo';
import NativeMedia from './NativeMedia';
import type {VideoHandle} from './YouTubeVideo';
import type {Track,FullVideo,PlaybackStatus} from '../lib/media';
import {upgradeArtworkUrl} from '../lib/artwork';
type Props={track:Track|null;source:FullVideo|null;presentation:'mini'|'lyrics'|'video';videoFit?:'fill'|'fit';status:PlaybackStatus;error:string;onReady:()=>void;onTime:(time:number)=>void;onDuration:(duration:number)=>void;onPlay:()=>void;onPause:()=>void;onEnded:()=>void;onError:(code:number)=>void;onBuffering:()=>void;onBlocked:()=>void;onRetry:()=>void;onOpen:()=>void;onBeforeFallback:()=>void};
export default forwardRef<VideoHandle,Props>(function FullTrackPlayer({track,source,presentation,videoFit='fill',status,onReady,onTime,onDuration,onPlay,onPause,onEnded,onError,onBuffering,onBlocked,onBeforeFallback},ref){
 const [nativeFailed,setNativeFailed]=useState(false);
 const stageRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{setNativeFailed(false);},[source?.video_id,source?.stream_url,presentation]);
 useEffect(()=>{
  if(presentation!=='video'||!stageRef.current)return;
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const ctx=gsap.context(()=>{
   gsap.fromTo(stageRef.current,{opacity:0,scale:1.04},{opacity:1,scale:1,duration:0.55,ease:'power3.out',clearProps:'transform,opacity'});
  },stageRef);
  return()=>ctx.revert();
 },[presentation,source?.video_id]);
 if(!track||status==='error'||status==='blocked')return null;
 const isAudioOnlyStream=!!source?.stream_type?.startsWith('audio/');
 const nativeSrc=source?.stream_url?.startsWith('/api/stream?')&&source.extraction?.status==='verified'&&!nativeFailed&&!(presentation==='video'&&isAudioOnlyStream)?source.stream_url:'';
 const isVideo=presentation==='video';
 const fitClass=isVideo&&videoFit==='fit'?' s-video-fit':'';
 const modeClass=isVideo?'s-full-player-video':'s-full-player-audio-hidden';
 return <div ref={stageRef} className={`s-full-player ${modeClass}${fitClass}`} role="region" aria-label={isVideo?'Music video player':'Audio playback engine'} aria-hidden={!isVideo}>
  <div className="s-full-player-picture">{nativeSrc?<NativeMedia ref={ref} src={nativeSrc} poster={upgradeArtworkUrl(track.image)} title={track.artist+' — '+track.title} onReady={onReady} onTime={onTime} onDuration={onDuration} onPlay={onPlay} onPause={onPause} onEnded={onEnded} onBuffering={onBuffering} onBlocked={onBlocked} onError={()=>{onBeforeFallback();setNativeFailed(true);}}/>:source?.video_id&&<YouTubeVideo ref={ref} id={source.video_id} title={track.artist+' — '+track.title} onReady={onReady} onTime={onTime} onDuration={onDuration} onPlay={onPlay} onPause={onPause} onEnded={onEnded} onError={onError} onBuffering={onBuffering} onBlocked={onBlocked}/>}</div>
  {isVideo&&status==='resolving'&&<div className="s-full-player-message"><span className="s-spinner"/><span>Finding the official music video…</span></div>}
 </div>;
});
