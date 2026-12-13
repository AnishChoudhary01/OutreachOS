import { config } from 'dotenv';
import { join } from 'node:path';
import { parseEnvironment } from './schema.js';
import { repositoryRoot } from './root.js';

// Resolve from this module rather than the process working directory. Shell values win.
config({ path: join(repositoryRoot(import.meta.url), '.env'), quiet: true });
export const env = parseEnvironment(process.env);
