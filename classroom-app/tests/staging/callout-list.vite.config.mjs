import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
export default defineConfig({base:'./',build:{target:'es2022',cssMinify:false,outDir:process.env.PP_CALLOUT_OUT||'/tmp/pp-callout-list',emptyOutDir:true,rollupOptions:{input:fileURLToPath(new URL('./callout-list.fixture.html',import.meta.url))}}});
