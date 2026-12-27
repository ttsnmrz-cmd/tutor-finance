import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
export default defineConfig({
 base:'./',
 build:{
  target:'es2022',
  outDir:process.env.PP149_OUT||'/tmp/pp149-output',
  emptyOutDir:false,
  rollupOptions:{input:fileURLToPath(new URL('./classroom-video.fixture.html',import.meta.url))},
 },
});
