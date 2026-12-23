import { All, Controller, Inject, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Store } from '../../../yanmu/db/store.mjs';
import { Utilities } from '../../../yanmu/features/utilities/service.mjs';
import { routeUtilities } from '../../../yanmu/http/routes/utilities.mjs';
import { RequestGateway } from '../../core/request-gateway.ts';

@Controller('api')
class UtilitiesController {
  constructor(private readonly gateway: RequestGateway, @Inject(Utilities) private readonly service: InstanceType<typeof Utilities>) {}

  @All(['utilities', 'utilities/*rest'])
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ path, url, permissions, refreshUser }) => {
      return routeUtilities(req, res, path, url, this.service, permissions, refreshUser);
    });
  }
}

@Module({
  controllers: [UtilitiesController],
  providers: [{
    provide: Utilities, inject: [Store],
    useFactory: (store: InstanceType<typeof Store>) =>
      new Utilities(store),
  }],
})
export class UtilitiesModule {}
