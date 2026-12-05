/* Shared, decorative content loading placeholders. No requests or timers. */
function ppMakeContentSkeleton(kind='list'){
 const shapes={admin:['heading','cards','list'],health:['heading','cards','cards','list'],dashboard:['cards','calendar'],students:['heading','list'],materials:['heading','list'],settings:['heading','list'],student:['cards','calendar','list'],lesson:['heading','exercise'],list:['list'],actions:['actions']};
 const root=document.createElement('div');root.className='pp-content-skeleton';root.dataset.kind=Object.hasOwn(shapes,kind)?kind:'list';root.setAttribute('role','status');root.setAttribute('aria-label',document.documentElement.lang==='ru'?'Загрузка…':'Loading…');
 const visual=document.createElement('div');visual.className='pp-skeleton-visual';visual.setAttribute('aria-hidden','true');root.append(visual);
 const make=(cls,parent)=>{const el=document.createElement('div');el.className=cls;parent.append(el);return el;};
 for(const shape of shapes[root.dataset.kind]){
  const block=make('pp-skeleton-'+shape,visual);
  if(shape==='heading'){make('pp-skeleton-bar',block);make('pp-skeleton-bar',block);}
  if(shape==='cards')for(let i=0;i<4;i++){const card=make('pp-skeleton-card',block);for(let n=0;n<3;n++)make('pp-skeleton-bar',card);}
  if(shape==='list')for(let i=0;i<5;i++){const row=make('pp-skeleton-row',block);make('pp-skeleton-icon',row);make('pp-skeleton-bar',row);make('pp-skeleton-bar',row);}
  if(shape==='calendar')for(let i=0;i<14;i++)make('pp-skeleton-cell',block);
  if(shape==='exercise')for(let i=0;i<4;i++)make('pp-skeleton-bar',block);
  if(shape==='actions')for(let i=0;i<2;i++)make('pp-skeleton-bar',block);
 }
 return root;
}
function ppShowContentSkeleton(host,kind){
 if(!host)return;
 const existing=host.querySelector(':scope > .pp-content-skeleton');
 if(existing?.dataset.kind===kind)return;
 host.replaceChildren(ppMakeContentSkeleton(kind));
}
// Cover already mounted content without destroying nodes, focus state or listeners.
// Only the content host is covered; never cover the application shell.
function ppBeginContentLoading(host,kind){
 if(!host)return ()=>{};
 const previousBusy=host.getAttribute('aria-busy'),previousPosition=host.style.position;
 const node=ppMakeContentSkeleton(kind);node.classList.add('pp-content-skeleton-cover');node.setAttribute('data-pp-app-loader','');
 const previousInert=new Map();
 for(const child of host.children){previousInert.set(child,child.inert);child.inert=true;}
 if(getComputedStyle(host).position==='static')host.style.position='relative';
 host.setAttribute('aria-busy','true');host.dataset.ppContentPending='true';host.prepend(node);
 let done=false;
 return ()=>{if(done)return;done=true;node.remove();delete host.dataset.ppContentPending;host.style.position=previousPosition;
  if(previousBusy===null)host.removeAttribute('aria-busy');else host.setAttribute('aria-busy',previousBusy);
  for(const [child,inert] of previousInert)child.inert=inert;
 };
}

/* Neutral startup shell; no names, account roles, links or cached private data. */
function ppMakeStartupSkeleton(kind='dashboard'){
 const shell=document.createElement('div');shell.className='pp-startup-skeleton';shell.setAttribute('data-pp-app-loader','');shell.setAttribute('role','status');shell.setAttribute('aria-label',document.documentElement.lang==='ru'?'Загрузка…':'Loading…');
 const frame=document.createElement('div');frame.className='pp-startup-frame';frame.setAttribute('aria-hidden','true');
 const make=(cls,parent)=>{const el=document.createElement('div');el.className=cls;parent.append(el);return el;};
 const header=make('pp-startup-header',frame),brand=make('pp-startup-brand',header);
 const logo=document.createElement('img');logo.src='/legacy/ProfoProfit_logo%20svg.svg';logo.alt='';brand.append(logo);
 const name=make('pp-startup-name',brand);name.textContent='ProfiProfit';
 make('pp-startup-profile',header);
 const layout=make('pp-startup-layout',frame);
 if(kind!=='student'){const rail=make('pp-startup-rail',layout);for(let i=0;i<3;i++)make('pp-startup-nav-item',rail);}
 const body=make('pp-startup-content',layout);body.append(ppMakeContentSkeleton(kind));
 if(kind==='student')layout.classList.add('pp-startup-student');
 shell.append(frame);return shell;
}
