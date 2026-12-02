import {useState,useEffect,useRef,useCallback} from 'react';
import Studio from './components/Studio';
import FullTrackPlayer from './components/FullTrackPlayer';
import type {VideoHandle} from './components/YouTubeVideo';
import type {Track,Playlist,Listener,Modal,FullVideo,PlaybackStatus} from './lib/media';
import {upgradeArtworkUrl} from './lib/artwork';
import './studio.css';
import './player.css';
import './layout-refresh.css';

/* Data-loading effects below intentionally mirror network responses into state; the React Compiler
   set-state-in-effect rule is too strict for these fetch-on-mount/language-change flows. */
/* eslint-disable react-hooks/set-state-in-effect -- async fetch effects intentionally set state after data loads */
const visitor=localStorage.getItem('lf-visitor')||crypto.randomUUID();
localStorage.setItem('lf-visitor',visitor);

export default function App(){
 const [allTracks,setTracks]=useState<Track[]>([]);
 const [feedTrackIds,setFeedTrackIds]=useState<number[]>([]),[feedPlaylistIds,setFeedPlaylistIds]=useState<number[]>([]);
 const [playlists,setPlaylists]=useState<Playlist[]>([]);
 const [listener,setListener]=useState<Listener>({likes:[],recent:[],settings:{quality:'Auto',crossfade:false}});
 const [loading,setLoading]=useState(true),[language,setLanguage]=useState(localStorage.getItem('lf-language')||'English');
 const [view,setView]=useState('home'),[query,setQuery]=useState(''),[activePlaylist,setActivePlaylist]=useState<Playlist|null>(null);
 const [current,setCurrent]=useState<Track|null>(null),[playing,setPlaying]=useState(false),[progress,setProgress]=useState(0),[duration,setDuration]=useState(0);
 const [volume,setVolume]=useState(.75),[shuffle,setShuffle]=useState(false),[repeat,setRepeat]=useState(false),[queueOpen,setQueueOpen]=useState(false),[queue,setQueue]=useState<Track[]>([]);
 const [modal,setModal]=useState<Modal>(null),[addTrack,setAddTrack]=useState<Track|null>(null),[playlistName,setPlaylistName]=useState(''),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[searchResults,setSearchResults]=useState<Track[]|null>(null),[searchBusy,setSearchBusy]=useState(false);
 const player=useRef<VideoHandle>(null),playIntent=useRef(false),playerReady=useRef(false),pendingSeek=useRef(0);
 const [source,setSource]=useState<FullVideo|null>(null),[sourceError,setSourceError]=useState(''),[playbackStatus,setPlaybackStatus]=useState<PlaybackStatus>('idle');
 const [hasStarted,setHasStarted]=useState(false),[resolveAttempt,setResolveAttempt]=useState(0);
 const [videoRequested,setVideoRequested]=useState(false),[videoFit,setVideoFit]=useState<'fill'|'fit'>('fill');
 const sourceChoices=useRef<FullVideo[]>([]),attempted=useRef(new Set<string>()),forceRefresh=useRef(false),lastHistory=useRef<{id:number;at:number}|null>(null),lastExtraction=useRef<FullVideo['extraction']>(undefined),lastMode=useRef('audio');
 const progressRef=useRef(0),currentRef=useRef<Track|null>(null);
 useEffect(()=>{progressRef.current=progress;},[progress]);
 useEffect(()=>{currentRef.current=current;},[current]);
 const videoAutoPlay=listener.settings.videoAutoPlay===true;
 const playbackMode=videoRequested||videoAutoPlay?'video':'audio';
 const languageTracks=allTracks.filter(t=>t.language===language);
 const feedRank=new Map([...new Set([...listener.recent.slice(0,6),...listener.likes.slice(0,6),...feedTrackIds])].map((id,index)=>[id,index]));
 const tracks=[...(languageTracks.length?languageTracks:allTracks)].sort((a,b)=>(feedRank.get(a.id)??10000)-(feedRank.get(b.id)??10000)||a.id-b.id);

 const api=useCallback(async(path:string,method='GET',body?:unknown)=>{
  const res=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json','X-Listener-Id':visitor},body:body?JSON.stringify(body):undefined});
  let data;try{data=await res.json();}catch{throw new Error('The music backend returned an unexpected response. Please reload and try again.');}
  if(!res.ok)throw new Error(data.error||'Something went wrong. Please try again.');
  if(path.startsWith('catalog')&&!Array.isArray(data))throw new Error('The catalog response was invalid. Please retry shortly.');
  const notice=res.headers.get('X-ListenFree-Notice');if(notice)setNotice(notice);
  return data;
 },[]);
 const loadLibrary=useCallback(async()=>{
  const [l,p]=await Promise.all([api('library'),api('playlists')]);
  return {listener:l,playlists:p};
 },[api]);
 const applyLibrary=useCallback((data:{listener:Listener;playlists:Playlist[]})=>{
  setListener(data.listener);setPlaylists(data.playlists);
  setActivePlaylist(previous=>previous?data.playlists.find((x:Playlist)=>x.id===previous.id)||null:null);
 },[]);
 useEffect(()=>{
  let active=true;
  loadLibrary().then(data=>{if(active)applyLibrary(data);}).catch(e=>{if(active)setError(e.message);});
  return()=>{active=false;};
 },[loadLibrary,applyLibrary]);
 useEffect(()=>{
  let active=true;
  // Data-fetch reset: show loading immediately when language changes.
  setLoading(true);
  setError('');
  api('catalog?all=1&language='+language).then((data:Track[])=>{
   if(!active)return;setTracks(previous=>[...new Map([...previous,...data].map(track=>[track.id,track])).values()]);
   const collection=data.filter(t=>t.language===language);
   if(!collection.length&&data.length){setNotice(`There are no saved ${language} tracks yet. Showing ${data[0].language} music instead.`);setLanguage(data[0].language);}
   setCurrent(previous=>previous||collection[8]||collection[0]||null);
  }).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});
  localStorage.setItem('lf-language',language);
  return()=>{active=false;};
 },[api,language]);
 useEffect(()=>{
  let active=true;
  // Clear stale feed ids while the new language feed loads.
  setFeedTrackIds([]);
  setFeedPlaylistIds([]);
  api('feed?language='+language).then((data:{tracks:Track[];playlists:Playlist[];track_ids:number[];stale?:boolean})=>{
   if(!active)return;if(!Array.isArray(data.tracks)||!Array.isArray(data.playlists))throw new Error('Invalid discovery feed');
   setTracks(previous=>[...new Map([...previous,...data.tracks].map(track=>[track.id,track])).values()]);
   setFeedTrackIds(data.track_ids||data.tracks.map(track=>track.id));setFeedPlaylistIds(data.playlists.map(playlist=>playlist.id));
   setPlaylists(previous=>[...new Map([...previous,...data.playlists].map(playlist=>[playlist.id,playlist])).values()]);
  }).catch(()=>{if(active)setError('Your music could not be loaded. Please reload to try again.');});
  return()=>{active=false;};
 },[api,language]);
 useEffect(()=>{
  const track=currentRef.current;
  if(!track||!hasStarted)return;
  const refresh=forceRefresh.current;forceRefresh.current=false;
  const mode=playbackMode;if(lastMode.current!==mode)pendingSeek.current=progressRef.current;lastMode.current=mode;
  let active=true;playerReady.current=false;lastExtraction.current=undefined;sourceChoices.current=[];attempted.current.clear();
  // Reset player state for the new track/mode before resolving.
  setSource(null);
  setSourceError('');
  setPlaybackStatus('resolving');
  setPlaying(false);
  if(!pendingSeek.current)setProgress(0);
  setDuration(track.duration);
  api('video?id='+track.id+'&mode='+mode+'&extract=1'+(refresh?'&refresh=1':'')).then((data:FullVideo&{message?:string})=>{
   if(!active)return;
   if(data.status!=='found'||data.provider!=='youtube'||!data.video_id)throw new Error(data.message||'This recording could not be resolved. Try another song or refresh the source.');
   lastExtraction.current=data.extraction;sourceChoices.current=[data,...(data.alternatives||[])];attempted.current=new Set([data.video_id]);setSource(data);setDuration(data.video_duration||track.duration);setPlaybackStatus(playIntent.current?'buffering':'ready');
  }).catch(error=>{if(active){setSourceError(error.message);setPlaybackStatus('error');setPlaying(false);playIntent.current=false;}});
  return()=>{active=false;};
 },[api,current?.id,resolveAttempt,hasStarted,playbackMode]);
 useEffect(()=>{
  let active=true;
  // Clear previous search results when query/view changes.
  setSearchResults(null);
  if(view!=='search'||query.trim().length<2){
    setSearchBusy(false);return;
  }
  setSearchBusy(true);
  setError('');
  const timer=setTimeout(()=>{
   api('catalog?language='+language+'&q='+encodeURIComponent(query)).then((data:Track[])=>{
    if(!active)return;setSearchResults(data);
    setTracks(previous=>{const combined=new Map(previous.map(t=>[t.id,t]));data.forEach(t=>combined.set(t.id,t));return [...combined.values()];});
   }).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setSearchBusy(false);});
  },650);
  return()=>{active=false;clearTimeout(timer);};
 },[api,query,view,language]);
 useEffect(()=>{
  const key=(event:KeyboardEvent)=>{
   if((event.ctrlKey||event.metaKey)&&event.key==='k'){event.preventDefault();setView('search');requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('.s-search-input input')?.focus());}
   if(event.key==='Escape'){setModal(null);setQueueOpen(false);}
   if(event.code==='Space'&&!['INPUT','TEXTAREA','SELECT','BUTTON','A'].includes((event.target as HTMLElement).tagName)){
    event.preventDefault();document.querySelector<HTMLButtonElement>('.s-dock-play')?.click();
   }
  };
  window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
 },[]);
 useEffect(()=>{if(notice){const timer=setTimeout(()=>setNotice(''),3500);return()=>clearTimeout(timer);}},[notice]);
 useEffect(()=>{if(playerReady.current)player.current?.setVolume(volume);},[volume]);
 useEffect(()=>{
  if(!current||!('mediaSession' in navigator))return;
  navigator.mediaSession.metadata=new MediaMetadata({title:current.title,artist:current.artist,artwork:[{src:upgradeArtworkUrl(current.image),sizes:'544x544',type:'image/jpeg'}]});
 },[current]);
 const refreshLibrary=async()=>{applyLibrary(await loadLibrary());};
 const saveState=async(patch:Partial<Listener>)=>{await api('library','PUT',patch);await refreshLibrary();};
 const onFullTrackPlay=()=>{if(!playIntent.current){player.current?.pause();setPlaying(false);setPlaybackStatus('ready');return;}setPlaying(true);setPlaybackStatus('playing');if(current&&(!lastHistory.current||lastHistory.current.id!==current.id||Date.now()-lastHistory.current.at>15000)){lastHistory.current={id:current.id,at:Date.now()};saveState({recent:[current.id,...listener.recent.filter(id=>id!==current.id)].slice(0,100)}).catch(e=>setError(e.message));}};
 const like=async(track:Track)=>{
  try{await saveState({likes:listener.likes.includes(track.id)?listener.likes.filter(id=>id!==track.id):[...listener.likes,track.id]});}
  catch(e){setError((e as Error).message);}
 };
 const resume=()=>{if(!current)return;setHasStarted(true);playIntent.current=true;if(playbackStatus==='error'){forceRefresh.current=true;setResolveAttempt(n=>n+1);return;}setPlaybackStatus(source?'buffering':'resolving');if(playerReady.current)player.current?.play();};
 const pause=()=>{playIntent.current=false;player.current?.pause();setPlaying(false);setPlaybackStatus(status=>status==='error'?status:'ready');};
 const toggle=()=>{if(!current)return;if(playIntent.current||playing)pause();else resume();};
 const play=async(track:Track,list?:Track[])=>{
  if(!track)return;
  if(list)setQueue(list);
  if(current?.id===track.id)toggle();else{
   playIntent.current=true;pendingSeek.current=0;playerReady.current=false;setHasStarted(true);setSource(null);setCurrent(track);setProgress(0);setPlaying(false);setPlaybackStatus('resolving');
  }
 };
 const requestVideoMode=(enabled:boolean)=>{
  if(enabled&&current){
   pendingSeek.current=progress;
   if(!hasStarted){setHasStarted(true);playIntent.current=true;}
   setVideoRequested(true);
  }else{
   setVideoRequested(false);
  }
 };
 const selectSource=(choice:FullVideo)=>{
  pendingSeek.current=progress;playerReady.current=false;setPlaying(false);
  attempted.current.add(choice.video_id);
  const alts=sourceChoices.current.filter(item=>item.video_id!==choice.video_id);
  setSource({...choice,media_kind:'video',alternatives:alts,extraction:{status:'unavailable',code:'USER_PICKED',message:'Playing selected music video version.'}});
  setDuration(choice.video_duration||current?.duration||0);
  setPlaybackStatus(playIntent.current?'buffering':'ready');
  setNotice('Switched video version.');
 };
 const skip=(step=1)=>{
  const list=queue.length?queue:tracks;if(!list.length)return;
  const continuePlaying=playIntent.current;
  const index=list.findIndex(t=>t.id===current?.id);
  const next=shuffle?Math.floor(Math.random()*list.length):(index+step+list.length)%list.length;
  if(list[next].id===current?.id){pendingSeek.current=0;player.current?.seek(0);setProgress(0);if(continuePlaying)resume();}
  else{playIntent.current=continuePlaying;pendingSeek.current=0;playerReady.current=false;if(continuePlaying)setHasStarted(true);setSource(null);setCurrent(list[next]);setProgress(0);setPlaying(false);setPlaybackStatus(continuePlaying||hasStarted?'resolving':'idle');}
 };
 const seek=(time:number)=>{if(!Number.isFinite(time)||!current)return;const target=Math.max(0,Math.min(time,duration||current.duration));pendingSeek.current=target;if(playerReady.current)player.current?.seek(target);setProgress(target);};
 const onPlayerReady=()=>{playerReady.current=true;player.current?.setVolume(volume);if(pendingSeek.current>0)player.current?.seek(pendingSeek.current);setPlaybackStatus(playIntent.current?'buffering':'ready');if(playIntent.current)player.current?.play();};
 const onPlayerError=(code:number)=>{
  playerReady.current=false;setPlaying(false);
  const next=![153,-1,-2].includes(code)?sourceChoices.current.find(item=>!attempted.current.has(item.video_id)):null;
  if(next){attempted.current.add(next.video_id);pendingSeek.current=progress;setSource({...next,alternatives:sourceChoices.current.filter(i=>i.video_id!==next.video_id),extraction:{status:'unavailable',code:'EMBED_FALLBACK',message:'Trying an alternative artist release in the YouTube player.'}});setPlaybackStatus('buffering');setNotice('Trying another full-length artist release.');return;}
  playIntent.current=false;setPlaybackStatus('error');setSourceError(lastExtraction.current?.code==='SOURCE_VERIFICATION_REQUIRED'?'YouTube requires verification for server extraction, and browser playback was also refused. The catalog/database are working; this recording is blocked by the music source.':code===153?'YouTube could not verify this browser’s playback identity. Open the artist release directly or retry in the deployed site.':code===101||code===150?'The rights holder has disabled embedded playback for this release. Open it on YouTube.':code===100?'This artist release is no longer available. Please retry the source.':'This recording could not start in the browser. Press retry for another source, or open it directly on YouTube.');
 };
 const onPlayerEnded=()=>{setPlaying(false);if(!playIntent.current){setPlaybackStatus('ready');return;}if(repeat){player.current?.seek(0);setProgress(0);player.current?.play();}else skip();};
 const navigate=(next:string)=>{setView(next);setQuery('');setSearchResults(null);setActivePlaylist(null);window.scrollTo({top:0,behavior:'instant'});};
 const openPlaylist=(playlist:Playlist)=>{setActivePlaylist(playlist);setView('playlist');setQuery('');window.scrollTo({top:0,behavior:'smooth'});};
 const base=view==='search'&&searchResults?searchResults:['liked','recent','playlist'].includes(view)?allTracks:tracks;
 const selectedTracks=base.filter(track=>
  (view==='liked'?listener.likes.includes(track.id):view==='recent'?listener.recent.includes(track.id):view==='playlist'?activePlaylist?.track_ids.includes(track.id):true)
  &&(view==='search'&&searchResults?true:(track.title+' '+track.artist).toLowerCase().includes(query.toLowerCase()))
 ).sort((a,b)=>view==='recent'?listener.recent.indexOf(a.id)-listener.recent.indexOf(b.id):view==='playlist'?(activePlaylist?.track_ids.indexOf(a.id)||0)-(activePlaylist?.track_ids.indexOf(b.id)||0):0);
 const createPlaylist=async(payload:{name:string;description:string;image:string})=>{
  if(!payload.name.trim())return;setBusy(true);
  try{const playlist=await api('playlists','POST',payload);await refreshLibrary();setModal(null);setPlaylistName('');openPlaylist(playlist);setNotice('Your playlist is ready. Make it sound like you.');}
  catch(e){setError((e as Error).message);}finally{setBusy(false);}
 };
 const updatePlaylist=async(id:number,payload:{name:string;description:string;image:string})=>{
  if(!payload.name.trim())return;setBusy(true);
  try{await api('playlists','PUT',{id,...payload});await refreshLibrary();setNotice('Playlist updated.');}
  catch(e){setError((e as Error).message);}finally{setBusy(false);}
 };
 const addToPlaylist=async(playlist:Playlist)=>{
  if(!addTrack)return;
  try{await api('playlists','PUT',{id:playlist.id,track_ids:[...new Set([...playlist.track_ids,addTrack.id])]});await refreshLibrary();setModal(null);setNotice(`Kept safe in ${playlist.name}.`);}
  catch(e){setError((e as Error).message);}
 };
 const removeTrack=async(track:Track)=>{
  if(!activePlaylist)return;
  try{await api('playlists','PUT',{id:activePlaylist.id,track_ids:activePlaylist.track_ids.filter(id=>id!==track.id)});await refreshLibrary();setNotice('Removed from this playlist.');}
  catch(e){setError((e as Error).message);}
 };
 return <Studio
  state={{tracks,allTracks,playlists,listener,loading,language,view,query,activePlaylist,current,playing,progress,duration,volume,shuffle,repeat,queueOpen,queue,modal,addTrack,playlistName,busy,error,notice,searchBusy,selectedTracks,playbackStatus,source,sourceError,feedPlaylistIds,hasStarted,videoFit,watchUrl:current&&source?.video_id?`https://www.youtube.com/watch?v=${source.video_id}`:null}}
  actions={{setLanguage,setView,setQuery,setVolume,setShuffle,setRepeat,setQueueOpen,setQueue,setModal,setAddTrack,setPlaylistName,setError,setNotice,navigate,openPlaylist,play,toggle,skip,like,createPlaylist,updatePlaylist,addToPlaylist,removeTrack,saveState,api,loadLibrary:refreshLibrary,seek,pause,resume,requestVideoMode,selectSource,toggleVideoFit:()=>setVideoFit(v=>v==='fill'?'fit':'fill')}}
  renderPlayer={presentation=><FullTrackPlayer
   ref={player} track={hasStarted?current:null} source={hasStarted?source:null} presentation={presentation} videoFit={videoFit} status={playbackStatus} error={sourceError}
   onReady={onPlayerReady} onTime={setProgress} onDuration={value=>setDuration(previous=>Math.abs(previous-value)>.1?value:previous)}
   onPlay={onFullTrackPlay}
   onPause={()=>{setPlaying(false);setPlaybackStatus(previous=>previous==='error'||previous==='blocked'?previous:'ready');}}
   onEnded={onPlayerEnded} onError={onPlayerError}
   onBeforeFallback={()=>{pendingSeek.current=progress;playerReady.current=false;setPlaying(false);setPlaybackStatus('buffering');setNotice('The direct stream stopped. Trying the YouTube player.');}}
   onBuffering={()=>{if(playIntent.current)setPlaybackStatus('buffering');}}
   onBlocked={()=>{playIntent.current=false;playerReady.current=false;setPlaying(false);setPlaybackStatus('blocked');}}
   onRetry={()=>{setHasStarted(true);playIntent.current=true;forceRefresh.current=true;pendingSeek.current=progress;setResolveAttempt(n=>n+1);}}
   onOpen={()=>document.querySelector<HTMLButtonElement>('[aria-label="Open now playing"]')?.click()}
  />}
 />;
}
