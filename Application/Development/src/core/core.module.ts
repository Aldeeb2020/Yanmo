import { Global, Module, type DynamicModule } from '@nestjs/common';
import { Store } from '../../yanmu/db/store.mjs';
import { FileStorage } from '../../yanmu/files/storage.mjs';
import { Accounts } from '../../yanmu/features/accounts/service.mjs';
import { Assets } from '../../yanmu/features/assets/service.mjs';
import { CompanyDocuments } from '../../yanmu/features/documents/company.mjs';
import { AccountsModule } from '../modules/users/users.module.ts';
import { AssetsDataModule } from '../modules/assets/assets.module.ts';
import { DocumentsDataModule } from '../modules/documents/documents.module.ts';
import { RequestGateway } from './request-gateway.ts';
import { initializeRuntime, Runtime, type RuntimeOptions } from './runtime.ts';

@Global()
@Module({
  imports: [AccountsModule, AssetsDataModule, DocumentsDataModule],
  exports: [Runtime, RequestGateway],
})
export class CoreModule {
  static register(options: RuntimeOptions): DynamicModule {
    return {
      module: CoreModule,
      providers: [
        {
          provide: Runtime,
          inject: [Store, FileStorage, Accounts, Assets, CompanyDocuments],
          useFactory: (...dependencies: Tail<Parameters<typeof initializeRuntime>>) => initializeRuntime(options, ...dependencies),
        },
        RequestGateway,
      ],
    };
  }
}

type Tail<T extends unknown[]> = T extends [unknown, ...infer Rest] ? Rest : never;
