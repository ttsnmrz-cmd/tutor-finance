// Pure message and status logic, shared with node tests.
const clean=(value,fallback)=>Array.from(String(value||fallback).replace(/[\r\n\u0000-\u001f]/g," ").trim()).slice(0,240).join("")||fallback;
export function currentEvent(e,h){
 if(!h||h.unassigned_at)return false;
 const matches=(value)=>typeof value==="string"&&Date.parse(value)===Date.parse(e.event_at);
 if(e.event_type==="assigned")return ["assigned","in_progress"].includes(h.status)&&matches(h.assigned_at);
 if(e.event_type==="submitted")return h.status==="submitted"&&matches(h.submitted_at);
 if(e.event_type==="reviewed"||e.event_type==="returned")return h.status===e.event_type&&matches(h.reviewed_at);
 return false;
}
export function homeworkMessage(event,title,student){
 const name=clean(student,"Student"),topic=clean(title,"Homework");
 const labels={
 assigned:["📚 New homework / Новая домашняя работа","Your teacher has assigned homework. / Преподаватель назначил домашнее задание."],
 submitted:["📝 Homework submitted / Домашняя работа сдана",name+" — "+ "Ready for review / Готово к проверке"],
 reviewed:["✅ Homework reviewed / Домашняя работа проверена","Open your homework to see the result. / Откройте домашнее задание, чтобы увидеть результат."],
 returned:["🔄 Homework returned / Домашняя работа возвращена","Your teacher has returned your homework for correction. / Преподаватель вернул работу на доработку."]
 };
 if(!Object.hasOwn(labels,event))throw new Error("Unsupported homework event");
 const [heading,body]=labels[event];
 return heading+"\n\n"+topic+"\n\n"+body+"\n\n"+(event==="submitted"?"ProfiProfit: https://profiprofit.com/students":"Open your personal cabinet → Homework / Откройте личный кабинет → Домашняя работа");
}
