import { All, Controller, Inject, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Store } from '../../../yanmu/db/store.mjs';
import { RequestGateway, routeNotFound } from '../../core/request-gateway.ts';
import { routeReminders } from '../../../yanmu/http/routes/reminders.mjs';

@Controller('api')
class RemindersController {
  constructor(private readonly gateway: RequestGateway, @Inject(Store) private readonly store: InstanceType<typeof Store>) {}

  @All(['reminders', 'reminders/*rest'])
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ path, user, refreshUser }) => {
      if (path !== '/api/reminders' && !path.startsWith('/api/reminders/')) return routeNotFound();
      return routeReminders(req, res, path, this.store, user, refreshUser);
    });
  }
}

@Module({ controllers: [RemindersController] })
export class RemindersModule {}
