import { All, Controller, Inject, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Store } from '../../../yanmu/db/store.mjs';
import { Accounts } from '../../../yanmu/features/accounts/service.mjs';
import { Trash } from '../../../yanmu/features/trash/service.mjs';
import { routeUsers, userRoute } from '../../../yanmu/http/routes/users.mjs';
import { RequestGateway, routeNotFound } from '../../core/request-gateway.ts';

@Module({
  providers: [{
    provide: Accounts, inject: [Store, Trash],
    useFactory: (store: InstanceType<typeof Store>, trash: InstanceType<typeof Trash>) => {
      const accounts = new Accounts(store.db);
      accounts.trash = trash;
      return accounts;
    },
  }],
  exports: [Accounts],
})
export class AccountsModule {}

@Controller('api')
class UsersController {
  constructor(private readonly gateway: RequestGateway, @Inject(Accounts) private readonly accounts: InstanceType<typeof Accounts>) {}

  @All(['users', 'users/*rest'])
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ path, user, permissions }) => {
      const match = userRoute.exec(path);
      if (!match) return routeNotFound();
      return routeUsers(req, res, match[1], this.accounts, user, permissions);
    });
  }
}

@Module({ imports: [AccountsModule], controllers: [UsersController] })
export class UsersModule {}
