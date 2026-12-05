import { defineConfig } from 'vitest/config';
import { Plugin } from 'vite';
import ts from 'typescript';

function typescriptTransform(): Plugin {
  const filter = (id: string) => id.includes('/src/') || id.includes('/tests/');
  return {
    name: 'typescript-transform',
    enforce: 'pre',
    async transform(code: string, id: string) {
      if (!filter(id) || !id.endsWith('.ts') || id.includes('node_modules')) {
        return null;
      }
      const result = ts.transpileModule(code, {
        fileName: id,
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          experimentalDecorators: true,
          emitDecoratorMetadata: true,
          esModuleInterop: true,
        },
      });
      return { code: result.outputText, map: null };
    },
  };
}

export default defineConfig({
  plugins: [typescriptTransform()],
  test: {
    environment: 'node',
  },
});
