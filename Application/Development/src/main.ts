import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { Server } from 'node:http';
import { AppModule } from './app.module.ts';
import { dataRoot, production } from './config.ts';
import { Runtime } from './core/runtime.ts';
import { openDatabase } from './database/database.module.ts';
import { selectLanInterface } from './lan.ts';

type Options = {
  demo?: boolean;
  dbPath?: string;
  lanHost?: string;
  tls?: { key: Buffer; cert: Buffer };
  mirrorDir?: string;
};

export async function build(options: Options = {}) {
  const demo = options.demo === true;
  if ((options.lanHost || options.tls || options.mirrorDir) && (!production || demo)) throw Error('Staging must remain local');
  const binding = options.lanHost ? selectLanInterface(options.lanHost) : { host: '127.0.0.1' };
  const dbPath = demo ? options.dbPath ?? '' : dataRoot;
  const db = openDatabase(demo, dbPath);
  try {
    const app = await NestFactory.create(AppModule.register(db, {
      ...binding, dbPath, demo, staging: !demo && !production, secureCookie: !!options.tls, mirrorDir: options.mirrorDir,
    }), { httpsOptions: options.tls, bodyParser: false, logger: false, abortOnError: false });
    app.getHttpAdapter().getInstance().disable('x-powered-by');
    const http: Server = app.getHttpServer();
    http.requestTimeout = 60000;
    http.headersTimeout = 10000;
    await app.init();
    return { app, http, host: binding.host, runtime: app.get(Runtime) };
  } catch (error) {
    if (db.isOpen) db.close();
    throw error;
  }
}

