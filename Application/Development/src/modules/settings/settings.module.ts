import { All, Controller, Inject, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Store } from '../../../yanmu/db/store.mjs';
import { RequestGateway, routeNotFound } from '../../core/request-gateway.ts';
import { Settings } from '../../../yanmu/features/settings/service.mjs';
import { routeSettings } from '../../../yanmu/http/routes/settings.mjs';

@Controller('api')
class SettingsController {
  constructor(private readonly gateway: RequestGateway, @Inject(Settings) private readonly settings: InstanceType<typeof Settings>) {}

  @All('settings')
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ path, permissions, refreshUser }) => {
      if (path !== '/api/settings') return routeNotFound();
      return routeSettings(req, res, this.settings, permissions, refreshUser);
    });
  }
}

@Module({
  controllers: [SettingsController],
  providers: [{ provide: Settings, inject: [Store], useFactory: (store: InstanceType<typeof Store>) => new Settings(store) }],
  exports: [Settings],
})
export class SettingsModule {}
