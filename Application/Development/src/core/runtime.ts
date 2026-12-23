import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { BlockList } from 'node:net';
import { VIEWER_PERMISSIONS, type Accounts } from '../../yanmu/features/accounts/service.mjs';
import type { Assets } from '../../yanmu/features/assets/service.mjs';
import { Audit } from '../../yanmu/features/audit/service.mjs';
import type { CompanyDocuments } from '../../yanmu/features/documents/company.mjs';
import { Operations } from '../../yanmu/features/system/service.mjs';
import type { Store } from '../../yanmu/db/store.mjs';
import type { FileStorage } from '../../yanmu/files/storage.mjs';

export type RuntimeOptions = {
  demo: boolean;
  dbPath: string;
  staging: boolean;
  host: string;
  subnet?: BlockList;
  secureCookie: boolean;
  mirrorDir?: string;
};

export class Runtime implements OnModuleInit, OnModuleDestroy {
  constructor(
    readonly store: InstanceType<typeof Store>,
    readonly accounts: InstanceType<typeof Accounts>,
    readonly audit: InstanceType<typeof Audit>,
    readonly system: InstanceType<typeof Operations>,
    readonly options: RuntimeOptions,
  ) {}

  onModuleInit() { this.system.start(); }
  onModuleDestroy() { return this.system.stop(); }
}

export async function initializeRuntime(
  options: RuntimeOptions,
  store: InstanceType<typeof Store>,
  files: InstanceType<typeof FileStorage>,
  accounts: InstanceType<typeof Accounts>,
  assets: InstanceType<typeof Assets>,
  companyDocuments: InstanceType<typeof CompanyDocuments>,
) {
  const { demo, subnet } = options;
  if (subnet && (demo || !accounts.list().some(({ active, permissions }) => active && permissions.includes('users:admin')))) {
    throw new Error('تشغيل الشبكة يتطلب قاعدة فعلية وحساب مدير مفعّل.');
  }
  files.prepare();
  if (demo) {
    store.seed();
    assets.seed();
    companyDocuments.seed();
    if (!store.db.prepare("SELECT 1 FROM app_metadata WHERE key = 'seed_demo_accounts'").get()) {
      await accounts.createInitial('admin', 'مدير النظام', 'demo-admin', undefined, true);
      await accounts.createInitial('viewer', 'مستخدم العرض', 'demo-viewer', VIEWER_PERMISSIONS, true);
      store.db.prepare("INSERT INTO app_metadata VALUES ('seed_demo_accounts', '1') ON CONFLICT DO NOTHING").run();
    }
  }
  const audit = new Audit(store);
  store.auditLog = audit;
  accounts.auditLog = audit;
  const system = new Operations(store, { ...options, upgrade: null });
  return new Runtime(store, accounts, audit, system, options);
}
