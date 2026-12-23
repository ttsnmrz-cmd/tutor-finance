import type {AudioIndex} from './audioIndex';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {DiagnosticPackage} from './model';

export type MaterialSummary = {id:string;title:string;updatedAt:string};
export type SavedDiagnostic = {id:string;revision:number;package:DiagnosticPackage;audio?:AudioIndex};

export async function diagnosticTeacher<T>(client:SupabaseClient,action:string,args:{
  p_id?:string;p_student_id?:string;p_payload?:unknown;
} = {}):Promise<T> {
  const {data,error} = await client.rpc('diagnostic_teacher',{p_action:action,...args});
  if (error) throw error;
  return data as T;
}

export function downloadDiagnostic(content:string, filename:string, type='application/json') {
  const url = URL.createObjectURL(new Blob([content],{type}));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),0);
}
