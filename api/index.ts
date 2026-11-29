import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';

if (typeof (globalThis as Record<string, unknown>).require === 'undefined') {
  (globalThis as Record<string, unknown>).require = createRequire(import.meta.url);
}

let cachedApp: ReturnType<typeof import('../server')['createApiApp']> | null = null;

async function getApp() {
  if (!cachedApp) {
    const { createApiApp } = await import('../server');
    cachedApp = createApiApp();
  }
  return cachedApp;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    const parsed = new URL(req.url, 'http://localhost');
    const vpath = parsed.searchParams.get('__vpath');
    if (vpath && vpath.startsWith('/')) {
      parsed.searchParams.delete('__vpath');
      const qs = parsed.searchParams.toString();
      req.url = qs ? `${vpath}?${qs}` : vpath;
    }
  }
  const app = await getApp();
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
