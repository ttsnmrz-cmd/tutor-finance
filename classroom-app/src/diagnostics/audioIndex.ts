import type {DiagnosticTest} from './model';

// Teacher-only attachment index. Never part of Diagnostic Exchange or answer drafts.
export type AudioFile = {path:string; name:string};
export type AudioIndex = Record<string, AudioFile>;

export function retainDiagnosticAudio(previous:DiagnosticTest, next:DiagnosticTest, audio?:AudioIndex) {
  if (!audio) return;
  const retained:AudioIndex={};
  if (previous.catalogId!==next.catalogId || previous.language!==next.language) return retained;
  for (const [id,file] of Object.entries(audio)) {
    const source=previous.exercises.find(item=>item.id===id);
    if (!source) continue;
    const match=next.exercises.find(item=>item.id===id);
    if (match) {
      retained[id]=file;
      continue;
    }
    // A regenerated ID is safe only when the number is unique in both revisions
    // and the new exercise did not inherit another exercise's ID.
    const candidates=next.exercises.filter(item=>item.number===source.number);
    if (candidates.length===1 && previous.exercises.filter(item=>item.number===source.number).length===1
      && !previous.exercises.some(item=>item.id===candidates[0].id)) {
      retained[candidates[0].id]=file;
    }
  }
  return retained;
}
