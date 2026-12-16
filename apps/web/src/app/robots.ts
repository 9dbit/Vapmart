import {reviewedProducts} from '@/lib/product-seo';
import type {MetadataRoute} from 'next';
import {newsRobots} from '@/lib/news-seo';
export const dynamic='force-dynamic';
export default function robots():MetadataRoute.Robots {return newsRobots(undefined,reviewedProducts.map(p=>p.slug));}
