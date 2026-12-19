import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'reglens-e2e-'));
const python = process.env.REGLENS_PYTHON ?? 'python';
const backend = resolve('../backend');
const env = { ...process.env, PYTHONPATH: backend, DATABASE_URL: `sqlite:///${folder}/e2e.db`,
  ASSISTANT_DATABASE_URL: '', PUBLIC_ORIGIN: 'http://127.0.0.1:5173', COOKIE_SECURE: '0',
  ADMIN_EMAIL: 'admin@example.test', ADMIN_PASSWORD: 'browser test fixture password' };

for (const args of [['-m', 'alembic', '-c', join(backend, 'alembic.ini'), 'upgrade', 'head'],
  [join(backend, 'seed.py')], [join(backend, 'evaluate.py'), '--persist', '--output', join(folder, 'results.json')]]) {
  if (spawnSync(python, args, { env, stdio: 'inherit' }).status !== 0) {
    rmSync(folder, { recursive: true, force: true });
    process.exit(1);
  }
}
const server = spawn(python, ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', '8000'], { env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
server.on('exit', code => {
  rmSync(folder, { recursive: true, force: true });
  process.exit(code ?? 0);
});
