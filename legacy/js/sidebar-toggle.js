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
