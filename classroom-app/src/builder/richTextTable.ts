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
  let drag:{table:HTMLTableElement;index:number;pointer:number;start:number;total:number;available:number;initial:number[];outer:number;changed:boolean}|null=null;
  const hit=(e:PointerEvent)=>tableResizeHit(host,e.target,e.clientX,e.clientY);
  const move=(e:PointerEvent)=>{
   if(!drag){host.style.cursor=hit(e)?'col-resize':'';return;}
   if(e.pointerId!==drag.pointer)return;
   e.preventDefault();const d=drag,delta=e.clientX-d.start;
   if(!delta&&!d.changed)return;
   d.changed=true;
   if(d.index===-1){
    const percent=Math.max(15,Math.min(100,Math.round(d.outer+delta/d.available*100)));
    d.table.dataset.tableOuterWidth=String(percent);d.table.style.width=percent+'%';
   }else{
    const next=resizeTableColumns(d.initial,d.index,delta/d.total*100);
    d.table.dataset.columnWidths=next.map(v=>v.toFixed(4)).join(',');
    for(const row of Array.from(d.table.rows))for(const cell of Array.from(row.cells))cell.style.width=next[cell.cellIndex]+'%';
   }
  };
  const finish=(e:PointerEvent)=>{
   if(!drag||e.pointerId!==drag.pointer)return;
   const d=drag;drag=null;host.style.cursor='';
   if(host.hasPointerCapture(d.pointer))host.releasePointerCapture(d.pointer);
   if(d.changed&&host.contains(d.table))latest.current();
  };
  const down=(e:PointerEvent)=>{
   if(e.button!==0||drag)return;const found=hit(e);if(!found)return;
   const {table,index}=found,cells=Array.from(table.rows[0]?.cells||[]);
   const widths=cells.map(c=>c.getBoundingClientRect().width),total=widths.reduce((a,b)=>a+b,0);
   const parent=table.parentElement;if(!parent||!total)return;
   const style=getComputedStyle(parent),available=parent.clientWidth-parseFloat(style.paddingLeft||'0')-parseFloat(style.paddingRight||'0');
   if(!(available>0))return;
   e.preventDefault();e.stopPropagation();
   drag={table,index,pointer:e.pointerId,start:e.clientX,total,available,initial:widths.map(w=>w/total*100),outer:table.getBoundingClientRect().width/available*100,changed:false};
   host.style.cursor='col-resize';try{host.setPointerCapture(e.pointerId);}catch{}
  };
  const leave=()=>{if(!drag)host.style.cursor='';};
  host.addEventListener('pointerdown',down);host.addEventListener('pointermove',move);host.addEventListener('pointerleave',leave);
  host.addEventListener('pointerup',finish);host.addEventListener('pointercancel',finish);host.addEventListener('lostpointercapture',finish);
  return()=>{host.removeEventListener('pointerdown',down);host.removeEventListener('pointermove',move);host.removeEventListener('pointerleave',leave);host.removeEventListener('pointerup',finish);host.removeEventListener('pointercancel',finish);host.removeEventListener('lostpointercapture',finish);host.style.cursor='';};
 },[root]);
}
