import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    main: 'src/main/index.ts',
    preload: 'src/preload/index.ts',
  },
  outDir: 'dist-electron',
  format: ['cjs'],
  platform: 'node',
  target: 'node20',
  external: ['electron'],
  clean: true,
  sourcemap: false,
  splitting: false,
  outExtension() {
    return {
      js: '.cjs',
    };
  },
});
