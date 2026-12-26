// Shared catalog strings only. Never interpolate typed answers or account data into markup.
;(() => {
const address = 'profiprofit.com@gmail.com'
const trigger=document.querySelector('[data-feedback-trigger]')
if(!trigger) return
const modal=document.createElement('dialog')
modal.id='pp-feedback'
modal.classList.add('pp-inset-scroll')
modal.setAttribute('aria-labelledby','feedback-heading')
document.body.append(modal)
const tr=key=>window.ppSharedMessage('feedback.'+key)
function updateLabel(){trigger.querySelector('span').textContent=tr('title')}
updateLabel()
window.addEventListener('profiprofit:language',updateLabel)
function diagnostics(){
 const rows=[tr('technical')]
 const section=['dashboard','students','materials','settings'].find(id=>
  document.getElementById('tab-'+id)?.classList.contains('hidden')===false)
 if(section) rows.push(tr('section')+': '+window.ppSharedMessage(section==='settings'?'settings.title':'navigation.'+section))
 const ua=navigator.userAgent
 const browser=/Edg/i.test(ua)?'Edge':/Firefox|FxiOS/i.test(ua)?'Firefox':/OPR\//.test(ua)?'Opera':/Chrome|CriOS/.test(ua)?'Chrome':/Safari/.test(ua)?'Safari':''
 if(browser) rows.push(tr('browser')+': '+browser)
 const tablet=/iPad|Tablet/.test(ua)||(/Android/.test(ua)&&!/Mobile/.test(ua))||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)
 rows.push(tr('device')+': '+tr(tablet?'tablet':/Mobile|Android|iPhone/.test(ua)?'phone':'desktop'))
 rows.push(tr('language')+': '+window.getLanguage().toUpperCase())
 return rows.join('\n')
}
let t
trigger.onclick=()=>{
 document.getElementById('profile-menu').classList.add('hidden')
 const avatar=document.getElementById('profile-menu-button')
 avatar.setAttribute('aria-expanded','false')
 if(avatar.getClientRects().length) avatar.focus()
 else document.getElementById('pp-mobile-menu')?.focus()
 t=Object.fromEntries('title close back problem idea describe propose optional replyEmail info inspect notice text send sending sent failed email done manual long'.split(' ').map(k=>[k,tr(k)]))
 t.items=['guide','faq','report','suggest'].map(k=>[tr(k),tr(k+'Hint')])
 t.questions=[[0,1,2],[3,4]].map(ids=>ids.map(id=>tr('question'+id)))
 openPanel()
}
const shapes = {
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 11v5m0-9v.4',
 book:'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2-3 4 M12 17h.01',
 bug:'M6 13a6 6 0 0 1 12 0v2a6 6 0 0 1-12 0z M9 7V6a3 3 0 0 1 6 0v1M8 3l2 2m6-2-2 2M3 9l3 2m12 0 3-2M3 14h3m12 0h3M3 20l4-3m10 0 4 3M12 13v8',
 bulb:'M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9z M9 20h6m-5 2h4',
 next:'m9 6 6 6-6 6', close:'M6 6l12 12M6 18 18 6',
 copy:'M9 9h12v12H9z M5 15H3V3h12v2',
}
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${shapes[name]}"/></svg>`
function panel(el, index=-1){
 const home=index===-1
 const title=home?t.title:t.items[index][0]

 const rows=t.items.map(([label,sub],i)=>`
  <button class="choice" data-row="${i}">${icon(['book','help','bug','bulb'][i])}
   <span><strong>${label}</strong><small>${sub}</small></span>${icon('next')}
  </button>`).join('')
 el.innerHTML=`
 <div class="top"><h3 id="feedback-heading">${title}</h3>
 <button class="dismiss" aria-label="${t.close}">${icon('close')}</button></div>
 ${home?rows:draftMarkup(index)}
 <button class="contact email" title="${t.email}" aria-label="${t.email} · ${address}"><span>${address}</span>${icon('copy')}</button>
 <div role="status"></div>`
 if(!home) bindDraft(el,index)
 el.querySelector('.dismiss').onclick=()=>modal.close()
 el.querySelectorAll('.choice').forEach(b=>b.onclick=()=>openPanel(Number(b.dataset.row)))
 const back=el.querySelector('.back')
 if(back) back.onclick=()=>{openPanel(); modal.querySelectorAll('.choice')[index].focus()}
 const contact=el.querySelector('.email')
 if(contact) contact.onclick=()=>copyText(el,address)
}
async function copyText(el,value){
 const status=el.querySelector('[role=status]')
 try {
  await navigator.clipboard.writeText(value)
  status.textContent=t.done
 } catch {
  status.textContent=t.manual
  const fallback=document.createElement('textarea')
  fallback.readOnly=true
  fallback.value=value
  fallback.setAttribute('aria-label',t.manual)
  status.append(fallback)
  fallback.focus()
  fallback.select()
 }
}
function draftMarkup(index){
 t.tech=diagnostics()
 const placeholder=index===2?t.describe:t.propose
 return `<form autocomplete="off">
  ${t.questions[index-2].map((q,i)=>`<label>${q}${i?'':' *'}
    <textarea class="pp-inset-scroll" rows="${i?2:3}" ${i?'':'required'} placeholder="${i?t.optional:placeholder}"></textarea>
   </label>`).join('')}
  <label>${t.replyEmail}
   <input type="email" placeholder="${t.optional}" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="254">
  </label>
  <label class="optin"><input type="checkbox"> ${t.info}</label>
  <details><summary>${icon('info')}${t.inspect}${icon('next')}</summary><pre>${t.tech}</pre></details>
  <small id="feedback-privacy">${t.notice}</small>
  <div class="delivery" aria-live="polite"></div>
  <div class="actions">
   <button type="button" class="back">← ${t.back}</button>
   <button type="button" class="copy" disabled>${icon('copy')}${t.text}</button>
   <button type="submit" aria-describedby="feedback-privacy" class="compose" disabled>${t.send}</button>
  </div>
 </form>`
}
function bindDraft(el,index){
 const form=el.querySelector('form')
 const fields=[...form.querySelectorAll('textarea')]
 const subject='ProfiProfit — '+(index===2?t.problem:t.idea)
 const copyButton=form.querySelector('.copy')
 const sendButton=form.querySelector('.compose')
 const email=form.querySelector('input[type=email]')
 const tech=form.querySelector('input[type=checkbox]')
 function body(){
  const answers=fields.map((field,i)=>{
   const value=field.value.trim()
   return value?t.questions[index-2][i]+'\n'+value:''
  }).filter(Boolean)
  if(email.value.trim()) answers.push(t.replyEmail+': '+email.value.trim())
  if(tech.checked) answers.push('---\n'+t.tech)
  return answers.join('\n\n')
 }
 const delivery=form.querySelector('.delivery')
 let pending=false, sent=false
 function refresh(){
  const empty=!fields[0].value.trim()
  copyButton.disabled=empty
  sendButton.disabled=empty||pending||sent
  sendButton.textContent=pending?t.sending:sent?'✓ '+t.sent:t.send
  sendButton.classList.toggle('success',sent)
  email.readOnly=pending
  tech.disabled=pending
  fields.forEach(field=>field.readOnly=pending)
  form.querySelector('.back').disabled=pending
 }
 form.oninput=()=>{
  sent=false
  delivery.textContent=''
  el.querySelector('[role=status]').replaceChildren()
  refresh()
 }
 copyButton.onclick=()=>copyText(el,subject+'\n\n'+body())
 form.onsubmit=async e=>{
  e.preventDefault()
  if(pending||sent||!fields[0].value.trim()) return
  pending=true
  delivery.classList.remove('error')
  delivery.textContent=t.sending
  el.querySelector('[role=status]').replaceChildren()
  refresh()
  const message=subject+'\n\n'+body()
  const tooLong=message.length>4096
  try {
   if(!tooLong){
    const {data,error}=await supabaseClient.functions.invoke('support-feedback',{
     body:{message}, signal:AbortSignal.timeout(15000)
    })
    sent=!error && data?.sent===true
   }
  } catch { sent=false }
  if(!form.isConnected) return
  pending=false
  delivery.textContent=sent?t.sent:tooLong?t.long:t.failed
  delivery.classList.toggle('error',!sent)
  refresh()
 }
}
modal.onclose=()=>modal.replaceChildren()
function openPanel(i){
 if(i===0||i===1){
  modal.close()
  openHelp()
  const anchor=i===0?'guide.gettingStarted.title':'guide.teacherTelegram.title'
  const heading=document.querySelector('[data-guide-message="'+anchor+'"]')?.closest('h3')
  if(heading){
   heading.tabIndex=-1
   heading.focus({preventScroll:true})
   if(i===0) document.querySelector('#help-modal .app-card').scrollTop=0
   else heading.scrollIntoView({block:'start'})
  }
  return
 }
 panel(modal,i)
 modal.scrollTop=0
 if(!modal.open)modal.showModal()
 modal.querySelector('.dismiss').focus()
}
modal.onclick=e=>{
 const b=modal.getBoundingClientRect()
 if(e.target===modal&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)) modal.close()
}
})()
