import type {Plan} from '../planning/model';
import type {PlanRow,VersionRow} from '../planning/api';

export type MaterialSection={id:string;teacher_id:string;parent_id:string|null;title:string;position:number;updated_at:string};
export type LibraryPlan=PlanRow&{section_id:string|null;library_number?:number};
// A library list is not an editable lesson. No exercises, stages or media in this type.
export type MaterialMetadata=Pick<Plan,'title'|'cefr'|'age'|'readiness'|'grammar'|'vocabulary'>&{topicTags?:string[]};
export type LibrarySummary=Omit<LibraryPlan,'body'>&{body:MaterialMetadata};
export function summarizeMaterial(row:PlanRow&{section_id?:string|null;library_number?:number}):LibrarySummary{
 const {title,cefr,age,readiness,grammar,vocabulary}=row.body;
 const topicTags=(row.body as Plan&{topicTags?:string[]}).topicTags;
 return {id:row.id,teacher_id:row.teacher_id,section_id:row.section_id??null,revision:row.revision,updated_at:row.updated_at,library_number:row.library_number,body:{title,cefr,age,readiness,grammar,vocabulary,topicTags}};
}
export interface StudioRepository {
 recoveryKey:string;
 storageKey?:string;
 listMaterials?():Promise<LibrarySummary[]>;
 loadMaterial?(id:string):Promise<PlanRow|null>;
 library():Promise<{drafts:PlanRow[];versions:VersionRow[]}>;
 savePlan(id:string|null,body:Plan,revision:number):Promise<PlanRow>;
 publishPlan?(id:string,revision:number):Promise<VersionRow>;
}
export async function listMaterialSummaries(repo:StudioRepository):Promise<LibrarySummary[]>{return repo.listMaterials?repo.listMaterials():(await repo.library()).drafts.map(summarizeMaterial);}
export async function loadMaterialRow(repo:StudioRepository,id:string):Promise<PlanRow|null>{return repo.loadMaterial?repo.loadMaterial(id):(await repo.library()).drafts.find(row=>row.id===id)??null;}
export interface MaterialsRepository extends StudioRepository {
 listMaterials():Promise<LibrarySummary[]>;
 loadMaterial(id:string):Promise<LibraryPlan|null>;
 sections():Promise<MaterialSection[]>;
 createFolder(title:string,parent:string|null):Promise<void>;
 renameFolder(id:string,title:string):Promise<void>;
 moveFolder(id:string,parent:string|null):Promise<void>;
 deleteMaterial(id:string):Promise<void>;
 moveMaterial(id:string,parent:string|null):Promise<void>;
 createDraft(title:string,parent:string|null,imported?:Plan,importId?:string):Promise<LibraryPlan>;
}
