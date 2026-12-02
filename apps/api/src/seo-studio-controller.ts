import {Body,Controller,Get,Header,Param,Patch,Post,Req,UseGuards} from '@nestjs/common';
import {AdminGuard,type Principal} from './auth';
import {SeoStudioService} from './seo-studio';
type AdminRequest={user:Principal};

@Controller('v1/admin/content/seo-studio')
@UseGuards(AdminGuard)
export class SeoStudioController {
 constructor(private readonly studio:SeoStudioService){}
 @Get() @Header('Cache-Control','private, no-store') overview(){return this.studio.overview();}
 @Patch('settings') @Header('Cache-Control','private, no-store') settings(@Req() req:AdminRequest,@Body() body:unknown){return this.studio.save(req.user,body);}
 @Post('plan') @Header('Cache-Control','private, no-store') plan(@Req() req:AdminRequest,@Body() body:unknown){return this.studio.plan(req.user,body);}
 @Post('jobs/:id/approve') @Header('Cache-Control','private, no-store') approve(@Req() req:AdminRequest,@Param('id') id:string,@Body() body:unknown){return this.studio.approve(req.user,id,body);}
 @Post('jobs/:id/cancel') @Header('Cache-Control','private, no-store') cancel(@Req() req:AdminRequest,@Param('id') id:string,@Body() body:unknown){return this.studio.cancel(req.user,id,body);}
 @Post('jobs/:id/retry') @Header('Cache-Control','private, no-store') retry(@Req() req:AdminRequest,@Param('id') id:string,@Body() body:unknown){return this.studio.retry(req.user,id,body);}
}
