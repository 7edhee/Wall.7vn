import { createApiApp } from './_app.js';

let cachedApp = null;

function getApp() {
  if (!cachedApp) {
    cachedApp = createApiApp();
  }
  return cachedApp;
}

export default async function handler(req, res) {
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

    const app = getApp();
    await new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      res.once('finish', done);
      res.once('close', done);
      app(req, res);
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
