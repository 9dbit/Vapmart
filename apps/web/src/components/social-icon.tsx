import type {SocialPlatform} from '@/lib/content-types';

/** Platform marks, rendered as scalable shapes rather than text substitutes. */
export function SocialIcon({platform}:{platform:SocialPlatform}){
  const common={viewBox:'0 0 24 24',width:20,height:20,fill:'currentColor','aria-hidden':true as const,focusable:false};
  if(platform==='facebook')return <svg {...common}><path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.413c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.235 2.686.235v2.972h-1.513c-1.49 0-1.956.931-1.956 1.887v2.263h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073Z"/></svg>;
  if(platform==='youtube')return <svg {...common}><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z"/></svg>;
  if(platform==='instagram')return <svg {...common} fill="none" stroke="currentColor" strokeWidth={2}><rect x={3} y={3} width={18} height={18} rx={5.5}/><circle cx={12} cy={12} r={4.3}/><circle cx={17.8} cy={6.8} r={1.2} fill="currentColor" stroke="none"/></svg>;
  return <svg {...common}><path d="M16.7 0h-4.1v16.4a3.5 3.5 0 1 1-3-3.5V8.8c-.3 0-.6-.1-.9-.1a7.6 7.6 0 1 0 8 7.6V8a9.8 9.8 0 0 0 5.7 1.8V5.7c-3.1 0-5.7-2.6-5.7-5.7Z"/></svg>;
}
