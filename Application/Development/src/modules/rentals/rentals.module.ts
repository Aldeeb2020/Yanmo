import { All, Controller, Inject, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Store } from '../../../yanmu/db/store.mjs';
import { Rentals } from '../../../yanmu/features/rentals/service.mjs';
import { routeRentals } from '../../../yanmu/http/routes/rentals.mjs';
import { RequestGateway } from '../../core/request-gateway.ts';

@Controller('api')
class RentalsController {
  constructor(private readonly gateway: RequestGateway, @Inject(Rentals) private readonly service: InstanceType<typeof Rentals>) {}

  @All(['rentals', 'rentals/*rest'])
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ url, permissions, refreshUser }) => {
      return routeRentals(req, res, url, this.service, permissions, refreshUser);
    });
  }
}

@Module({
  controllers: [RentalsController],
  providers: [{
    provide: Rentals, inject: [Store],
    useFactory: (store: InstanceType<typeof Store>) =>
      new Rentals(store),
  }],
})
export class RentalsModule {}
