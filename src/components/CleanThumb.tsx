/* eslint-disable react-hooks/set-state-in-effect -- these components intentionally sync props, storage,
   or fetched data into local UI state inside effects; the React Compiler heuristic rule is too strict here. */
import {useEffect,useState} from 'react';
import type {CSSProperties} from 'react';
import {upgradeArtworkUrl} from '../lib/artwork';

const processedCache=new Map<string,string>();
const pendingCache=new Map<string,Promise<string>>();

function cropBlackCoverage(url:string):Promise<string>{
 if(!url||url.startsWith('data:'))return Promise.resolve(url);
 const hit=processedCache.get(url);
 if(hit)return Promise.resolve(hit);
 const inflight=pendingCache.get(url);
 if(inflight)return inflight;

 const task=new Promise<string>((resolve)=>{
  const img=new Image();
  img.crossOrigin='anonymous';
  img.onload=()=>{
   try{
    const width=img.naturalWidth;
    const height=img.naturalHeight;
    if(width<16||height<16){resolve(url);return;}
    const source=document.createElement('canvas');
    source.width=width;
    source.height=height;
    const ctx=source.getContext('2d',{willReadFrequently:true});
    if(!ctx){resolve(url);return;}
    ctx.drawImage(img,0,0);
    let pixels:Uint8ClampedArray;
    try{
     pixels=ctx.getImageData(0,0,width,height).data;
    }catch{
     resolve(url);
     return;
    }

    // Detect rows that are almost entirely black.
    const isBlackRow=(y:number)=>{
     let black=0;
     const step=Math.max(1,Math.floor(width/300));
     let total=0;
     for(let x=0;x<width;x+=step){
      const i=(y*width+x)*4;
      if(Math.max(pixels[i],pixels[i+1],pixels[i+2])<=22)black++;
      total++;
     }
     return total>0&&black/total>=0.985;
    };

    // Detect continuous black strips at top & bottom edges.
    const detectRowStrip=(fromTop:boolean)=>{
     let count=0;
     const limit=Math.floor(height*0.18);
     for(let i=0;i<limit;i++){
      const y=fromTop?i:height-1-i;
      if(!isBlackRow(y))break;
      count++;
     }
     return count>=height*0.015?count:0;
    };

    const top=detectRowStrip(true);
    const bottom=detectRowStrip(false);
    const activeTop=top;
    const activeBottom=height-bottom;
    const activeHeight=activeBottom-activeTop;

    // Also detect black or flat solid side pillarbox strips (for 4:3/16:9 Art Tracks).
    const isFlatOrBlackCol=(x:number,refR:number,refG:number,refB:number)=>{
     let black=0,matching=0,total=0;
     const step=Math.max(1,Math.floor(activeHeight/200));
     for(let y=activeTop;y<activeBottom;y+=step){
      const i=(y*width+x)*4;
      const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
      if(Math.max(r,g,b)<=22)black++;
      if(Math.abs(r-refR)+Math.abs(g-refG)+Math.abs(b-refB)<=32)matching++;
      total++;
     }
     return total>0&&(black/total>=0.985||matching/total>=0.96);
    };

    const detectColStrip=(fromLeft:boolean)=>{
     if(top===0&&bottom===0&&width<=height*1.15)return 0;
     const edgeX=fromLeft?0:width-1;
     const midY=activeTop+Math.floor(activeHeight/2);
     const refIdx=(midY*width+edgeX)*4;
     const refR=pixels[refIdx],refG=pixels[refIdx+1],refB=pixels[refIdx+2];
     let count=0;
     const limit=Math.floor(width*0.28);
     for(let i=0;i<limit;i++){
      const x=fromLeft?i:width-1-i;
      if(!isFlatOrBlackCol(x,refR,refG,refB))break;
      count++;
     }
     return count>=width*0.04?count:0;
    };

    const left=detectColStrip(true);
    const right=detectColStrip(false);
    // Only apply side crop if both sides are symmetric pillarboxes (within 15% of each other)
    const symmetricSides=left>0&&right>0&&Math.abs(left-right)<=Math.max(6,Math.max(left,right)*0.2);
    const cropLeft=symmetricSides?left:0;
    const cropRight=symmetricSides?right:0;

    if(top===0&&bottom===0&&cropLeft===0&&cropRight===0){
     resolve(url);
     return;
    }

    const croppedWidth=Math.max(16,width-cropLeft-cropRight);
    const croppedHeight=Math.max(16,height-top-bottom);
    const output=document.createElement('canvas');
    output.width=croppedWidth;
    output.height=croppedHeight;
    const outCtx=output.getContext('2d');
    if(!outCtx){resolve(url);return;}
    outCtx.drawImage(img,cropLeft,top,croppedWidth,croppedHeight,0,0,croppedWidth,croppedHeight);
    resolve(output.toDataURL('image/jpeg',0.9));
   }catch{
    resolve(url);
   }
  };
  img.onerror=()=>resolve(url);
  img.src=url;
 }).then(result=>{
  if(processedCache.size>250)processedCache.delete(processedCache.keys().next().value!);
  processedCache.set(url,result);
  pendingCache.delete(url);
  return result;
 });

 pendingCache.set(url,task);
 return task;
}

type Props={
 src:string;
 alt:string;
 className?:string;
 style?:CSSProperties;
 loading?:'lazy'|'eager';
};

export default function CleanThumb({src,alt,className,style,loading='lazy'}:Props){
 const upgraded=upgradeArtworkUrl(src);
 const [displaySrc,setDisplaySrc]=useState<string>(()=>processedCache.get(upgraded)||upgraded);

 useEffect(()=>{
  const next=upgradeArtworkUrl(src);
  if(!next){setDisplaySrc('');return;}
  const cached=processedCache.get(next);
  if(cached){setDisplaySrc(cached);return;}
  setDisplaySrc(next);
  let active=true;
  cropBlackCoverage(next).then(cropped=>{
   if(active&&cropped&&cropped!==next)setDisplaySrc(cropped);
  });
  return()=>{active=false;};
 },[src]);

 return <img src={displaySrc||upgraded} alt={alt} className={className} style={style} loading={loading}/>;
}
