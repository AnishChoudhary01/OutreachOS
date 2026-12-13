import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Works from source and dist output, independently of the shell working directory. */
export function repositoryRoot(moduleUrl: string) {
  let directory = dirname(fileURLToPath(moduleUrl));
  while (true) {
    if (existsSync(join(directory, 'package.json')) && existsSync(join(directory, 'prisma', 'schema.prisma'))) return directory;
    const parent = dirname(directory);
    if (parent === directory) throw new Error('Cannot locate repository root; retain package.json and prisma/schema.prisma in the deployment');
    directory = parent;
  }
}
