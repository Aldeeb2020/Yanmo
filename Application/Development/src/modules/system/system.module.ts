import { All, Controller, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { RequestGateway, routeNotFound } from '../../core/request-gateway.ts';
import { routeSystem } from '../../../yanmu/http/routes/system.mjs';
import { Runtime } from '../../core/runtime.ts';

@Controller('api')
class SystemController {
  constructor(private readonly gateway: RequestGateway, private readonly runtime: Runtime) {}

  @All(['system', 'system/*rest'])
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ path, token, permissions, refreshUser }) => {
      if (path !== '/api/system' && !path.startsWith('/api/system/')) return routeNotFound();
      return routeSystem(req, res, path, this.runtime.system, token, permissions, refreshUser);
    }, true);
  }
}

@Module({ controllers: [SystemController] })
export class SystemModule {}
