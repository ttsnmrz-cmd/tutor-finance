// Local-only staging launcher. Never deploy this script or its configuration.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline/promises';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const origin='http://127.0.0.1:8793';
const stage='https://ffwhgvhdrsbyqcxtwris.supabase.co';
const rl=createInterface({input:process.stdin,output:process.stdout});
const key=(process.env.PP_STAGE_PUBLISHABLE_KEY||await rl.question('Cloud staging publishable key (sb_publishable_...): ')).trim();
rl.close();
if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)||key==='sb_publishable_nXL_z4-dtwKcGXmMAXgJSg_v1Op_W1q')throw Error('Use only the cloud staging publishable key, not production or service_role');
const config=await fs.readFile(path.join(root,'legacy/js/config.js'),'utf8');
const app=await fs.readFile(path.join(root,'legacy/js/app.js'),'utf8');
const change=(src,regex,next)=>{if(!regex.test(src))throw Error('Expected staging rewrite missing: '+regex);return src.replace(regex,next)};
let configJs=change(config,/const SUPABASE_URL = '[^']+';/,'const SUPABASE_URL = '+JSON.stringify(stage)+';');
configJs=change(configJs,/const SUPABASE_KEY = '[^']+';/,'const SUPABASE_KEY = '+JSON.stringify(key)+';');
configJs=change(configJs,/const AUTH_SITE_URL = '[^']+';/,'const AUTH_SITE_URL = '+JSON.stringify(origin+'/')+';');
configJs+='\nwindow.PP_TEST_CONFIG=Object.freeze({url:SUPABASE_URL,key:SUPABASE_KEY}); window.PP_GOOGLE_CALENDAR_ENABLED=true;\n';
let appJs=change(app,/const supabaseClient = createClient\(\s*SUPABASE_URL,\s*SUPABASE_KEY\s*\);/,'const supabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY, {auth:{storageKey:"pp-google-calendar-cloud-stage-v1"}});');
appJs=appJs.replaceAll('https://ttsnmrz-cmd.github.io/tutor-finance/',origin+'/');
// Existing staging teacher login only; server authentication remains mandatory.
// Requires staging CAPTCHA already disabled. Registration is not rewritten.
appJs=change(appJs,/if\(!turnstileRegisterToken\)\{\s*renderTurnstileWidget\(\);\s*errorEl\.textContent='Подтвердите проверку Cloudflare и дождитесь её завершения\.';\s*return;\s*\}\s*(const loginLoader=)/,'$1');
appJs=change(appJs,/(signInWithPassword\(\{\s*email,\s*password),\s*options:\{captchaToken:turnstileRegisterToken\}/,'$1');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.json':'application/json','.ico':'image/x-icon'};
const csp="default-src 'self'; connect-src 'self' "+stage+" wss://ffwhgvhdrsbyqcxtwris.supabase.co; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: "+stage+"; media-src 'self' blob: "+stage+"; frame-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
const html=await fs.readFile(path.join(root,'index.html'),'utf8');
const banner='<div style="position:fixed;right:8px;bottom:8px;z-index:2147483640;padding:4px 10px;background:#a16207;color:white;font:12px system-ui;border-radius:4px;pointer-events:none">CLOUD STAGING · TEST DATA ONLY</div>';
const page=change(html,/<\/body>/i,banner+'</body>');
const routes=new Set(['/','/dashboard','/students','/calendar','/payments','/materials','/settings','/groups','/admin','/system-health','/student','/404.html','/index.html']);
const server=http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',csp);
 const send=(status,body,type='text/plain; charset=utf-8')=>{res.writeHead(status,{'Content-Type':type});res.end(body)};
 if(req.headers.host!=='127.0.0.1:8793'||!['GET','HEAD'].includes(req.method))return send(403,'Local staging only');
 try{
  const pathname=decodeURIComponent(new URL(req.url,origin).pathname).replace(/\/+$/,'')||'/';
  if(pathname==='/legacy/js/config.js')return send(200,configJs,mime['.js']);
  if(pathname==='/legacy/js/app.js')return send(200,appJs,mime['.js']);
  if(routes.has(pathname))return send(200,page,mime['.html']);
  if(pathname==='/google-calendar-callback.html'){
   res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'");
   return send(200,await fs.readFile(path.join(root,'google-calendar-callback.html')),mime['.html']);
  }
  if(!/^\/legacy\/(?:js\/|css\/|classroom-assets\/|[^/]+\.(?:svg|png|jpg|webp|ico)$)/.test(pathname)||pathname.includes('\\')||pathname.split('/').some(s=>s==='..'||s==='.'||s.startsWith('.')))return send(404,'Not found');
  const file=path.resolve(root,'.'+pathname);
  const actual=await fs.realpath(file);
  if(!actual.startsWith(path.join(root,'legacy')+path.sep))return send(403,'Outside staging assets');
  const type=mime[path.extname(actual).toLowerCase()];
  if(!type)return send(404,'Unsupported asset');
  return send(200,await fs.readFile(actual),type);
 }catch{return send(404,'Not found')}
});
server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'Port 8793 is occupied. Check the port owner; never stop the Schema Sync relay.':e.message);process.exitCode=1;});
server.listen(8793,'127.0.0.1',()=>console.log('Cloud staging full interface: '+origin+'/dashboard\nOnly staging Supabase network access. Ctrl+C to stop.'));
