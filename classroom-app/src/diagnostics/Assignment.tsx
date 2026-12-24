import {useEffect,useRef,useState} from 'react';
import {supabase} from '../supabase';
import {t} from '../i18n';
import {DiagnosticDropdown} from './DiagnosticDropdown';
import {diagnosticTeacher,type SavedDiagnostic} from './teacherApi';

export function Assignment({user,prepare,onAssigned,onBusy,disabled}:{
  user:string;prepare:()=>Promise<Pick<SavedDiagnostic,'id'|'revision'>>;
  onAssigned?:()=>void;onBusy?:(busy:boolean)=>void;disabled?:boolean;
}) {
  const [students,setStudents] = useState<{id:string;name:string}[]|null>(null);
  const [student,setStudent] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const request = useRef<string|null>(null);
  useEffect(()=>{
    let active = true;
    void supabase.from('students').select('id,name').eq('teacher_id',user).eq('archived',false).order('name').then(({data,error})=>{
      if (!active) return;
      if (error) setMessage(t('diagnostic.studentFailed'));
      else setStudents(data??[]);
    });
    return ()=>{active=false;};
  },[user]);
  return <form className="pp-diagnostic-actions pp-diagnostic-assignment" onSubmit={async event=>{
    event.preventDefault();
    if (busy||!student) return;
    setBusy(true);onBusy?.(true);
    setMessage('');
    request.current ??= crypto.randomUUID();
    try {
      const {id,revision}=await prepare();
      await diagnosticTeacher(supabase,'assign',{p_id:id,p_student_id:student,p_payload:{requestId:request.current,revision}});
      setMessage(t('diagnostic.assignedSuccess'));
      setStudent('');
      request.current=null;onAssigned?.();
    } catch (error) {
      setMessage(t(error instanceof RangeError?'diagnostic.catalog.limit':(error as {code?:string})?.code==='PT409'?'diagnostic.materialConflict':'diagnostic.studentFailed'));
    }
    finally {setBusy(false);onBusy?.(false);}
  }}>
    <DiagnosticDropdown label={t('diagnostic.student')} disabled={busy||!students?.length}
      value={student} onChange={value=>{setStudent(value);request.current=null;}}
      options={[['',t(students?.length===0?'diagnostic.noStudents':'diagnostic.chooseStudent')],
        ...(students??[]).map((row):[string,string]=>[row.id,row.name])]}/>
    <button type="submit" disabled={disabled||busy||!student}>{t('diagnostic.assign')}</button>
    {message&&<span role="status">{message}</span>}
  </form>;
}
