import {Controller,Get,Header} from '@nestjs/common';
import {DatabaseService} from './database';
import {dotDay} from './seo-dot';
import {editorialTopics,studioWorkerEnabled} from './seo-studio-policy';

// Public delivery brief exposes configuration and already-public editorial metadata only.
// It never exposes credentials, admin identity, unpublished article text, or catalog content.
@Controller('v1/content/seo-dot')
export class SeoDotPublicController {
 constructor(private readonly db:DatabaseService){}
 @Get() @Header('Cache-Control','no-store') async brief(){
  const s=(await this.db.query('SELECT generation_source,enabled,auto_publish,articles_per_week,target_words,internal_links,next_generation_at FROM content.seo_studio_settings WHERE singleton=true')).rows[0];
  const articles=(await this.db.query("SELECT title,slug,published_at FROM content.articles WHERE status='published' AND editorial_education=true ORDER BY published_at DESC LIMIT 100")).rows;
  const received=(await this.db.query('SELECT 1 FROM content.seo_studio_jobs WHERE dot_date=$1::date',[dotDay()])).rows.length>0;
  return {source:s.generation_source,enabled:s.enabled,automatic:s.auto_publish,workerEnabled:studioWorkerEnabled(),date:dotDay(),articlesPerWeek:s.articles_per_week,targetWords:s.target_words,internalLinks:s.internal_links,nextGenerationAt:s.next_generation_at,todayReceived:received,topics:editorialTopics,recentArticles:articles.map(a=>({title:a.title,url:'https://vapmart.id/berita/'+a.slug,publishedAt:a.published_at}))};
 }
}
