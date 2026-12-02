import type {MetadataRoute} from 'next';

/** Public content can be indexed; accounts, API and purchase flows cannot. */
export default function robots():MetadataRoute.Robots{
 return {rules:{
  userAgent:'*',
  allow:['/','/api/media/'],
  disallow:['/admin/','/api/','/checkout','/akun','/pesanan','/keranjang-2','/favorit','/login','/brand/'],
 },sitemap:'https://vapmart.id/sitemap.xml',host:'https://vapmart.id'};
}
