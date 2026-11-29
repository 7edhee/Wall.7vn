import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';

if (
  typeof (globalThis as Record<string, unknown>).require === 'undefined' &&
  typeof import.meta?.url === 'string'
) {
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
  try {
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
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      res.once('finish', done);
      res.once('close', done);
      app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
    });
  } catch (err) {
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          error: err instanceof Error ? err.message : 'Serverless handler error.',
        })
      );
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}
