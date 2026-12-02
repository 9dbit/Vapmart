import type {MetadataRoute} from 'next';
import {canonicalOrigin,newsIndexingEnabled} from '@/lib/news-seo';
export const dynamic='force-dynamic';
export default function robots():MetadataRoute.Robots {
  if(!newsIndexingEnabled())return {rules:{userAgent:'*',disallow:'/'}};
  return {rules:{userAgent:'*',allow:['/berita$','/berita?','/berita/','/_next/static/','/api/media/'],disallow:'/'},sitemap:canonicalOrigin+'/sitemap.xml'};
}
