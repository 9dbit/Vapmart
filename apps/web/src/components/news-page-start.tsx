'use client';
import {useEffect} from 'react';

/** Run when the final news content arrives, after Next's route scroll handling. */
export function NewsPageStart({routeKey}:{routeKey:string}){
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>{
      // Keep deliberate in-page anchors intact. Do not change global scroll or history behavior.
      if(!window.location.hash)window.scrollTo({top:0,left:0,behavior:'instant'});
    });
    return()=>cancelAnimationFrame(frame);
  },[routeKey]);
  return null;
}
