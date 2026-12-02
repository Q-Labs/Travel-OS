import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    include: ['apps/web/src/**/*.{test,spec}.{ts,tsx}', 'api/**/*.{test,spec}.ts', 'supabase/functions/**/*.{test,spec}.ts'],
    environment: 'jsdom',
    // Undo every spy and global stub after each test, even one that failed, so a
    // failure cannot leak into the tests after it (see testIsolation.test.ts).
    restoreMocks: true,
    unstubGlobals: true,
    setupFiles: 'apps/web/vitest.setup.ts',
    // Cobalt ships CSS imports that Node cannot load; let Vite process the package.
    server: { deps: { inline: [/@q-labs\/cobalt/] } },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      thresholds: {
        statements: 100,
        branches: 100,
        functions: 100,
        lines: 100
      },
      include: ['apps/web/src/app/**/*.{ts,tsx}', 'apps/web/src/components/**/*.{ts,tsx}', 'apps/web/src/lib/**/*.ts', 'api/**/*.ts', 'supabase/functions/**/*.ts'],
      exclude: [
        // Each function's index.ts is only `Deno.serve(handler)` plus reading its environment.
        // It can run only on Deno, so it is type-checked there (`deno check`) rather than under Vitest.
        'supabase/functions/*/index.ts',
        '**/*.test.{ts,tsx}',
        '**/*.stories.{ts,tsx}',
        'apps/web/src/lib/types.ts',
        'apps/web/src/lib/data.ts',
        'apps/web/src/lib/utils.ts',
        'apps/web/src/lib/supabase.ts',
        'apps/web/src/app/AppContext.tsx',
      ]
    }
  }
});
