'use client';
import {createContext,useCallback,useContext,useEffect,useLayoutEffect,useMemo,useState,type ReactNode} from 'react';
import {usePathname} from 'next/navigation';

export type ThemePreference='light'|'dark'|'system';
type ResolvedTheme='light'|'dark';
type Scope='storefront'|'admin';
type ThemeContextValue={preference:ThemePreference;resolvedTheme:ResolvedTheme;setPreference:(next:ThemePreference)=>void};
const keys={storefront:'vapmart.color-mode.v1',admin:'vapmart.admin-color-mode.v1'} as const;
const defaults:Record<Scope,ThemePreference>={storefront:'light',admin:'dark'};
const ThemeContext=createContext<ThemeContextValue|null>(null);
const isAdmin=(pathname:string)=>/^\/admin(?:\/|$)/.test(pathname);
function validPreference(value:unknown):value is ThemePreference{return value==='light'||value==='dark'||value==='system';}
function read(scope:Scope):ThemePreference{
 try{const stored=window.localStorage.getItem(keys[scope]);return validPreference(stored)?stored:defaults[scope];}catch{return defaults[scope];}
}
function resolve(pref:ThemePreference,systemDark:boolean):ResolvedTheme{return pref==='system'?(systemDark?'dark':'light'):pref;}
function apply(scope:Scope,theme:ResolvedTheme){
 const root=document.documentElement;
 root.setAttribute('data-vapmart-theme-scope',scope);
 root.setAttribute('data-vapmart-color-mode',theme);
 root.style.colorScheme=theme;
 document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content',theme==='dark'?(scope==='admin'?'#101010':'#131317'):'#ffffff');
}
export function ThemeProvider({children}:{children:ReactNode}){
 const path=usePathname()||'/';
 const scope:Scope=isAdmin(path)?'admin':'storefront';
 const [preferences,setPreferences]=useState<Record<Scope,ThemePreference>>(defaults);
 const [systemDark,setSystemDark]=useState(false);
 const [initialized,setInitialized]=useState(false);
 useEffect(()=>{
  const media=window.matchMedia('(prefers-color-scheme: dark)');
  const sync=()=>setPreferences({storefront:read('storefront'),admin:read('admin')});
  sync();setSystemDark(media.matches);setInitialized(true);
  const updateSystem=(event:MediaQueryListEvent)=>setSystemDark(event.matches);
  const updateStorage=(event:StorageEvent)=>{if(event.key===keys.admin||event.key===keys.storefront||event.key===null)sync();};
  media.addEventListener('change',updateSystem);window.addEventListener('storage',updateStorage);
  return()=>{media.removeEventListener('change',updateSystem);window.removeEventListener('storage',updateStorage);};
 },[]);
 const preference=preferences[scope],resolvedTheme=resolve(preference,systemDark);
 // Apply the route's stored preference before painting client-side navigation.
 // On the initial SSR render the inline head script already applied the correct scope.
 useLayoutEffect(()=>{if(initialized)apply(scope,resolvedTheme);},[initialized,scope,resolvedTheme]);
 const setPreference=useCallback((next:ThemePreference)=>{
  if(!validPreference(next))return;
  setPreferences(current=>({...current,[scope]:next}));
  try{window.localStorage.setItem(keys[scope],next);}catch{/* persistence unavailable */}
  apply(scope,resolve(next,window.matchMedia('(prefers-color-scheme: dark)').matches));
 },[scope]);
 const value=useMemo(()=>({preference,resolvedTheme,setPreference}),[preference,resolvedTheme,setPreference]);
 return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
export function useVapmartTheme(){
 const context=useContext(ThemeContext);
 if(!context)throw new Error('useVapmartTheme requires ThemeProvider');
 return context;
}
