import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const frontendRoot = dirname(fileURLToPath(import.meta.url));

/** @type {import('tailwindcss').Config} */
export default { content: [resolve(frontendRoot, 'index.html'), resolve(frontendRoot, 'src/**/*.{ts,tsx}')], theme: { extend: { colors: { ink: '#172033', panel: '#ffffff', line: '#e5e9e7', muted: '#64748b', aqua: 'var(--color-primary)', violet: '#66758a' }, boxShadow: { glow: '0 0 0 1px rgba(138,240,214,.12), 0 18px 50px rgba(0,0,0,.28)' } } }, plugins: [] };
