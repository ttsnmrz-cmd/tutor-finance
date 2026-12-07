import {ui} from '../i18n';
import {useLayoutEffect,useRef,type RefObject} from 'react';

export function editRichTextTable(el:HTMLElement,saved:Range|undefined,sel:Selection|null,range:{current:Range|null},value:string|undefined,commit:()=>void){
 const anchor=sel?.anchorNode;const cell=(anchor instanceof Element?anchor:anchor?.parentElement)?.closest<HTMLTableCellElement>('td,th');const table=cell?.closest('table');const blank=(c:HTMLElement)=>{c.append(document.createElement('br'));};const focus=(n:Node)=>{const rr=document.createRange();rr.selectNodeContents(n);rr.collapse(true);sel?.removeAllRanges();sel?.addRange(rr);range.current=rr.cloneRange();};if(value==='insert'){if(table)return;const rows=Number(prompt('Rows / Строки','2'));const cols=Number(prompt('Columns / Столбцы','2'));if(!Number.isInteger(rows)||!Number.isInteger(cols)||rows<1||rows>20||cols<1||cols>8)return;const t=document.createElement('table');t.dataset.tableBorders='visible';t.dataset.tableWidth='50';const body=t.createTBody();for(let i=0;i<rows;i++){const row=body.insertRow();for(let j=0;j<cols;j++)blank(row.insertCell());}const p=document.createElement('p');blank(p);const rr=saved&&el.contains(saved.commonAncestorContainer)?saved:document.createRange();if(!saved||!el.contains(saved.commonAncestorContainer)){rr.selectNodeContents(el);rr.collapse(false);}rr.collapse(false);rr.insertNode(t);t.after(p);focus(t.rows[0].cells[0]);}else if(table&&cell&&el.contains(table)){const row=cell.parentElement as HTMLTableRowElement;if(value==='borders')table.dataset.tableBorders=table.dataset.tableBorders==='hidden'?'visible':'hidden';else if(value==='row'){const next=table.insertRow(row.rowIndex+1);for(let i=0;i<row.cells.length;i++)blank(next.insertCell());focus(next.cells[0]);}else if(value==='column'){delete table.dataset.columnWidths;table.querySelectorAll<HTMLElement>('td,th').forEach(c=>c.style.removeProperty('width'));for(const tr of Array.from(table.rows))blank(tr.insertCell(cell.cellIndex+1));}else if(value==='removeRow'&&table.rows.length>1){if(Array.from(row.cells).some(c=>c.textContent?.trim()||c.querySelector('[data-mec-image],[data-answer-field],[data-gap],[data-choice],img,table'))&&!confirm(ui('Remove row and its contents?')))return;table.deleteRow(row.rowIndex);focus(table.rows[0].cells[0]);}else if(value==='removeColumn'&&row.cells.length>1){if(Array.from(table.rows).some(r=>{const c=r.cells[cell.cellIndex];return c&&(c.textContent?.trim()||c.querySelector('[data-mec-image],[data-answer-field],[data-gap],[data-choice],img,table'));})&&!confirm(ui('Remove column and its contents?')))return;delete table.dataset.columnWidths;table.querySelectorAll<HTMLElement>('td,th').forEach(c=>c.style.removeProperty('width'));const index=cell.cellIndex;for(const tr of Array.from(table.rows))tr.deleteCell(index);focus(table.rows[0].cells[0]);}else if(value==='delete'){if(!confirm('Delete table and its contents?'))return;const p=document.createElement('p');blank(p);table.replaceWith(p);focus(p);}else if(['40','50','60'].includes(value||'')){delete table.dataset.columnWidths;table.querySelectorAll<HTMLElement>('td,th').forEach(c=>c.style.removeProperty('width'));table.dataset.tableWidth=value;table.style.setProperty('--pp-table-width',value+'%');}}commit();
}


