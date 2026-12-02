import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
const output = new URL('../dist/', import.meta.url);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const name of ['index.html', 'src', 'assets', 'vendor', '.nojekyll']) {
  await cp(new URL('../' + name, import.meta.url), new URL(name, output), { recursive: true });
}
await writeFile(new URL('404.html', output), 'Reality Error could not find this page.');
console.log('Static GitHub Pages build ready in dist/');
