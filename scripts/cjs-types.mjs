// CommonJS consumers need their own declarations: TypeScript reads .d.ts as ES modules here.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const lib = new URL('../lib/', import.meta.url);
for (const name of readdirSync(lib).filter((file) => file.endsWith('.d.ts'))) {
  const source = readFileSync(new URL(name, lib), 'utf8');
  writeFileSync(new URL(name.replace(/\.d\.ts$/, '.d.cts'), lib), source.replace(/(from '\.\/[\w-]+)\.js'/g, "$1.cjs'"));
}