// Resize without inserting handles into the authored HTML. The internal border
// redistributes adjacent columns; the outer right border changes table width.
export function tableResizeHit(root:HTMLElement,target:EventTarget|null,x:number,y:number){
 const element=target instanceof Element?target:null;
 const direct=element?.closest<HTMLTableElement>('table[data-table-borders]');
 const tables=direct&&root.contains(direct)?[direct]:Array.from(root.querySelectorAll<HTMLTableElement>('table[data-table-borders]'));
 for(const table of tables){
  const rect=table.getBoundingClientRect();if(y<rect.top||y>rect.bottom||x<rect.left-6||x>rect.right+6||!rect.width)continue;
  const cells=Array.from(table.rows[0]?.cells||[]);
  if(!cells.length)continue;
  if(Math.abs(x-rect.right)<=6)return {table,index:-1};
  const index=cells.findIndex((c,i)=>i<cells.length-1&&Math.abs(x-c.getBoundingClientRect().right)<=6);
  if(index>=0)return {table,index};
 }
 return null;
}
export function resizeTableColumns(widths:number[],index:number,delta:number){
 const next=[...widths];const min=Math.min(5,next[index],next[index+1]);
 const shift=Math.max(min-next[index],Math.min(next[index+1]-min,delta));
 next[index]+=shift;next[index+1]-=shift;return next;
}
export function useTableResize(root:RefObject<HTMLDivElement|null>,commit:()=>void){
 const latest=useRef(commit);latest.current=commit;
 useLayoutEffect(()=>{
  const host=root.current;if(!host)return;
  let active:HTMLTableElement|null=null;
  let drag:{table:HTMLTableElement;index:number;pointer:number;start:number;total:number;available:number;initial:number[];outer:number;changed:boolean;capture:HTMLElement}|null=null;
  // Handles live outside contenteditable so native text selection and image
  // dragging cannot intercept them, and they never enter the saved HTML.
  const layer=document.createElement('div');layer.className='pp-table-resize-layer';layer.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:100010';document.body.append(layer);
  const handles:HTMLButtonElement[]=[];
  const clear=()=>{active=null;layer.replaceChildren();handles.length=0;};
  const paint=()=>{
   if(!active||!host.contains(active)||!active.getClientRects().length){if(!drag)clear();return;}
   const table=active,rect=table.getBoundingClientRect(),clip=host.getBoundingClientRect(),cells=Array.from(table.rows[0]?.cells||[]);
   const top=Math.max(rect.top,clip.top,0),bottom=Math.min(rect.bottom,clip.bottom,window.innerHeight);
   if(bottom<=top){layer.style.visibility='hidden';return;}layer.style.visibility='visible';
   if(!drag&&handles.length!==cells.length){layer.replaceChildren();handles.length=0;cells.forEach((_,i)=>{
    const button=document.createElement('button');button.type='button';button.className='pp-table-resize-handle';button.dataset.tableResizeIndex=String(i===cells.length-1?-1:i);
    const outer=i===cells.length-1,lang=document.documentElement.lang;
    const label=lang==='ru'?(outer?'Изменить ширину таблицы':'Изменить ширину столбцов'):lang==='pl'?(outer?'Zmień szerokość tabeli':'Zmień szerokość kolumn'):(outer?'Resize table':'Resize columns');
    button.setAttribute('aria-label',label);button.title=label;
    button.addEventListener('pointerdown',e=>begin(e,table,outer?-1:i,button));
    button.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();});
    button.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();e.stopPropagation();const d=measure(table,outer?-1:i,button,0,0);if(!d)return;apply(d,(e.key==='ArrowRight'?1:-1)*d.total*.025);latest.current();paint();});
    layer.append(button);handles.push(button);
   });}
   handles.forEach((button,i)=>{
    const x=i===cells.length-1?rect.right:cells[i]?.getBoundingClientRect().right;
    if(x===undefined)return;button.style.left=(x-5)+'px';button.style.top=top+'px';button.style.height=(bottom-top)+'px';button.style.visibility=x<clip.left-1||x>clip.right+1?'hidden':'visible';
   });
  };
  const measure=(table:HTMLTableElement,index:number,capture:HTMLElement,pointer:number,start:number)=>{
   const cells=Array.from(table.rows[0]?.cells||[]),widths=cells.map(c=>c.getBoundingClientRect().width),total=widths.reduce((a,b)=>a+b,0);
   const parent=table.parentElement;if(!parent||!total)return null;
   const style=getComputedStyle(parent),available=parent.clientWidth-parseFloat(style.paddingLeft||'0')-parseFloat(style.paddingRight||'0');
   if(!(available>0)||index>=cells.length-1)return null;
   return {table,index,pointer,start,total,available,initial:widths.map(w=>w/total*100),outer:table.getBoundingClientRect().width/available*100,changed:false,capture};
  };
  const apply=(d:NonNullable<typeof drag>,delta:number)=>{
   if(!delta&&!d.changed)return;d.changed=true;
   if(d.index===-1){
    const percent=Math.max(15,Math.min(100,Math.round(d.outer+delta/d.available*100)));
    d.table.dataset.tableOuterWidth=String(percent);d.table.style.width=percent+'%';
   }else{
    const next=resizeTableColumns(d.initial,d.index,delta/d.total*100);
    d.table.dataset.columnWidths=next.map(v=>v.toFixed(4)).join(',');
    for(const row of Array.from(d.table.rows))for(const cell of Array.from(row.cells))cell.style.width=next[cell.cellIndex]+'%';
   }
  };
  const begin=(e:PointerEvent,table:HTMLTableElement,index:number,capture:HTMLElement)=>{
   if(e.button!==0||drag||!host.contains(table))return;
   const next=measure(table,index,capture,e.pointerId,e.clientX);if(!next)return;
   e.preventDefault();e.stopPropagation();if(active!==table)clear();drag=next;active=table;
   host.style.cursor='col-resize';layer.dataset.resizing='true';try{capture.setPointerCapture(e.pointerId);}catch{}
  };
  const move=(e:PointerEvent)=>{
   if(drag){if(e.pointerId!==drag.pointer)return;e.preventDefault();apply(drag,e.clientX-drag.start);paint();return;}
   const target=e.target instanceof Element?e.target:null;if(layer.contains(target))return;
   const table=target?.closest<HTMLTableElement>('table[data-table-borders]');
   if(table&&host.contains(table)){if(active!==table)clear();active=table;paint();host.style.cursor=tableResizeHit(host,target,e.clientX,e.clientY)?'col-resize':'';}
   else if(active){clear();host.style.cursor='';}
  };
  const finish=(e:PointerEvent)=>{
   if(!drag||e.pointerId!==drag.pointer)return;const d=drag;drag=null;host.style.cursor='';delete layer.dataset.resizing;
   if(d.capture.hasPointerCapture(d.pointer))d.capture.releasePointerCapture(d.pointer);
   if(d.changed&&host.contains(d.table))latest.current();paint();
  };
  const down=(e:PointerEvent)=>{const hit=tableResizeHit(host,e.target,e.clientX,e.clientY);if(hit)begin(e,hit.table,hit.index,host);};
  const selectionChanged=()=>{if(drag)return;const node=getSelection()?.anchorNode;const cell=(node instanceof Element?node:node?.parentElement)?.closest<HTMLTableElement>('table[data-table-borders]');if(cell&&host.contains(cell)){if(active!==cell)clear();active=cell;paint();}};
  document.addEventListener('selectionchange',selectionChanged);
  const observer=new ResizeObserver(()=>paint());observer.observe(host);
  host.addEventListener('pointerdown',down,true);
  document.addEventListener('pointermove',move,{capture:true,passive:false});
  document.addEventListener('pointerup',finish,true);document.addEventListener('pointercancel',finish,true);document.addEventListener('lostpointercapture',finish,true);
  window.addEventListener('scroll',paint,true);window.addEventListener('resize',paint);
  return()=>{document.removeEventListener('selectionchange',selectionChanged);observer.disconnect();host.removeEventListener('pointerdown',down,true);document.removeEventListener('pointermove',move,true);document.removeEventListener('pointerup',finish,true);document.removeEventListener('pointercancel',finish,true);document.removeEventListener('lostpointercapture',finish,true);window.removeEventListener('scroll',paint,true);window.removeEventListener('resize',paint);layer.remove();host.style.cursor='';};
 },[root]);
}
