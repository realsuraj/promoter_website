import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  const env=loadEnv(mode,process.cwd(),'KIOSK_');
  return {
    server:{proxy:{'/api':env.KIOSK_API_PROXY_TARGET || 'http://localhost:8080'}},
    build:{outDir:'dist'},
  };
});
