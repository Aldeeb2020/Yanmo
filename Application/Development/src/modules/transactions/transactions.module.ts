import { All, Controller, Inject, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Store } from '../../../yanmu/db/store.mjs';
import { FileStorage } from '../../../yanmu/files/storage.mjs';
import { CaseFiles } from '../../../yanmu/features/cases/files.mjs';
import { Cases } from '../../../yanmu/features/cases/service.mjs';
import { routeCases } from '../../../yanmu/http/routes/cases.mjs';
import { RequestGateway } from '../../core/request-gateway.ts';

@Controller('api')
class TransactionsController {
  constructor(private readonly gateway: RequestGateway, @Inject(Cases) private readonly service: InstanceType<typeof Cases>) {}

  @All(['cases', 'cases/*rest'])
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ path, url, user, permissions, refreshUser }) => {
      return routeCases(req, res, path, url, this.service, user, permissions, refreshUser);
    });
  }
}

@Module({
  controllers: [TransactionsController],
  providers: [{
    provide: Cases, inject: [Store, FileStorage],
    useFactory: (store: InstanceType<typeof Store>, files: InstanceType<typeof FileStorage>) =>
      new Cases(store, new CaseFiles(store, files)),
  }],
})
export class TransactionsModule {}
