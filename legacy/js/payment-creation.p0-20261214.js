// A UUID belongs to a payment operation, not to an amount/date combination.
const paymentSubmissions={student:{busy:false,committed:false},add:{busy:false,committed:false},inline:{busy:false,committed:false}};
function paymentText(en,ru){return getLanguage()==='en'?en:ru;}
function paymentMessage(id,en,ru){return window.ppSharedMessage?.(id)??paymentText(en,ru);}
function beginPaymentForm(kind){
  const state=paymentSubmissions[kind];
  if(Object.values(paymentSubmissions).some(s=>s.busy))return false;
  state.committed=false;
  return true;
}
function paymentButton(kind){
  return kind==='add'?document.getElementById('add-payment-submit'):
    kind==='inline'?document.getElementById('inline-payment-submit'):
    document.querySelector('#student-payment-modal [onclick="saveStudentPayment()"]');
}
function paymentBusy(kind,busy){
  const button=paymentButton(kind);
  if(!button)return;
  busy=busy||paymentSubmissions[kind].busy;
  if(busy){
    if(!button.dataset.paymentBusy)button.dataset.paymentLabel=button.innerHTML;
    button.dataset.paymentBusy='1';
    button.disabled=true;
    button.setAttribute('aria-busy','true');
    button.innerHTML='<span aria-hidden="true" class="inline-block w-4 h-4 mr-2 border-2 border-current border-t-transparent rounded-full animate-spin"></span>'+paymentMessage('payments.saving',"Saving…","Сохранение…");
  }else{
    button.innerHTML=button.dataset.paymentLabel||button.innerHTML;
    delete button.dataset.paymentBusy;
    button.removeAttribute('aria-busy');
    button.disabled=paymentSubmissions[kind].busy||paymentSubmissions[kind].committed || (kind==='add'&&!document.getElementById('add-payment-student')?.value);
  }
}
async function submitPayment(kind){
  const state=paymentSubmissions[kind];
  if(Object.values(paymentSubmissions).some(s=>s.busy)||state.committed)return;
  state.busy=true;
  paymentBusy(kind,true);
  try{
    if(!navigator.locks?.request)throw new Error(paymentMessage('payments.currentBrowser',"Open ProfiProfit in a current browser to save payments safely.","Откройте ProfiProfit в актуальном браузере, чтобы безопасно сохранить платёж."));
    const prefix=kind+'-payment';
    const studentField=document.getElementById(prefix+(kind==='add'?'-student':'-id'));
    const amountField=document.getElementById(prefix+'-amount');
    const dateField=document.getElementById(prefix+'-date');
    const details={p_student_id:studentField.value.replace(/^student:/,''),p_amount:Number(amountField.value.trim()),p_date:dateField.value};
    await navigator.locks.request('profiprofit:payment-submit',{ifAvailable:true},async lock=>{
      if(!lock)throw new Error(paymentMessage('payments.otherTab',"A payment is being saved in another tab. Check its result there before trying again.","Платёж сохраняется в другой вкладке. Сначала проверьте результат там."));
      const {data:{session},error}=await supabaseClient.auth.getSession();
      if(error||!session?.user?.id||!session.access_token)throw new Error(paymentMessage('payments.sessionExpired',"Your session expired. Sign in again.","Сессия истекла. Войдите снова."));
      const storageKey='pp-payment-operation:v2:'+session.user.id;
      let pending;
      let legacyKeys;
      try{
        const legacyPrefix='pp-payment-operation:v1:'+session.user.id+':';
        legacyKeys=['student','add'].map(form=>legacyPrefix+form).filter(key=>sessionStorage.getItem(key));
        const records=[localStorage.getItem(storageKey),...legacyKeys.map(key=>sessionStorage.getItem(key))].filter(Boolean).map(record=>JSON.parse(record));
        if(records.some(record=>!record?.id||!record.details))throw new Error('Invalid stored operation');
        pending=records[0];
        if(records.some(record=>record.id!==pending.id))throw new Error('Multiple pending operations');
        if(legacyKeys.length){
          localStorage.setItem(storageKey,JSON.stringify(pending));
          for(const key of legacyKeys)sessionStorage.removeItem(key);
        }
      }catch{
        throw new Error(paymentMessage('payments.recoveryUnsafe',"Cannot safely recover the payment. Keep this browser’s data and check the payment history before trying again.","Не удалось безопасно восстановить платёж. Сохраните данные браузера и проверьте историю платежей перед повтором."));
      }
      if(pending){
        const original=students.find(s=>String(s.id)===pending.details.p_student_id);
        if(original&&(pending.currency??null)!==(original.currency??null)){
          offerPaymentRecovery(pending,paymentMessage('payments.recoveryUnsafe',"Cannot safely recover the payment. Keep this browser’s data and check the payment history before trying again.","Не удалось безопасно восстановить платёж. Сохраните данные браузера и проверьте историю платежей перед повтором."));
          return;
        }
      }
      if(pending&&(pending.details.p_student_id!==details.p_student_id||pending.details.p_amount!==details.p_amount||pending.details.p_date!==details.p_date)){
        const original=students.find(s=>String(s.id)===pending.details.p_student_id);
        if(!original){
          offerPaymentRecovery(pending,paymentMessage('payments.studentUnavailable',"The original student is unavailable. Check the pending payment.","Исходный ученик недоступен. Проверьте неподтверждённый платёж."));
          return;
        }
        if(kind==='inline'&&pending.details.p_student_id!==details.p_student_id){
          offerPaymentRecovery(pending,paymentMessage('payments.previousOtherStudent',"A payment for another student is unconfirmed. Check its result before adding this payment.","Не подтверждён платёж другого ученика. Проверьте его результат перед внесением этой оплаты."));
          return;
        }
        const prefixed='student:'+pending.details.p_student_id;
        studentField.value=kind==='add'&&Array.from(studentField.options||[]).some(o=>o.value===prefixed)?prefixed:pending.details.p_student_id;
        if(typeof updatePaymentCurrency==='function')updatePaymentCurrency(kind,pending.details.p_student_id);
        amountField.value=String(pending.details.p_amount);
        dateField.value=pending.details.p_date;
        if(kind==='student')document.getElementById('student-payment-name').textContent=original.name;
        offerPaymentRecovery(pending,paymentMessage('payments.previousUnconfirmed',"A previous payment is unconfirmed. Its student, amount and date have been restored. Review them and press Save to check that payment.","Предыдущий платёж не подтверждён. Ученик, сумма и дата восстановлены. Проверьте их и нажмите «Сохранить», чтобы уточнить результат."));
        return null;
      }
      const hasStudent=students.some(s=>String(s.id)===details.p_student_id);
      if(pending&&!hasStudent){
        offerPaymentRecovery(pending,paymentMessage('payments.studentUnavailable',"The original student is unavailable. Check the pending payment.","Исходный ученик недоступен. Проверьте неподтверждённый платёж."));
        return;
      }
      if(!hasStudent||!Number.isFinite(details.p_amount)||details.p_amount===0||!details.p_date){
        throw new Error(paymentMessage('payments.requiredFields',"Select a student, a non-zero amount and a date.","Выберите ученика, ненулевую сумму и дату."));
      }
      const operation=pending||{id:crypto.randomUUID(),details,currency:students.find(s=>String(s.id)===details.p_student_id)?.currency??null};
      if(!pending){
        try{localStorage.setItem(storageKey,JSON.stringify(operation));}
        catch{throw new Error(paymentMessage('payments.operationNotRetained',"Could not retain the payment operation. Nothing was sent.","Не удалось сохранить ключ операции. Платёж не отправлен."));}
      }
      let response;
      try{
        const currencyAware=Object.hasOwn(operation,'currency');
        response=await db(currencyAware?'/rpc/create_payment_in_currency_once':'/rpc/create_payment_once',{
          method:'POST',headers:{...headers,Authorization:'Bearer '+session.access_token},
          body:JSON.stringify({p_operation_id:operation.id,...operation.details,...(currencyAware?{p_expected_currency:operation.currency}:{})})
        });
      }catch(error){
        let code;
        try{code=JSON.parse(error.message).code;}catch{}
        // A rejection of a retry does not rule out an earlier successful write.
        if(!pending&&['22003','22007','22008','22P02','23502','23503','23514','42501','PGRST202'].includes(code)){
          try{localStorage.removeItem(storageKey);}catch{}
          throw error;
        }
        offerPaymentRecovery(operation);
        return;
      }
      const payment=Array.isArray(response)?response[0]:response;
      if(!payment?.id){
        offerPaymentRecovery(operation);
        return;
      }
      state.committed=true;
      if(kind==='inline')amountField.value='';
      try{localStorage.removeItem(storageKey);}catch{/* Keeping the original key is safer than issuing a new one. */}
      const warning=await paymentNotificationWarning(payment.id);
      try{
        if(kind!=='inline')closeModal(kind==='add'?'add-modal':'student-payment-modal');
        await loadData();
        renderStudents();
        if(kind==='inline')state.committed=false;
        if(kind==='student')document.getElementById('detail-'+(payment.student_id||details.p_student_id))?.classList.remove('hidden');
      }catch{
        showError(new Error(paymentMessage('payments.savedRefreshFailed',"Payment saved. Could not refresh the screen; reload the page. Do not enter the payment again.","Платёж сохранён. Не удалось обновить экран; перезагрузите страницу. Повторно вносить платёж не нужно.")));
      }
      if(warning)showPaymentWarning(warning);
    });
  }catch(error){
    showError(error);
  }finally{
    state.busy=false;
    paymentBusy(kind,false);
  }
}

