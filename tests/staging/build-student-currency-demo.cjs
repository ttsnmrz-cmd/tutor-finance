const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..'),out=path.resolve(process.argv[2]||'/tmp/pp-currency-demo');
const write=(name,body)=>{const dest=path.join(out,name);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,body)};
const copy=(name)=>{const dest=path.join(out,name);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.cpSync(path.join(root,name),dest,{recursive:true})};
const scripts=['payment-creation.js','students.js','app.js','lessons.js','calendar.js','i18n.js','sidebar-toggle.js'];
let html=fs.readFileSync(path.join(root,'index.html'),'utf8');
html=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<template id="pp-classroom-script">[\s\S]*?<\/template>/g,'');
html=html.replace(/(["'])\/legacy\//g,'$1./legacy/').replace(/(["'])\/t\//g,'$1./t/').replace('<head>','<head><meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\' \'unsafe-inline\' \'unsafe-eval\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data:; font-src \'self\' data:; connect-src \'none\'; frame-src \'none\'; form-action \'none\'"><script src="./legacy/vendor/tailwind-browser-4.3.5.js"></script><script src="./fixture-runtime.js"></script>');
html=html.replace('</body>',scripts.map(s=>'<script src="./legacy/js/'+s+'"></script>').join('')+'<script>document.addEventListener("DOMContentLoaded",()=>window.ppCurrencyFixtureStart());</script></body>');
write('index.html',html);
write('fixture-runtime.js',fs.readFileSync(path.join(__dirname,'student-currency-runtime.js')));
for(const x of ['legacy/css','legacy/fonts','legacy/vendor/tailwind-browser-4.3.5.js','legacy/favicon-contrast.svg','legacy/logo-dark.svg','legacy/ProfiProfit-logo-dark.svg','legacy/logo-silver-light.svg','legacy/logo.png','legacy/ProfoProfit_logo.svg','legacy/ProfoProfit_logo svg.svg','legacy/classroom-assets/classroom.css'])copy(x);
for(const s of scripts){
 let src=fs.readFileSync(path.join(root,'legacy/js',s),'utf8');
 if(s==='app.js'){
   const before=src.indexOf("if(document.readyState === 'loading'){\n  document.addEventListener(\n    'DOMContentLoaded',\n    initApp");
   const after=src.indexOf('\nfunction openHelp()',before);
   if(before<0||after<0)throw Error('fixture init seam moved');
   src=src.slice(0,before)+src.slice(after);
 }
 src=src.replaceAll("'/legacy/","'./legacy/").replaceAll('"/legacy/','"./legacy/');
 write('legacy/js/'+s,src);
}
for(const filename of fs.readdirSync(path.join(out,'legacy/css')).filter(x=>x.endsWith('.css'))){
 const f=path.join(out,'legacy/css',filename);fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace(/url\(\s*(['"]?)\/legacy\/fonts\//g,'url($1../fonts/'));
}
console.log(out);
