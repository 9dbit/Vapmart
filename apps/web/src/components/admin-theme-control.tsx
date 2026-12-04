'use client';
import {useVapmartTheme,type ThemePreference} from '@/lib/theme';
export function AdminThemeControl(){
 const {preference,setPreference}=useVapmartTheme();
 return <label className="vma-theme-control">
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
   {preference==='dark'?<path d="M20.8 14.5A8.9 8.9 0 0 1 9.5 3.2 9 9 0 1 0 20.8 14.5Z"/>:preference==='system'?<><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></>:<><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></>}
  </svg>
  <select aria-label="Tema admin" value={preference} onChange={e=>setPreference(e.target.value as ThemePreference)}>
   <option value="light">Light</option><option value="dark">Dark</option><option value="system">System</option>
  </select>
 </label>;
}
