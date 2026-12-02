import {NextRequest} from 'next/server';
import {contentProxy} from '@/lib/content-proxy';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest,{params}:{params:Promise<{segments:string[]}>}){return contentProxy(request,(await params).segments,'public');}
