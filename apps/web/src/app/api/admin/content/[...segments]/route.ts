import {NextRequest} from 'next/server';
import {contentProxy} from '@/lib/content-proxy';
export const dynamic='force-dynamic';
type Context={params:Promise<{segments:string[]}>};
async function proxy(request:NextRequest,{params}:Context){return contentProxy(request,(await params).segments,'admin');}
export const GET=proxy;
export const POST=proxy;
export const PATCH=proxy;
