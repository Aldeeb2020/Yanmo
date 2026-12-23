import { All, Controller, Inject, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Store } from '../../../yanmu/db/store.mjs';
import { FileStorage } from '../../../yanmu/files/storage.mjs';
import { Assets } from '../../../yanmu/features/assets/service.mjs';
import { CompanyDocuments } from '../../../yanmu/features/documents/company.mjs';
import { RecordDocuments } from '../../../yanmu/features/documents/records.mjs';
import { DocumentVersions } from '../../../yanmu/features/documents/versions.mjs';
import {
  companyDocumentRoute, recordDocumentRoute, versionRoute,
  routeCompanyDocuments, routeRecordDocuments, routeDocumentVersions,
} from '../../../yanmu/http/routes/documents.mjs';
import { RequestGateway, routeNotFound } from '../../core/request-gateway.ts';
import { AssetsDataModule } from '../assets/assets.module.ts';

@Module({
  providers: [
    {
      provide: CompanyDocuments, inject: [Store, FileStorage],
      useFactory: (store: InstanceType<typeof Store>, files: InstanceType<typeof FileStorage>) => new CompanyDocuments(store, files),
    },
    {
      provide: RecordDocuments, inject: [Store, FileStorage],
      useFactory: (store: InstanceType<typeof Store>, files: InstanceType<typeof FileStorage>) => new RecordDocuments(store, files),
    },
  ],
  exports: [CompanyDocuments, RecordDocuments],
})
export class DocumentsDataModule {}

@Controller('api')
class DocumentsController {
  constructor(
    private readonly gateway: RequestGateway,
    @Inject(CompanyDocuments) private readonly companies: InstanceType<typeof CompanyDocuments>,
    @Inject(RecordDocuments) private readonly records: InstanceType<typeof RecordDocuments>,
    @Inject(DocumentVersions) private readonly versions: InstanceType<typeof DocumentVersions>,
  ) {}

  @All([
    'owners/:id/documents', 'owners/:id/documents/*rest',
    'cars/:id/documents', 'cars/:id/documents/*rest',
    'people/:id/documents', 'people/:id/documents/*rest',
    'assets/:id/documents/:documentId/versions', 'assets/:id/documents/:documentId/versions/*rest',
  ])
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ path, user, permissions, refreshUser }) => {
      const version = versionRoute.exec(path);
      if (version) return routeDocumentVersions(req, res, version, this.versions, permissions, refreshUser);
      const company = companyDocumentRoute.exec(path);
      if (company) return routeCompanyDocuments(req, res, company, this.companies, user, permissions, refreshUser);
      const record = recordDocumentRoute.exec(path);
      if (record) return routeRecordDocuments(req, res, record, this.records, user, permissions, refreshUser);
      return routeNotFound();
    });
  }
}

@Module({
  imports: [DocumentsDataModule, AssetsDataModule],
  controllers: [DocumentsController],
  providers: [{
    provide: DocumentVersions, inject: [Store, FileStorage, Assets, CompanyDocuments, RecordDocuments],
    useFactory: (
      store: InstanceType<typeof Store>, files: InstanceType<typeof FileStorage>, assets: InstanceType<typeof Assets>,
      companies: InstanceType<typeof CompanyDocuments>, records: InstanceType<typeof RecordDocuments>,
    ) => new DocumentVersions(store, files, (kind, recordId, documentId, actor, changed) => {
      if (kind === 'assets') assets.audit('update', 'asset_documents', documentId, recordId, actor, changed);
      else if (kind === 'owners') companies.audit(documentId, recordId, actor, 'update', changed);
      else records.audit(kind, recordId, documentId, actor, 'update', changed);
    }),
  }],
})
export class DocumentsModule {}
