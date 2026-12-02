import {Body,Controller,Get,Header,Param,Patch,Post,Query,Req,UseGuards} from '@nestjs/common';
import {AdminGuard,type Principal} from './auth';
import {ContentCmsService} from './content-cms';
type AdminRequest={user:Principal};

@Controller('v1/content')
export class ContentPublicController {
 constructor(private readonly content:ContentCmsService){}
 @Get('website') @Header('Cache-Control','no-store') website(){return this.content.website();}
 @Get('articles') @Header('Cache-Control','no-store') articles(@Query() query:Record<string,unknown>){return this.content.articles(query,true);}
 @Get('articles/:slug') @Header('Cache-Control','no-store') article(@Param('slug') slug:string){return this.content.article(slug,true);}
}
@Controller('v1/admin/content')
@UseGuards(AdminGuard)
export class ContentAdminController {
 constructor(private readonly content:ContentCmsService){}
 @Get('website') @Header('Cache-Control','private, no-store') website(){return this.content.website();}
 @Patch('website') @Header('Cache-Control','private, no-store') saveWebsite(@Req() req:AdminRequest,@Body() body:unknown){return this.content.saveWebsite(req.user,body);}
 @Get('articles') @Header('Cache-Control','private, no-store') articles(@Query() query:Record<string,unknown>){return this.content.articles(query);}
 @Post('articles') @Header('Cache-Control','private, no-store') create(@Req() req:AdminRequest,@Body() body:unknown){return this.content.createArticle(req.user,body);}
 @Get('articles/:id') @Header('Cache-Control','private, no-store') article(@Param('id') id:string){return this.content.article(id);}
 @Patch('articles/:id') @Header('Cache-Control','private, no-store') update(@Req() req:AdminRequest,@Param('id') id:string,@Body() body:unknown){return this.content.updateArticle(req.user,id,body);}
 @Post('articles/:id/state') @Header('Cache-Control','private, no-store') state(@Req() req:AdminRequest,@Param('id') id:string,@Body() body:unknown){return this.content.articleState(req.user,id,body);}
}
