import { All, Controller, Inject, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Store } from '../../../yanmu/db/store.mjs';
import { RequestGateway, routeNotFound } from '../../core/request-gateway.ts';
import { json } from '../../../yanmu/http/transport.mjs';
import { Search } from '../../../yanmu/features/search/service.mjs';

@Controller('api')
class SearchController {
  constructor(private readonly gateway: RequestGateway, @Inject(Search) private readonly search: InstanceType<typeof Search>) {}

  @All('search')
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ path, url, permissions, user }) => {
      if (path !== '/api/search' || req.method !== 'GET') return routeNotFound();
      return json(res, 200, this.search.list(url.searchParams, permissions, user));
    });
  }
}

@Module({
  controllers: [SearchController],
  providers: [{ provide: Search, inject: [Store], useFactory: (store: InstanceType<typeof Store>) => new Search(store.db) }],
})
export class SearchModule {}
