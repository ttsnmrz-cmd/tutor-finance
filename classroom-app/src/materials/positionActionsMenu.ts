export function positionActionsMenu(panel:HTMLElement,onDismiss:()=>void){
  const trigger=panel.previousElementSibling;
  if(!trigger)return;
  // Keep the menu in its original DOM for dismissal, but above scroll containers.
  const floating=typeof panel.showPopover==='function';
  if(floating){
   panel.popover='manual';
   panel.showPopover();
  }
  Object.assign(panel.style,{position:'fixed',inset:'auto',margin:'0',boxSizing:'border-box',maxWidth:'calc(100vw - 16px)',overflow:'auto',color:'inherit'});
  const place=()=>{
   const r=trigger.getBoundingClientRect();
   if(r.bottom<0||r.top>innerHeight||r.right<0||r.left>innerWidth){
    onDismiss();
    return;
   }
   const below=innerHeight-r.bottom-8,above=r.top-8;
   const up=panel.scrollHeight+2>below&&above>below;
   panel.style.maxHeight=Math.max(0,up?above:below)+'px';
   panel.style.top=(up?r.top-panel.offsetHeight:r.bottom)+'px';
   panel.style.left=Math.max(8,Math.min(innerWidth-8-panel.offsetWidth,r.right-panel.offsetWidth))+'px';
  };
  place();
  window.addEventListener('resize',place);
  window.addEventListener('scroll',place,true);
  return ()=>{
   window.removeEventListener('resize',place);
   window.removeEventListener('scroll',place,true);
   if(floating&&panel.matches(':popover-open'))panel.hidePopover();
  };
}
