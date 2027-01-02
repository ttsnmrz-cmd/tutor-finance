import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
export default defineConfig({base:'./',build:{target:'es2022',outDir:process.env.PP_SPOILER_OUT||'/tmp/pp-spoiler-list',emptyOutDir:true,rollupOptions:{input:fileURLToPath(new URL('./spoiler-list.fixture.html',import.meta.url))}}});
