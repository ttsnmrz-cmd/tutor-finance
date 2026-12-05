// Diagnostic inventory, not a coverage percentage or a proof of translated UI.
// Deliberately dependency-free; scans committed source and compares candidate multiplicities.
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:32*1024*1024});
function included(file){
 if(/(?:^|\/)(?:tests?|node_modules|dist|assets)(?:\/|$)/.test(file))return false;
 if(/(?:^|\/)(?:i18n|translations|shared-messages\.generated|fillerQuestionDefaults|platform-admin|system-health)\.(?:ts|js)$/.test(file))return false;
 if(/\/functions\/(?:notify-platform-registrations|platform-admin-invite)\//.test(file))return false;
 if(['index.html','404.html','legacy/index.html','legacy/404.html'].includes(file))return true;
 return /^(?:classroom-app\/src\/|legacy\/js\/|(?:legacy\/)?supabase\/functions\/)/.test(file)&&/\.(?:tsx?|js)$/.test(file);
}
function scan(file,source,catalog={}){
 const findings=[];
 const add=(kind,value,index)=>{
  const label=value.replace(/\s+/g,' ').trim();
  if(!label||!/[A-Za-zА-Яа-яЁё]/.test(label))return;
  findings.push({kind,label,line:source.slice(0,index).split('\n').length});
 };
 // Literal legacy text keys and bilingual helpers. Dynamic calls remain review candidates.
 const literal=/\b(ui|tr|exchangeText|homeworkText|paymentText)\s*\(\s*(['"])((?:\\.|(?!\2)[^\\\r\n])*)\2/g;
 for(const m of source.matchAll(literal)){
  // Don't count the old fallback in an already migrated legacy lookup.
  const before=source.slice(Math.max(0,m.index-180),m.index);
  if(/ppSharedMessage\?\.\('[^']+'\)\?\?\s*$/.test(before))continue;
  add('legacy-call',m[1]+': '+m[3],m.index);
 }
 for(const m of source.matchAll(/\bui\s*\(\s*(?!['"\s])([^)\r\n]{1,140})\)/g))add('dynamic-ui',m[1],m.index);
 for(const m of source.matchAll(/\?\s*(['"])((?:\\.|(?!\1)[^\\\r\n])*)\1\s*:\s*(['"])((?:\\.|(?!\3)[^\\\r\n])*)\3/g)){
  const russian=s=>/[А-Яа-яЁё]/.test(s);
  if(russian(m[2])!==russian(m[4]))add('bilingual-branch',m[2]+' | '+m[4],m.index);
 }
 for(const m of source.matchAll(/\b(aria-label|title|placeholder)\s*=\s*(?:\{\s*)?(['"])((?:\\.|(?!\2)[^\\\r\n])*)\2/g)){
  if(/^(?:https?:|@|[.#]|ProfiProfit$)/.test(m[3]))continue;
  add('literal-attribute',m[1]+': '+m[3],m.index);
 }
 if(/\.(?:tsx|html)$/.test(file)){
  for(const m of source.matchAll(/>([^<>{}\n]{2,160})</g)){
   const v=m[1].trim();
   if(!/^[A-Za-zА-Яа-яЁё][\p{L}\d\s.,!?…:;/'"()&+–—-]*$/u.test(v))continue;
   add('literal-markup',v,m.index+1);
  }
 }
 const direct=/(?:\bppSharedMessage(?:\?\.)?|\bt)\(\s*(['"])([a-z][a-zA-Z0-9]*(?:\.[a-z][a-zA-Z0-9]*)+)\1\s*\)/g;
 const importsT=/import\s*\{[^}]*\bt\b[^}]*\}\s*from\s*['"][^'"]*\/i18n['"]/.test(source);
 for(const m of source.matchAll(direct)){
  if(m[0].startsWith('t(')&&!importsT)continue;
  if(!Object.hasOwn(catalog,m[2]))add('missing-shared-id',m[2],m.index);
 }
 return findings;
}
function additions(before,after){
 const counts=new Map();
 const key=x=>x.kind+'\0'+x.label;
 for(const x of before)counts.set(key(x),(counts.get(key(x))||0)+1);
 return after.filter(x=>{const n=counts.get(key(x))||0;if(!n)return true;counts.set(key(x),n-1);return false;});
}
function run(args){
 const files=git(['ls-files','-z']).split('\0').filter(included);
 const catalog=JSON.parse(fs.readFileSync(path.join(root,'localization/en.json'),'utf8'));
 const baseIndex=args.indexOf('--base'),base=baseIndex<0?'':args[baseIndex+1];
 if(baseIndex>=0&&!/^[a-f0-9]{40}$/i.test(base||''))throw Error('Use an exact 40-character base SHA.');
 let baseline=null;
 if(base){
  git(['cat-file','-e',base+'^{commit}']);
  const baseFiles=new Set(git(['ls-tree','-r','--name-only','-z',base]).split('\0'));
  const changed=new Set(git(['diff','--name-only','-z',base,'HEAD']).split('\0'));
  const oldCatalog=baseFiles.has('localization/en.json')?JSON.parse(git(['show',base+':localization/en.json'])):{};
  baseline={baseFiles,changed,oldCatalog};
 }
 const summary={},byFile=[],newFindings=[];
 let total=0;
 for(const file of files){
  const filename=path.join(root,file);
  if(!fs.existsSync(filename))continue;
  const found=scan(file,fs.readFileSync(filename,'utf8'),catalog);
  if(found.length)byFile.push({file,count:found.length});
  for(const x of found){summary[x.kind]=(summary[x.kind]||0)+1;total++;}
  if(baseline&&baseline.changed.has(file)){
   const old=baseline.baseFiles.has(file)?scan(file,git(['show',base+':'+file]),baseline.oldCatalog):[];
   newFindings.push(...additions(old,found).map(x=>({...x,file})));
  }
 }
 console.log('Localization diagnostic: '+files.length+' source files, '+total+' candidate occurrences (not untranslated-string count).');
 console.log(JSON.stringify(summary,null,2));
 for(const x of byFile.sort((a,b)=>b.count-a.count).slice(0,20))console.log(x.count+' '+x.file);
 if(baseline){
  console.log('New candidate occurrences vs '+base.slice(0,12)+': '+newFindings.length);
  for(const x of newFindings.slice(0,100)){
   // GitHub annotation text is escaped; no shell interpolation or external requests.
   const message=(x.kind+': '+x.label).replaceAll('%','%25').replaceAll('\r','%0D').replaceAll('\n','%0A');
   console.log('::warning file='+x.file.replaceAll('%','%25').replaceAll(',','%2C').replaceAll(':','%3A')+',line='+x.line+'::'+message);
  }
  if(newFindings.length>100)console.log('Additional candidates not annotated: '+(newFindings.length-100));
 }
 if(args.includes('--json'))console.log(JSON.stringify({summary,byFile,newFindings},null,2));
}
module.exports={included,scan,additions};
if(require.main===module)run(process.argv.slice(2));
