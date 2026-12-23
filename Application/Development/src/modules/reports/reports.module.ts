import { All, Controller, Inject, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Store } from '../../../yanmu/db/store.mjs';
import { Accounts } from '../../../yanmu/features/accounts/service.mjs';
import { Assets } from '../../../yanmu/features/assets/service.mjs';
import { Attendance } from '../../../yanmu/features/attendance/service.mjs';
import { CompanyDocuments } from '../../../yanmu/features/documents/company.mjs';
import { RecordDocuments } from '../../../yanmu/features/documents/records.mjs';
import { routeReport } from '../../../yanmu/http/routes/reports.mjs';
import { RequestGateway, routeNotFound } from '../../core/request-gateway.ts';
import { AssetsDataModule } from '../assets/assets.module.ts';
import { AttendanceModule } from '../attendance/attendance.module.ts';
import { DashboardModule, DashboardService } from '../dashboard/dashboard.module.ts';
import { DocumentsDataModule } from '../documents/documents.module.ts';
import { AccountsModule } from '../users/users.module.ts';

@Controller('api')
class ReportsController {
  constructor(
    private readonly gateway: RequestGateway,
    private readonly dashboard: DashboardService,
    @Inject(Store) private readonly store: InstanceType<typeof Store>,
    @Inject(Assets) private readonly assets: InstanceType<typeof Assets>,
    @Inject(Accounts) private readonly accounts: InstanceType<typeof Accounts>,
    @Inject(Attendance) private readonly attendance: InstanceType<typeof Attendance>,
    @Inject(CompanyDocuments) private readonly companyDocuments: InstanceType<typeof CompanyDocuments>,
    @Inject(RecordDocuments) private readonly recordDocuments: InstanceType<typeof RecordDocuments>,
  ) {}

  @All('reports/*rest')
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ path, url, permissions }) => {
      if (req.method !== 'GET' || !path.startsWith('/api/reports/')) return routeNotFound();
      const { store, assets, accounts, companyDocuments, recordDocuments, attendance } = this;
      return routeReport(res, url, {
        store, assets, accounts, companyDocuments, recordDocuments, attendance,
        dashboardFor: (allowed: Set<string>) => this.dashboard.forPermissions(allowed),
      }, permissions);
    });
  }
}

@Module({
  imports: [AccountsModule, AssetsDataModule, AttendanceModule, DashboardModule, DocumentsDataModule],
  controllers: [ReportsController],
})
export class ReportsModule {}
