import { All, Controller, Inject, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Store } from '../../../yanmu/db/store.mjs';
import { recordRoute, routeOptions, routeRecords } from '../../../yanmu/http/routes/records.mjs';
import { RequestGateway, routeNotFound } from '../../core/request-gateway.ts';

@Controller('api')
class RecordsController {
  constructor(private readonly gateway: RequestGateway, @Inject(Store) private readonly store: InstanceType<typeof Store>) {}

  @All(['cars', 'cars/*rest', 'people', 'people/*rest', 'owners', 'owners/*rest', 'options'])
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ path, url, user, permissions, refreshUser }) => {
      if (path === '/api/options' && req.method === 'GET') return routeOptions(res, this.store, permissions);
      const record = recordRoute.exec(path);
      if (!record) return routeNotFound();
      return routeRecords(req, res, url, record, this.store, user, permissions, refreshUser);
    });
  }
}

@Module({ controllers: [RecordsController] })
export class RecordsModule {}
