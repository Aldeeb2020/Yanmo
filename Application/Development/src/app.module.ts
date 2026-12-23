import { All, Controller, Module, Req, Res, type DynamicModule } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CoreModule } from './core/core.module.ts';
import { RequestGateway, routeNotFound } from './core/request-gateway.ts';
import type { RuntimeOptions } from './core/runtime.ts';
import { DatabaseModule } from './database/database.module.ts';
import { ArchiveModule } from './modules/archive/archive.module.ts';
import { AssetsModule } from './modules/assets/assets.module.ts';
import { AttendanceModule } from './modules/attendance/attendance.module.ts';
import { AuditModule } from './modules/audit/audit.module.ts';
import { DashboardModule } from './modules/dashboard/dashboard.module.ts';
import { DocumentsModule } from './modules/documents/documents.module.ts';
import { PersonalBoardModule } from './modules/personal-board/personal-board.module.ts';
import { RecordsModule } from './modules/records/records.module.ts';
import { RemindersModule } from './modules/reminders/reminders.module.ts';
import { RentalsModule } from './modules/rentals/rentals.module.ts';
import { ReportsModule } from './modules/reports/reports.module.ts';
import { SearchModule } from './modules/search/search.module.ts';
import { SettingsModule } from './modules/settings/settings.module.ts';
import { SystemModule } from './modules/system/system.module.ts';
import { TransactionsModule } from './modules/transactions/transactions.module.ts';
import { TrashModule } from './modules/trash/trash.module.ts';
import { UsersModule } from './modules/users/users.module.ts';
import { UtilitiesModule } from './modules/utilities/utilities.module.ts';
import type { PgStore } from './store.ts';

@Controller()
class FrontendController {
  constructor(private readonly gateway: RequestGateway) {}

  @All('{*path}')
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, routeNotFound);
  }
}

// Nest registers controllers in module order. Keep this wildcard after API modules.
@Module({ controllers: [FrontendController] })
class FrontendModule {}

@Module({})
export class AppModule {
  static register(db: PgStore, options: RuntimeOptions): DynamicModule {
    return {
      module: AppModule,
      imports: [
        DatabaseModule.register(db, options.dbPath), CoreModule.register(options),
        AttendanceModule, DocumentsModule, AssetsModule, RecordsModule,
        ArchiveModule, TransactionsModule, RentalsModule, UtilitiesModule, RemindersModule,
        PersonalBoardModule, SettingsModule, DashboardModule, SearchModule,
        AuditModule, TrashModule, ReportsModule, SystemModule, UsersModule,
        FrontendModule,
      ],
    };
  }
}
