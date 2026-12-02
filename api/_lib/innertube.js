let browsePromise;let playerPromise;
export class SourceError extends Error{constructor(message,code='SOURCE_UNAVAILABLE'){super(message);this.code=code;}}
async function sdk(){return import('youtubei.js');}
/** Reject after `ms` so a slow upstream can never hold a request open. */
export function withBudget(promise,ms,label='request'){let timer;const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new SourceError(`${label} timed out.`,'SOURCE_TIMEOUT')),ms);});return Promise.race([promise,timeout]).finally(()=>clearTimeout(timer));}
const limitedFetch=(input,options={})=>fetch(input,{...options,signal:options.signal||AbortSignal.timeout(12000)});
export async function browseClient(){if(!browsePromise)browsePromise=withBudget(sdk().then(({Innertube})=>Innertube.create({retrieve_player:false,generate_session_locally:true,lang:'en',location:'US',fetch:limitedFetch})),9000,'YouTube Music session').catch(error=>{browsePromise=undefined;throw error;});return browsePromise;}
export function resizeThumb(url='',size=544){
 if(!url||typeof url!=='string')return '';
 if(url.includes('googleusercontent.com')){
  if(url.includes('=w'))return url.split('=w')[0]+`=w${size}-h${size}-p-l90-rj`;
  return url.split('=')[0]+`=w${size}-h${size}-p-l90-rj`;
 }
 if(url.includes('yt3.ggpht.com'))return url.split('=')[0]+`=s${size}`;
 return url;
}
function pickThumbnail(item,id){
 const list=item.thumbnail?.contents||item.thumbnails?.contents||item.thumbnails||(Array.isArray(item.thumbnail)?item.thumbnail:[]);
 const urls=(Array.isArray(list)?list:[]).map(t=>t?.url||'').filter(Boolean);
 const square=urls.find(u=>u.includes('googleusercontent.com')||u.includes('yt3.ggpht.com'));
 if(square)return resizeThumb(square,544);
 const ytClean=urls.find(u=>u.includes('i.ytimg.com')&&!u.includes('hqdefault.jpg'));
 if(ytClean)return ytClean;
 return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}
