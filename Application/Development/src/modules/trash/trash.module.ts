import { All, Controller, Inject, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { RequestGateway, routeNotFound } from '../../core/request-gateway.ts';
import { json } from '../../../yanmu/http/transport.mjs';
import { Trash } from '../../../yanmu/features/trash/service.mjs';

@Controller('api')
class TrashController {
  constructor(private readonly gateway: RequestGateway, @Inject(Trash) private readonly trash: InstanceType<typeof Trash>) {}

  @All(['trash', 'trash/*rest'])
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ path, permissions, user }) => {
      if (path === '/api/trash' && req.method === 'GET') return json(res, 200, this.trash.list(permissions));
      const match = /^\/api\/trash\/([a-fA-F0-9-]{36})\/restore$/.exec(path);
      if (match && req.method === 'POST') return json(res, 200, this.trash.restore(match[1], permissions, user.login));
      return routeNotFound();
    });
  }
}

@Module({ controllers: [TrashController] })
export class TrashModule {}
