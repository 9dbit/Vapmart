import {Body,Controller,Get,Header,Param,Patch,Post,Req,UseGuards} from '@nestjs/common';
import {AdminGuard,type Principal} from './auth';
import {SeoStudioService} from './seo-studio';
import {SeoProviderService} from './seo-provider';
type AdminRequest={user:Principal};

@Controller('v1/admin/content/seo-studio')
@UseGuards(AdminGuard)
export class SeoStudioController {
 constructor(private readonly studio:SeoStudioService,private readonly provider:SeoProviderService){}
 @Get() @Header('Cache-Control','private, no-store') overview(){return this.studio.overview();}
 @Patch('settings') @Header('Cache-Control','private, no-store') settings(@Req() req:AdminRequest,@Body() body:unknown){return this.studio.save(req.user,body);}
 @Patch('provider') @Header('Cache-Control','private, no-store') async saveProvider(@Req() req:AdminRequest,@Body() body:unknown){await this.provider.save(req.user,body);return this.studio.overview();}
 @Post('provider/verify') @Header('Cache-Control','private, no-store') async verifyProvider(@Req() req:AdminRequest,@Body() body:unknown){await this.provider.verify(req.user,body);return this.studio.overview();}
 @Post('plan') @Header('Cache-Control','private, no-store') plan(@Req() req:AdminRequest,@Body() body:unknown){return this.studio.plan(req.user,body);}
 @Post('jobs/:id/approve') @Header('Cache-Control','private, no-store') approve(@Req() req:AdminRequest,@Param('id') id:string,@Body() body:unknown){return this.studio.approve(req.user,id,body);}
 @Post('jobs/:id/cancel') @Header('Cache-Control','private, no-store') cancel(@Req() req:AdminRequest,@Param('id') id:string,@Body() body:unknown){return this.studio.cancel(req.user,id,body);}
 @Post('jobs/:id/retry') @Header('Cache-Control','private, no-store') retry(@Req() req:AdminRequest,@Param('id') id:string,@Body() body:unknown){return this.studio.retry(req.user,id,body);}
}
