import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'
import { vercelApiPlugin } from './dev/vercel-api-plugin'
import type { Plugin } from 'vite'

// Optional Arena source-tagging plugin. It is only present in the preview
// harness; production builds simply skip it.
const optionalPlugins: Plugin[] = [];
try {
  // Built at runtime so TypeScript does not require the optional file to exist.
  const sourceTagsModule = ['./', '.vite-source-tags', '.js'].join('');
  const sourceTags = await import(/* @vite-ignore */ sourceTagsModule);
  if (typeof sourceTags.sourceTags === 'function') optionalPlugins.push(sourceTags.sourceTags());
} catch {
  // No source-tags plugin available in this environment.
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['VITE_', 'NEXT_PUBLIC_']);
  const serverEnv = loadEnv(mode, process.cwd(), '');

  // The /api serverless functions read process.env exactly like they do on
  // Vercel, so make .env.local values available to them during dev/preview.
  for (const [key, value] of Object.entries(serverEnv)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }

  const processEnvDefines: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    processEnvDefines[`process.env.${key}`] = JSON.stringify(value);
  }

  return {
    plugins: [react(), tailwindcss(), vercelApiPlugin(), ...optionalPlugins],
    // Allow the Arena preview host (and any proxied host) to reach the server.
    server: { host: '0.0.0.0', allowedHosts: true },
    preview: { host: '0.0.0.0', allowedHosts: true },
    esbuild: { legalComments: 'inline' as const },
    build: {
      rollupOptions: {
        output: {
          banner: (chunk: { name: string }) => chunk.name === 'flock-core'
            ? `/*!\n${readFileSync('public/licenses/agent-flock-effect.txt', 'utf8')}\n*/`
            : '',
        },
      },
    },
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    define: processEnvDefines,
  };
})