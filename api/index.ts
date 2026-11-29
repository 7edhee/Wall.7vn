import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../server';

const app = createApiApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    const parsed = new URL(req.url, 'http://localhost');
    const vpath = parsed.searchParams.get('__vpath');
    if (vpath && vpath.startsWith('/')) {
      parsed.searchParams.delete('__vpath');
      const qs = parsed.searchParams.toString();
      req.url = qs ? `${vpath}?${qs}` : vpath;
    }
  }
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
