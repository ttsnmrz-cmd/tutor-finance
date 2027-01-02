import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
export default defineConfig({base:'./',build:{cssMinify:false,target:'es2022',outDir:process.env.PP_MEDIA_SOURCE_OUT||'/tmp/pp-media-source',emptyOutDir:true,rollupOptions:{input:fileURLToPath(new URL('./media-source.fixture.html',import.meta.url))}}});
