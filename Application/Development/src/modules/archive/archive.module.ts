import { All, Controller, Inject, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Store } from '../../../yanmu/db/store.mjs';
import { Archive } from '../../../yanmu/features/archive/service.mjs';
import { routeArchive } from '../../../yanmu/http/routes/archive.mjs';
import { RequestGateway } from '../../core/request-gateway.ts';

@Controller('api')
class ArchiveController {
  constructor(private readonly gateway: RequestGateway, @Inject(Archive) private readonly service: InstanceType<typeof Archive>) {}

  @All(['archive', 'archive/*rest'])
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ url, permissions, refreshUser }) => {
      return routeArchive(req, res, url, this.service, permissions, refreshUser);
    });
  }
}

@Module({
  controllers: [ArchiveController],
  providers: [{
    provide: Archive, inject: [Store],
    useFactory: (store: InstanceType<typeof Store>) =>
      new Archive(store),
  }],
})
export class ArchiveModule {}
