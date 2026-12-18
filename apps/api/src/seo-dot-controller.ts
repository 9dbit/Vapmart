import {Controller,Get,Header} from '@nestjs/common';
import {DatabaseService} from './database';
import {dotDay} from './seo-dot';
import {SeoProviderService} from './seo-provider';
import {channelAllowed,quotaScope} from './seo-routing';
import {editorialTopics,studioWorkerEnabled} from './seo-studio-policy';

// Only explicitly shared dot guidance and already-public editorial metadata leave this endpoint.
// API profiles, private dot briefs, credentials and admin identities are never serialized here.
@Controller('v1/content/seo-dot')
export class SeoDotPublicController {
 constructor(private readonly db:DatabaseService,private readonly provider:SeoProviderService){}
 @Get() @Header('Cache-Control','no-store') async brief(){
  const s=(await this.db.query('SELECT generation_source,enabled,auto_publish,articles_per_week,target_words,internal_links,next_generation_at,quota_mode,dot_brief,dot_brief_public,dot_brief_version,dot_cover_required FROM content.seo_studio_settings WHERE singleton=true')).rows[0];
  const articles=(await this.db.query("SELECT title,slug,published_at FROM content.articles WHERE status='published' AND editorial_education=true ORDER BY published_at DESC LIMIT 100")).rows;
  const received=(await this.db.query('SELECT 1 FROM content.seo_studio_jobs WHERE dot_date=$1::date',[dotDay()])).rows.length>0;
  const apiReady=s.generation_source==='hybrid'&&s.quota_mode==='shared'?(await this.provider.summary()).verified:false;
  const briefReady=!s.dot_brief||s.dot_brief_public,scope=quotaScope(s.generation_source,s.quota_mode,'dot');
  const attempts=(await this.db.query(`SELECT count(*)::int AS week,count(*) FILTER(WHERE (started_at AT TIME ZONE 'Asia/Jakarta')::date=(now() AT TIME ZONE 'Asia/Jakarta')::date)::int AS today FROM content.seo_studio_attempts WHERE ($1::text IS NULL OR generation_channel=$1) AND date_trunc('week',started_at AT TIME ZONE 'Asia/Jakarta')=date_trunc('week',now() AT TIME ZONE 'Asia/Jakarta')`,[scope])).rows[0];
  const dotEligible=!!(s.enabled&&s.auto_publish&&studioWorkerEnabled()&&!received&&briefReady&&attempts.today===0&&attempts.week<s.articles_per_week&&(!s.next_generation_at||new Date(s.next_generation_at).getTime()<=Date.now())&&channelAllowed(s.generation_source,s.quota_mode,'dot',apiReady,briefReady));
  return {source:s.generation_source,enabled:s.enabled,automatic:s.auto_publish,workerEnabled:studioWorkerEnabled(),date:dotDay(),articlesPerWeek:s.articles_per_week,targetWords:s.target_words,internalLinks:s.internal_links,nextGenerationAt:s.next_generation_at,todayReceived:received,quotaMode:s.quota_mode,briefReady,dotEligible,coverRequired:s.dot_cover_required,coverFormat:{mime:"image/webp",maxBytes:2097152,minWidth:1200,minHeight:675,aspectRatio:"3:2 or 16:9",delivery:"same-date WebP alongside JSON",origin:"ChatGPT image generation"},briefVersion:s.dot_brief_version,editorialBrief:s.dot_brief_public?s.dot_brief:'',topics:editorialTopics,recentArticles:articles.map(a=>({title:a.title,url:'https://vapmart.id/berita/'+a.slug,publishedAt:a.published_at}))};
 }
}
