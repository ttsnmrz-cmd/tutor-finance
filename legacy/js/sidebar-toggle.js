// Teacher rail only. Student navigation keeps its separate cloned toggle.
function toggleNativeSidebar(){
 const layout=document.querySelector('#teacher-app>.native-layout');
 if(!layout||layout.classList.contains('pp-mobile-open')||!matchMedia('(min-width:769px)').matches)return;
 const collapsed=layout.classList.toggle('sidebar-collapsed');
 try{localStorage.setItem('pp-sidebar-collapsed',collapsed?'1':'0');}catch{}
 if(typeof ppSaveTeacherAppearance==='function')ppSaveTeacherAppearance({sidebar_collapsed:collapsed});
}
try{
 if(localStorage.getItem('pp-sidebar-collapsed')==='1')document.querySelector('#teacher-app>.native-layout')?.classList.add('sidebar-collapsed');
}catch{}

// The rail clips overflowing labels. Use the top layer for pointer and keyboard hints.
(()=>{
 const layout=document.querySelector('#teacher-app>.native-layout');
 const rail=layout?.querySelector(':scope>.native-sidebar');
 const toggle=rail?.querySelector('.classroom-sidebar-toggle');
 if(!toggle)return;
 const tip=document.createElement('span');
 tip.className='pp-rail-tip';
 tip.setAttribute('role','tooltip');
 tip.setAttribute('popover','manual');
 if(!tip.showPopover)return;
 document.body.append(tip);
 const hide=()=>{if(tip.matches(':popover-open'))tip.hidePopover();};
 function sync(){
  hide();
  toggle.setAttribute('aria-expanded',String(!layout.classList.contains('sidebar-collapsed')));
 }
 function show(event){
  const button=event.target.closest('button');
  if(!button||!layout.classList.contains('sidebar-collapsed')||layout.classList.contains('pp-mobile-open')||!matchMedia('(min-width:769px)').matches)return;
  if(event.type==='focusin'&&!button.matches(':focus-visible'))return;
  const name=button.getAttribute('aria-label')||button.querySelector('.native-nav-text')?.textContent||button.textContent;
  if(!name?.trim())return;
  tip.textContent=name.trim();
  tip.showPopover();
  const r=button.getBoundingClientRect();
  tip.style.left=(r.right+8)+'px';
  tip.style.top=Math.max(6,Math.min(innerHeight-tip.offsetHeight-6,r.top+(r.height-tip.offsetHeight)/2))+'px';
 }
 rail.addEventListener('pointerover',show);
 rail.addEventListener('focusin',show);
 for(const type of ['pointerout','focusout','click'])rail.addEventListener(type,hide);
 window.addEventListener('keydown',e=>{if(e.key==='Escape')hide();});
 window.addEventListener('scroll',hide,true);
 window.addEventListener('resize',hide);
 new MutationObserver(sync).observe(layout,{attributes:true,attributeFilter:['class']});
 sync();
})();
