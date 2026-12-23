import { All, Controller, Inject, Injectable, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Store } from '../../../yanmu/db/store.mjs';
import { Assets } from '../../../yanmu/features/assets/service.mjs';
import { CompanyDocuments } from '../../../yanmu/features/documents/company.mjs';
import { RecordDocuments } from '../../../yanmu/features/documents/records.mjs';
import { Settings } from '../../../yanmu/features/settings/service.mjs';
import { upcoming } from '../../../yanmu/http/routes/reminders.mjs';
import { json } from '../../../yanmu/http/transport.mjs';
import { RequestGateway, routeNotFound } from '../../core/request-gateway.ts';
import { AssetsDataModule } from '../assets/assets.module.ts';
import { DocumentsDataModule } from '../documents/documents.module.ts';
import { SettingsModule } from '../settings/settings.module.ts';

@Injectable()
export class DashboardService {
  constructor(
    @Inject(Store) private readonly store: InstanceType<typeof Store>,
    @Inject(Settings) private readonly settings: InstanceType<typeof Settings>,
    @Inject(Assets) private readonly assets: InstanceType<typeof Assets>,
    @Inject(CompanyDocuments) private readonly companyDocuments: InstanceType<typeof CompanyDocuments>,
    @Inject(RecordDocuments) private readonly recordDocuments: InstanceType<typeof RecordDocuments>,
  ) {}

  forPermissions(permissions: Set<string>) {
    const { store, settings, assets, companyDocuments, recordDocuments } = this;
    const { sources } = settings.followUp();
    const dashboard = store.dashboard(permissions, sources);
    function addItems(key, items) {
      dashboard.counts.alerts += items.length;
      dashboard.groups.push({ key, items });
    }
    if (permissions.has('assets:view')) {
      const { count, items } = assets.alerts(permissions, { includeItems: sources.assets });
      Object.assign(dashboard.counts, {assets: count});
      if (sources.assets) addItems('assets', items);
    }
    if (sources.company_documents && permissions.has('owners:view') && permissions.has('company_docs:view')) {
      addItems('company_documents', companyDocuments.alerts(permissions));
    }
    if (sources.car_documents && permissions.has('cars:view') && permissions.has('record_docs:view')) {
      addItems('car_documents', recordDocuments.alerts('cars', permissions));
    }
    if (sources.people_documents && permissions.has('people:view') && permissions.has('record_docs:view') && permissions.has('sensitive:view')) {
      addItems('people_documents', recordDocuments.alerts('people', permissions));
    }
    return dashboard;
  }
}

@Controller('api')
class DashboardController {
  constructor(private readonly gateway: RequestGateway, private readonly dashboard: DashboardService,
    @Inject(Store) private readonly store: InstanceType<typeof Store>) {}

  @All('dashboard')
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ path, user, permissions }) => {
      if (path !== '/api/dashboard' || req.method !== 'GET') return routeNotFound();
      const dashboard = this.dashboard.forPermissions(permissions);
      const reminders = upcoming(this.store.db, user.id);
      return json(res, 200, reminders.length ? { ...dashboard, reminders } : dashboard);
    });
  }
}

@Module({
  imports: [AssetsDataModule, DocumentsDataModule, SettingsModule],
  providers: [DashboardService],
  controllers: [DashboardController],
  exports: [DashboardService],
})
export class DashboardModule {}
