import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
export default defineConfig({base:'./',build:{cssMinify:false,target:'es2022',outDir:process.env.PP_IMPORT_PASTE_OUT||'/tmp/pp-import-image-paste',emptyOutDir:true,rollupOptions:{input:fileURLToPath(new URL('./import-image-paste.fixture.html',import.meta.url))}}});
