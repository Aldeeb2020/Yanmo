import { All, Controller, Inject, Injectable, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Store } from '../../../yanmu/db/store.mjs';
import { Accounts } from '../../../yanmu/features/accounts/service.mjs';
import { archiveAudit } from '../../../yanmu/features/archive/service.mjs';
import { Assets } from '../../../yanmu/features/assets/service.mjs';
import { Attendance } from '../../../yanmu/features/attendance/service.mjs';
import { visibleLegacy } from '../../../yanmu/features/audit/catalog.mjs';
import { CompanyDocuments } from '../../../yanmu/features/documents/company.mjs';
import { RecordDocuments } from '../../../yanmu/features/documents/records.mjs';
import { routeAudit } from '../../../yanmu/http/routes/audit.mjs';
import { json } from '../../../yanmu/http/transport.mjs';
import { RequestGateway, routeNotFound } from '../../core/request-gateway.ts';
import { AssetsDataModule } from '../assets/assets.module.ts';
import { AttendanceModule } from '../attendance/attendance.module.ts';
import { DocumentsDataModule } from '../documents/documents.module.ts';
import { AccountsModule } from '../users/users.module.ts';

@Injectable()
class AuditHistory {
  constructor(
    @Inject(Store) private readonly store: InstanceType<typeof Store>,
    @Inject(Accounts) private readonly accounts: InstanceType<typeof Accounts>,
    @Inject(Assets) private readonly assets: InstanceType<typeof Assets>,
    @Inject(Attendance) private readonly attendance: InstanceType<typeof Attendance>,
    @Inject(CompanyDocuments) private readonly companyDocuments: InstanceType<typeof CompanyDocuments>,
    @Inject(RecordDocuments) private readonly recordDocuments: InstanceType<typeof RecordDocuments>,
  ) {}

  list(permissions: Set<string>) {
    const { store, assets, attendance, accounts, companyDocuments, recordDocuments } = this;
    const entries = [
      ...store.list_audit(permissions), ...assets.listAudit(permissions), ...companyDocuments.listAudit(permissions),
      ...recordDocuments.listAudit(permissions), ...accounts.listAudit(permissions), ...attendance.listAudit(permissions),
      ...archiveAudit(store.db, permissions),
    ];
    return entries.filter((entry) => visibleLegacy(entry, permissions))
      .sort((left, right) => right.occurred_at.localeCompare(left.occurred_at)).slice(0, 300);
  }
}

@Controller('api')
class AuditController {
  constructor(private readonly gateway: RequestGateway, private readonly history: AuditHistory,
    @Inject(Store) private readonly store: InstanceType<typeof Store>) {}

  @All(['audit', 'audit/*rest'])
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ path, url, permissions, refreshUser }) => {
      if (path === '/api/audit' && req.method === 'GET') return json(res, 200, this.history.list(permissions));
      if (path.startsWith('/api/audit/')) return routeAudit(req, res, url, this.store.db, permissions, refreshUser);
      return routeNotFound();
    });
  }
}

@Module({
  imports: [AccountsModule, AssetsDataModule, AttendanceModule, DocumentsDataModule],
  controllers: [AuditController],
  providers: [AuditHistory],
})
export class AuditModule {}
