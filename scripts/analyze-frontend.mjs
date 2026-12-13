process.env.NODE_ENV = 'production';
const { build } = await import('vite');
await build({ configFile: 'apps/frontend/vite.config.ts', plugins: [{ name: 'assignment-bundle-report', generateBundle(_options, bundle) {
  for (const item of Object.values(bundle)) if (item.type === 'chunk') {
    const modules = Object.entries(item.modules).sort((a,b) => b[1].renderedLength-a[1].renderedLength).slice(0,5).map(([id, details]) => ({ module: id.replaceAll('\\','/').split('/node_modules/').at(-1), renderedBytes: details.renderedLength }));
    console.log('BUNDLE_EVIDENCE', JSON.stringify({ file: item.fileName, entry: item.isEntry, bytes: Buffer.byteLength(item.code), modules }));
  }
} }] });
