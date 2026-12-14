import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const walk = (directory) => readdirSync(directory).flatMap((name) => {
  const path = `${directory}/${name}`;
  return statSync(path).isDirectory() ? name === 'dist' ? [] : walk(path) : [path];
});
const problems = [];
let links = 0; let imports = 0; let scriptPaths = 0;
for (const file of ['README.md', ...walk('docs')]) {
  if (!file.endsWith('.md')) continue;
  const source = readFileSync(file, 'utf8');
  for (const match of source.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)) {
    const target = match[1].trim().replace(/^<|>$/g, '').split('#')[0];
    if (!target || /^[a-z]+:/i.test(target)) continue;
    links++;
    if (!existsSync(resolve(dirname(file), decodeURIComponent(target)))) problems.push(`${file}: missing link ${target}`);
  }
}
for (const file of [...walk('apps'), ...walk('scripts')].filter((path) => /\.(ts|tsx|mjs)$/.test(path))) {
  const source = readFileSync(file, 'utf8');
  for (const match of source.matchAll(/(?:from\s*|import\s*\(\s*)['"](\.[^'"]+)['"]/g)) {
    imports++;
    const path = resolve(dirname(file), match[1]);
    const candidates = [path, `${path}.ts`, `${path}.tsx`, `${path}.js`, `${path}.mjs`, `${path}/index.ts`, `${path}/index.tsx`, path.replace(/\.js$/, '.ts'), path.replace(/\.js$/, '.tsx')];
    if (!candidates.some(existsSync)) problems.push(`${file}: missing import ${match[1]}`);
  }
  for (const match of source.matchAll(/['"]((?:apps|scripts)\/[\w./-]+\.(?:ts|tsx|mjs|js))['"]/g)) {
    scriptPaths++;
    if (!existsSync(match[1])) problems.push(`${file}: missing script/fixture ${match[1]}`);
  }
}
const packageJson = JSON.parse(readFileSync('package.json', 'utf8'));
for (const command of Object.values(packageJson.scripts)) {
  for (const match of command.matchAll(/(?:apps|scripts)\/[\w./-]+\.(?:ts|tsx|mjs|js)(?=\s|$)/g)) {
    scriptPaths++;
    if (!existsSync(match[0])) problems.push(`package.json: missing script ${match[0]}`);
  }
}
if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
else console.log(`Repository references passed: ${links} local Markdown links, ${imports} relative imports, ${scriptPaths} script/fixture references.`);
