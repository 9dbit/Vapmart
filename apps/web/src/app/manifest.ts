import type {MetadataRoute} from 'next';

export default function manifest():MetadataRoute.Manifest{
 return {
  name:'Vapmart',
  short_name:'Vapmart',
  description:'Vapmart marketplace untuk brand dan produk pilihan.',
  start_url:'/',
  display:'standalone',
  background_color:'#ffffff',
  theme_color:'#8310e8',
  icons:[
   {src:'/branding/vapmart-mark-192.png',sizes:'192x192',type:'image/png',purpose:'any'},
   {src:'/branding/vapmart-mark-512.png',sizes:'512x512',type:'image/png',purpose:'any'},
   {src:'/branding/vapmart-mark-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'}
  ]
 };
}
