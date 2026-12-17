import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

const workspace = fileURLToPath(new URL('../', import.meta.url));

export default defineConfig(({ command, mode, isPreview }) => {
  const local = command === 'serve' && !isPreview;
  const env = local ? loadEnv(mode, workspace, 'LOCAL_') : loadEnv(mode, process.cwd(), 'KIOSK_');
  const target = local
    ? `http://127.0.0.1:${env.LOCAL_API_PORT || 8080}`
    : env.KIOSK_API_PROXY_TARGET || 'http://localhost:8080';
  return {
    ...(local && { envDir: workspace }),
    server: {
      ...(local && { host: '127.0.0.1', port: Number(env.LOCAL_FRONTEND_PORT || 5173) }),
      proxy: { '/api': target },
    },
    build: { outDir: 'dist' },
  };
});