function parseDurationText(text=''){
 const match=String(text||'').match(/\b(?:(\d+):)?(\d{1,2}):(\d{2})\b/);
 if(!match)return 0;
 return (Number(match[1]||0)*3600)+(Number(match[2]||0)*60)+Number(match[3]||0);
}
const OFFICIAL_LABEL_RE=/\b(?:t-series|sony music|zee music|saregama|aditya music|lahari music|junglee music|tips official|tips music|yrf|yash raj|think music|sun tv|dharma|geetha arts|mango music|vel records|vevo|warner|universal music|atlantic records|republic records|columbia records|interscope|def jam|capitol records|rca records|epic records|island records|big hit|hybe|yg entertainment|smtown|jyp|spinnin|monstercat|ncs|coke studio)\b|\s-\s*topic$/i;
const JUNK_TITLE_RE=/\b(?:top\s*\d*\s*hits|best\s+\w+\s+songs|trending\s+music|jukebox|nonstop|non-stop|mega\s*mix|megamix|mashup|1\s*hour|2\s*hour|full\s+album|dj\s+mix|dj\s+remix|back\s+to\s+back|whatsapp\s*status|status\s*video|ringtone|8d\s*audio|16d\s*audio|slowed\s*(?:and|&|\+)?\s*reverb|sped\s*up|nightcore|bass\s*boosted|karaoke|reaction|ai\s*cover|piano\s*cover|guitar\s*cover|violin\s*cover|flute\s*cover|ukulele\s*cover|drum\s*cover|tutorial|fan\s*made|#shorts|\bshorts\b|compilation|playlist\s*20\d{2}|new\s+songs\s+20\d{2}|latest\s+songs\s+20\d{2}|official\s+songs)\b|\.mp3\b|\.wav\b/i;
const JUNK_ARTIST_RE=/\b(?:status|ringtone|lyrics\s*world|lyrical\s*hub|slowed|reverb|8d\s*music|nightcore|dj\s*remix|beats\s*club|jukebox|top\s*hits|compilation|viral\s*music|trending\s*hits)\b|[@$]{2,}/i;

export function isJunkTrack(track,query=''){
 const title=String(track?.title||'');
 const artist=String(track?.artist||'');
 const duration=Number(track?.duration||0);
 const q=String(query||'').toLowerCase();
 if(duration>540&&!/\b(?:mix|mashup|jukebox|concert|live|symphony|classical)\b/i.test(q))return true;
 if(duration>0&&duration<55&&!/\b(?:interlude|intro|outro|skit)\b/i.test(q))return true;
 const explicitMatch=title.match(JUNK_TITLE_RE);
 if(explicitMatch&&!q.includes(explicitMatch[0].toLowerCase().trim()))return true;
 if(JUNK_ARTIST_RE.test(artist)&&!q.includes(artist.toLowerCase()))return true;
 return false;
}

export function officialRank(track,query=''){
 let score=0;
 const title=String(track?.title||'');
 const artist=String(track?.artist||'');
 const image=String(track?.image||'');
 const q=String(query||'').trim().toLowerCase();
 if(track._hasArtistChannel)score+=14;
 if(track._hasAlbum)score+=9;
 if(image.includes('googleusercontent.com')||image.includes('yt3.ggpht.com'))score+=8;
 if(OFFICIAL_LABEL_RE.test(artist)||OFFICIAL_LABEL_RE.test(track._channel||''))score+=9;
 if(track.duration>=110&&track.duration<=420)score+=3;
 if(q.length>=2&&!/\b(?:official|hit)\s+songs?\b/i.test(q)){
  const tl=title.toLowerCase(),al=artist.toLowerCase();
  if(tl===q||al===q)score+=10;
  else if(tl.startsWith(q)||al.startsWith(q))score+=6;
  else if(tl.includes(q)||al.includes(q))score+=3;
 }
 if(/[\u{1F525}\u{1F4A5}\u{1F3B5}\u{1F3B6}\u{2728}\u{1F4AF}]|(\|\s*.*\|)/u.test(title))score-=7;
 if(/\b(?:cover|remix|lofi|lo-fi|unplugged|live|mashup|lyrics?)\b/i.test(title)&&(!q||!/\b(?:cover|remix|lofi|lo-fi|unplugged|live|mashup|lyrics?)\b/i.test(q)))score-=6;
 if(image.includes('i.ytimg.com/vi/')&&!track._hasArtistChannel)score-=4;
 return score;
}

export function songFromItem(item,{allowLoose=false}={}){
 if(!item||typeof item!=='object')return null;
 const id=item.id||item.video_id||item.endpoint?.payload?.videoId||item.overlay?.content?.endpoint?.payload?.videoId;
 if(!/^[\w-]{11}$/.test(id||''))return null;
 const flex0=item.flex_columns?.[0]?.title?.text||'';
 const title=String(item.title?.text||item.title||flex0||'').trim();
 const rawArtists=item.artists||item.authors||[];
 const artists=rawArtists.map(artist=>artist.name||artist.text||'').filter(Boolean);
 const hasArtistChannel=rawArtists.some(a=>Boolean(a?.channel_id||a?.endpoint?.payload?.browseId?.startsWith('UC')));
 const hasAlbum=Boolean(item.album?.id||item.album?.name||item.album?.text);
 const flexRuns=item.flex_columns?.[1]?.title?.runs||[];
 const flexParts=flexRuns.map(r=>String(r?.text||'').trim()).filter(t=>t&&t!=='•'&&t!=='·'&&!/views|plays|subscribers/i.test(t)&&!/^\d+:\d{2}$/.test(t));
 const artist=artists.join(', ')||String(item.author?.name||item.author?.text||item.author||'').trim()||flexParts[0]||(allowLoose?'YouTube':'');
 let duration=Number(item.duration?.seconds||item.duration?.total_seconds||parseDurationText(item.duration?.text||item.fixed_columns?.[0]?.title?.text||''));
 if(!duration){
  const durRun=flexRuns.map(r=>r?.text||'').find(t=>/\b\d+:\d{2}\b/.test(t));
  if(durRun)duration=parseDurationText(durRun);
 }
 if(!title||!artist||title==='[object Object]'||artist==='[object Object]')return null;
 if(!allowLoose&&duration<45)return null;
 if(allowLoose&&duration>0&&duration<35)return null;
 return {
  video_id:id,
  title,
  artist,
  duration:duration||210,
  image:pickThumbnail(item,id),
  source_url:`https://www.youtube.com/watch?v=${id}`,
  _hasArtistChannel:hasArtistChannel,
  _hasAlbum:hasAlbum,
  _channel:String(item.author?.name||flexParts[0]||''),
 };
}

export async function musicSearch(query,{type='song'}={}){
 const client=await browseClient();
 const response=await withBudget(client.music.search(query,{type}),9000,'YouTube Music search');
 const unique=new Map(),seen=new WeakSet();let visited=0;
 const isVideo=type==='video';
 const visit=(node)=>{if(!node||typeof node!=='object'||seen.has(node)||++visited>1200)return;seen.add(node);const song=songFromItem(node,{allowLoose:isVideo});if(song){unique.set(song.video_id,{...song,media_kind:isVideo?'video':'audio'});return;}if(Array.isArray(node)){node.forEach(visit);return;}for(const key of ['contents','items'])if(node[key])visit(node[key]);};
 visit(isVideo?response.videos?.contents:response.songs?.contents);visit(response.contents);
 const all=[...unique.values()];
 if(isVideo)return all.slice(0,30);
 const clean=all.filter(item=>!isJunkTrack(item,query));
 const pool=clean.length>=4?clean:all;
 return pool
  .map((item,idx)=>({item,rank:officialRank(item,query)-idx*0.25}))
  .sort((a,b)=>b.rank-a.rank)
  .map(({item:{_hasArtistChannel:_ac,_hasAlbum:_al,_channel:_ch,...rest}})=>rest)
  .slice(0,30);
}
async function playbackClient(){if(!playerPromise)playerPromise=sdk().then(({Innertube})=>Innertube.create({retrieve_player:false,generate_session_locally:true,lang:'en',location:'US',fetch:limitedFetch})).catch(error=>{playerPromise=undefined;throw error;});return playerPromise;}
function allowedUrl(value){try{const url=new URL(value);return url.protocol==='https:'&&(url.hostname==='googlevideo.com'||url.hostname.endsWith('.googlevideo.com'));}catch{return false;}}
function refusal(error){const text=String(error?.message||error);if(/bot|sign.?in|login.required|verification|confirm/i.test(text))return new SourceError('YouTube requires verification for this server. No unrestricted stream was returned.','SOURCE_VERIFICATION_REQUIRED');if(/premium|age.?restrict|private|unavailable|region/i.test(text))return new SourceError('The rights holder or YouTube restricts this recording.','SOURCE_RESTRICTED');return new SourceError('The extractor could not obtain a playable full recording.','SOURCE_UNAVAILABLE');}
const streams=new Map(),failures=new Map();
export async function extractFullStream(videoId,{refresh=false,requireVideo=false}={}){
 if(!/^[\w-]{11}$/.test(videoId||''))throw new SourceError('Invalid recording identifier.','INVALID_TRACK');
 const cacheKey=videoId+(requireVideo?':v':':a');
 const cached=streams.get(cacheKey);if(!refresh&&cached&&cached.expires>Date.now())return cached;
 const failed=failures.get(cacheKey);if(!refresh&&failed&&failed.expires>Date.now())throw failed.error;
 try{
  const client=await playbackClient();const info=await client.getBasicInfo(videoId,{client:'VISIONOS'});
  const status=info.playability_status?.status;if(status&&status!=='OK')throw new SourceError(info.playability_status.reason||status,'SOURCE_RESTRICTED');
  const formats=info.streaming_data?.formats||[];
  const muxed=formats.filter(item=>item.has_audio&&item.has_video&&String(item.mime_type||'').includes('mp4')&&!item.is_drc).sort((a,b)=>(b.height||0)-(a.height||0)||(b.bitrate||0)-(a.bitrate||0));
  const audio=(info.streaming_data?.adaptive_formats||[]).filter(item=>item.has_audio&&!item.has_video&&String(item.mime_type||'').includes('audio/mp4')&&!item.is_drc).sort((a,b)=>(a.itag===140?-1:0)-(b.itag===140?-1:0)||(b.bitrate||0)-(a.bitrate||0));
  const format=requireVideo?muxed[0]:(muxed[0]||audio[0]);
  if(!format)throw new SourceError(requireVideo?'Using YouTube HD video player for this music video.':'No browser-compatible, unencrypted full stream is available.',requireVideo?'VIDEO_EMBED_PREFERRED':'SOURCE_UNAVAILABLE');
  const url=format.url||await format.decipher(client.session.player);if(!allowedUrl(url))throw new SourceError('The source returned an invalid media host.','SOURCE_UNAVAILABLE');
  const {Constants}=await sdk();const headers={'User-Agent':Constants.CLIENTS.VISIONOS.USER_AGENT,'Accept':'*/*','Origin':'https://www.youtube.com','Referer':'https://www.youtube.com/'};
  const first=await fetch(url,{headers:{...headers,Range:'bytes=0-1023'},signal:AbortSignal.timeout(10000)});
  const range=first.headers.get('content-range')||'';const total=Number(range.split('/')[1]||format.content_length||0);const mime=first.headers.get('content-type')||format.mime_type||'video/mp4';
  if(first.status!==206||!/(?:audio|video)\//.test(mime)||(requireVideo&&!mime.startsWith('video/'))||total<1024){await first.body?.cancel();throw new SourceError('The media source refused the stream URL.','STREAM_BYTES_REJECTED');}await first.body?.cancel();
  for(const offset of [Math.floor(total/2),Math.max(0,total-1024)]){
   const part=await fetch(url,{headers:{...headers,Range:`bytes=${offset}-${Math.min(offset+1023,total-1)}`},signal:AbortSignal.timeout(10000)});
   if(part.status!==206||!part.headers.get('content-range')?.startsWith(`bytes ${offset}-`)){await part.body?.cancel();throw new SourceError('The source did not serve the complete recording.','INCOMPLETE_STREAM');}await part.body?.cancel();
  }
  const result={url,headers,mime,total,duration:Number(info.basic_info?.duration||0),expires:Date.now()+120000,client:'InnerTube · verified media bytes'};
  if(streams.size>60)streams.delete(streams.keys().next().value);streams.set(cacheKey,result);return result;
 }catch(error){const issue=error instanceof SourceError&&error.code!=='SOURCE_RESTRICTED'?error:refusal(error);if(failures.size>60)failures.delete(failures.keys().next().value);failures.set(cacheKey,{error:issue,expires:Date.now()+180000});throw issue;}
}
