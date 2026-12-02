import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Keep the root command aligned with the Functions runner: build callables,
// start all three required emulators and run both app/backend emulator suites.
// The child runner checks for Java 21 and never downloads or installs a JDK.
const result = spawnSync(process.execPath, [path.join(root, 'functions/scripts/run-emulators.mjs')], {
  cwd: root, stdio: 'inherit',
  env: { ...process.env },
});
process.exit(result.status ?? 1);
