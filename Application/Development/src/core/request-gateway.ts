import { Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { createLoginHandler, deviceName, logout, sessionCookie } from '../../yanmu/http/session.mjs';
import { serveStatic } from '../../yanmu/http/static.mjs';
import { json } from '../../yanmu/http/transport.mjs';
import { DomainError } from '../../yanmu/shared/domain.mjs';
import { privateIpv4 } from '../lan.ts';
import { Runtime } from './runtime.ts';

type Session = ReturnType<Runtime['accounts']['session']>;

export type RequestContext = {
  url: URL;
  path: string;
  token: string | undefined;
  user: Session['user'];
  permissions: Set<string>;
  refreshUser: () => Session['user'];
};

export function routeNotFound(): never {
  throw new DomainError('المسار غير موجود.', 404);
}

@Injectable()
export class RequestGateway {
  private readonly login: ReturnType<typeof createLoginHandler>;

  constructor(private readonly runtime: Runtime) {
    this.login = createLoginHandler(runtime.accounts, runtime.options);
  }

  async run(req: Request, res: Response, handle: (context: RequestContext) => unknown, systemRoute = false) {
    const { audit, system, options } = this.runtime;
    try {
      const port = req.socket.localPort;
      const peer = req.socket.remoteAddress?.replace(/^::ffff:/i, '');
      if (options.subnet && (!peer || !privateIpv4(peer) || !options.subnet.check(peer))) {
        throw new DomainError('الاتصال متاح للشبكة المحلية فقط.', 403);
      }
      if (![ `localhost:${port}`, `127.0.0.1:${port}`, `${options.host}:${port}` ].includes(req.headers.host || '')) {
        throw new DomainError('عنوان الطلب غير معتمد.', 400);
      }
      if (!req.originalUrl.startsWith('/') || req.originalUrl.startsWith('//') || req.originalUrl.includes('\\')) {
        throw new DomainError('مسار غير صالح', 400);
      }
      const url = new URL(req.originalUrl, 'http://localhost');
      const path = url.pathname;
      if (!path.startsWith('/api/')) return serveStatic(req, res, path);
      const writing = req.method !== 'GET' && !path.startsWith('/api/system/') && !['/api/login', '/api/logout'].includes(path);
      if (writing) system.writers++;
      try {
        return await audit.request(req, url, deviceName(req.headers['user-agent']), () => {
          return this.handle(req, res, url, handle, systemRoute);
        });
      } finally {
        if (writing) system.writers--;
      }
    } catch (error: any) {
      if (res.headersSent || res.destroyed) return;
      if (error instanceof DomainError) return json(res, error.status, { message: error.message, fields: error.fields || {} });
      console.error('Yanmo V2', error.code || error.name, error.stack?.split('\n').slice(1, 4).join('\n'));
      return json(res, 500, { message: 'تعذّر إتمام الطلب.' });
    }
  }

  private handle(req: Request, res: Response, url: URL, dispatch: (context: RequestContext) => unknown, systemRoute: boolean) {
    const { accounts, audit, options: { demo, secureCookie }, store, system } = this.runtime;
    const { method } = req;
    const path = url.pathname;
    if (path === '/api/health' && method === 'GET') {
      const ok = store.db.prepare('SELECT 1 AS ok').get().ok === 1;
      return json(res, ok ? 200 : 503, demo ? { ok } : { ok, storage: 'windows-pg19' });
    }
    const origin = (secureCookie ? 'https://' : 'http://') + req.headers.host;
    if (method !== 'GET' && ((req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site')) {
      throw new DomainError('مصدر الطلب غير معتمد.', 403);
    }
    const token = sessionCookie(req);
    if (path === '/api/login' && method === 'POST') return this.login(req, res, token);
    if (path === '/api/config' && method === 'GET') {
      return json(res, 200, { demo, reminders: true, system: true, audit: true, staging: system.mode === 'staging' });
    }
    const { user, csrf } = accounts.session(token);
    audit.context().user = user;
    const permissions = new Set<string>(user.permissions);
    if (method !== 'GET' && req.headers['x-csrf-token'] !== csrf) {
      throw new DomainError('تعذّر التحقق من الطلب. حدّث الصفحة وحاول مرة أخرى.', 403);
    }
    if (path === '/api/me' && method === 'GET') return json(res, 200, { user, csrf, demo });
    if (path === '/api/logout' && method === 'POST') return logout(res, accounts, token, secureCookie, user);

    const checkMaintenance = () => {
      if (system.maintenance()) throw new DomainError('النظام في وضع الصيانة مؤقتًا. احفظ ما كتبته وأعد المحاولة بعد انتهاء الصيانة.', 503);
    };
    const bypassMaintenance = systemRoute && (path === '/api/system' || path.startsWith('/api/system/'));
    if (!bypassMaintenance) checkMaintenance();
    const refreshUser = () => {
      if (!bypassMaintenance) checkMaintenance();
      return accounts.session(token).user;
    };
    return dispatch({ url, path, token, user, permissions, refreshUser });
  }
}
