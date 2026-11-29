import fs from 'node:fs';
import path from 'node:path';
import express, { NextFunction, Request, Response } from 'express';
import { createApiApp } from './api/_app.ts';

const PORT = Number(process.env.PORT) || 3000;
const WORKSPACE_ROOT = process.cwd();

export { createApiApp };

async function startServer(): Promise<void> {
  const app = createApiApp();

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(WORKSPACE_ROOT, 'dist');
    app.use(express.static(distDir));
    app.get(['/submit', '/submit.html'], (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'submit.html'));
    });
    app.get(['/faq', '/faq.html'], (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'faq.html'));
    });
    app.get(['/privacy', '/privacy.html'], (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'privacy.html'));
    });
    app.get(['/contact', '/contact.html'], (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'contact.html'));
    });
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const viteModule = 'vite';
    const { createServer: createViteServer } = await import(viteModule);
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    const devHtmlPages: Array<{ routes: string[]; file: string }> = [
      { routes: ['/submit', '/submit.html'], file: 'submit.html' },
      { routes: ['/faq', '/faq.html'], file: 'faq.html' },
      { routes: ['/privacy', '/privacy.html'], file: 'privacy.html' },
      { routes: ['/contact', '/contact.html'], file: 'contact.html' },
    ];
    for (const page of devHtmlPages) {
      app.get(page.routes, async (req: Request, res: Response, next: NextFunction) => {
        try {
          const templatePath = path.resolve(WORKSPACE_ROOT, page.file);
          const template = fs.readFileSync(templatePath, 'utf8');
          const html = await vite.transformIndexHtml(req.originalUrl, template);
          res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
        } catch (err) {
          next(err);
        }
      });
    }
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Wall.7vn server listening on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  void startServer();
}
