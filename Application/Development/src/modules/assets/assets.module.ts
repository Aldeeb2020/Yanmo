import { All, Controller, Inject, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Store } from '../../../yanmu/db/store.mjs';
import { Assets } from '../../../yanmu/features/assets/service.mjs';
import { FileStorage } from '../../../yanmu/files/storage.mjs';
import { routeAssets } from '../../../yanmu/http/routes/assets.mjs';
import { RequestGateway, routeNotFound } from '../../core/request-gateway.ts';

@Module({
  providers: [{
    provide: Assets, inject: [Store, FileStorage],
    useFactory: (store: InstanceType<typeof Store>, files: InstanceType<typeof FileStorage>) => new Assets(store, files),
  }],
  exports: [Assets],
})
export class AssetsDataModule {}

@Controller('api')
class AssetsController {
  constructor(private readonly gateway: RequestGateway, @Inject(Assets) private readonly assets: InstanceType<typeof Assets>) {}

  @All(['assets', 'assets/*rest'])
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ path, url, permissions, refreshUser }) => {
      if (path !== '/api/assets' && !path.startsWith('/api/assets/')) return routeNotFound();
      return routeAssets(req, res, path, url, this.assets, permissions, refreshUser);
    });
  }
}

@Module({ imports: [AssetsDataModule], controllers: [AssetsController] })
export class AssetsModule {}
