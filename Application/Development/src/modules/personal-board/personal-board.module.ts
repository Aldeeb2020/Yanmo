import { All, Controller, Inject, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Store } from '../../../yanmu/db/store.mjs';
import { PersonalBoard } from '../../../yanmu/features/personal-board/service.mjs';
import { routePersonalBoard } from '../../../yanmu/http/routes/personal-board.mjs';
import { RequestGateway, routeNotFound } from '../../core/request-gateway.ts';

@Controller('api')
class PersonalBoardController {
  constructor(private readonly gateway: RequestGateway, @Inject(PersonalBoard) private readonly service: InstanceType<typeof PersonalBoard>) {}

  @All(['personal-board', 'personal-board/*rest'])
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ path, user, refreshUser }) => {
      if (path !== '/api/personal-board' && !path.startsWith('/api/personal-board/')) return routeNotFound();
      return routePersonalBoard(req, res, path, this.service, user, refreshUser);
    });
  }
}

@Module({
  controllers: [PersonalBoardController],
  providers: [{
    provide: PersonalBoard, inject: [Store],
    useFactory: (store: InstanceType<typeof Store>) =>
      new PersonalBoard(store),
  }],
})
export class PersonalBoardModule {}