async function paymentNotificationWarning(paymentId){
  try{
    const {error,data}=await supabaseClient.functions.invoke('notify-payment',{body:{payment_id:String(paymentId)}});
    if(!error&&!data?.errors?.length)return '';
  }catch{}
  return paymentMessage('payments.telegramUnconfirmed',"Payment saved. Telegram delivery could not be confirmed.","Платёж сохранён. Доставку уведомления в Telegram подтвердить не удалось.");
}

function offerPaymentRecovery(operation,message=paymentMessage('payments.resultUnconfirmed',"Payment result is unconfirmed. Retry the same payment or check and close the attempt.","Результат не подтверждён. Повторите тот же платёж или проверьте и закройте попытку.")){
  showPaymentWarning(message,()=>void reconcilePendingPayment(operation.id));
}

async function reconcilePendingPayment(operationId){
  if(Object.values(paymentSubmissions).some(state=>state.busy))return;
  if(!window.confirm(paymentMessage('payments.checkConfirmation',"Check this payment? If it was not saved, the server will close this attempt so it cannot create a payment later.","Проверить платёж? Если он не сохранён, сервер закроет эту попытку, и она больше не сможет создать платёж.")))return;
  try{
    await navigator.locks.request('profiprofit:payment-submit',{ifAvailable:true},async lock=>{
      if(!lock)throw new Error('Payment lock unavailable');
      const {data:{session},error}=await supabaseClient.auth.getSession();
      if(error||!session?.user?.id||!session.access_token)throw new Error('Payment session unavailable');
      const key='pp-payment-operation:v2:'+session.user.id;
      const pending=JSON.parse(localStorage.getItem(key)||'null');
      if(pending?.id!==operationId){
        showPaymentWarning(paymentMessage('payments.noLongerPending',"This operation is no longer pending in this account. Check payment history.","Эта операция больше не ожидает проверки в текущей учётной записи. Проверьте историю платежей."));
        return;
      }
      const result=await db('/rpc/reconcile_payment_operation',{
        method:'POST',headers:{...headers,Authorization:'Bearer '+session.access_token},
        body:JSON.stringify({p_operation_id:operationId})
      });
      if(!['saved','removed','cancelled'].includes(result?.status)||(result.status==='saved'&&!result.id))throw new Error('Payment recovery result not confirmed');
      localStorage.removeItem(key);
      if(result.status==='saved'){
        for(const [kind,state] of Object.entries(paymentSubmissions)){
          state.committed=true;
          paymentBusy(kind,false);
        }
        const warning=await paymentNotificationWarning(result.id);
        try{
          closeModal('add-modal');
          closeModal('student-payment-modal');
          await loadData();
          renderStudents();
          paymentSubmissions.inline.committed=false;
          paymentBusy('inline',false);
        }catch{
          showPaymentWarning(paymentMessage('payments.found',"Payment found. Reload the page to refresh the history.","Платёж найден. Перезагрузите страницу, чтобы обновить историю.")+(warning?' '+warning:''));
          return;
        }
        showPaymentWarning(warning||paymentMessage('payments.originalSaved',"The original payment was saved. Open a new form for another payment.","Исходный платёж сохранён. Для нового платежа откройте форму заново."));
      }else{
        showPaymentWarning(result.status==='removed'
          ?paymentMessage('payments.originalRemoved',"The original payment was previously removed. This attempt is closed.","Исходный платёж ранее удалён. Эта попытка закрыта.")
          :paymentMessage('payments.notRecorded',"No payment was recorded. The server closed this attempt. You can enter a new payment.","Платёж не был записан. Сервер закрыл эту попытку. Теперь можно внести новый платёж."));
      }
    });
  }catch{
    offerPaymentRecovery({id:operationId},paymentMessage('payments.retryCheck',"Could not confirm the result. The original key is kept. Check the payment again when connected.","Результат не подтверждён. Исходный ключ сохранён. Проверьте платёж ещё раз после восстановления связи."));
  }
}

function showPaymentWarning(message,recover){
  document.getElementById('payment-warning')?.remove();
  const notice=document.createElement('div');
  notice.id='payment-warning';
  notice.className='app-card rounded-xl p-4';
  notice.setAttribute('role','status');
  Object.assign(notice.style,{position:'fixed',bottom:'1rem',right:'1rem',maxWidth:'min(24rem, calc(100vw - 2rem))',zIndex:'1000'});
  const text=document.createElement('span');
  text.textContent=message;
  const close=document.createElement('button');
  close.type='button';
  close.className='soft-input rounded-lg px-3 py-1';
  close.textContent=paymentMessage('payments.dismiss',"Dismiss","Закрыть");
  close.onclick=()=>notice.remove();
  notice.append(text,document.createTextNode(' '));
  if(recover){
    const check=document.createElement('button');
    check.type='button';
    check.className=close.className;
    check.textContent=paymentMessage('payments.checkPending',"Check pending payment","Проверить платёж");
    check.onclick=recover;
    notice.append(check,document.createTextNode(' '));
  }
  notice.append(close);
  document.body.append(notice);
}
