import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import test, {type TestContext} from 'node:test';
import type {Request} from 'express';
import {sequelize} from '../../../config/database.js';
import {migrateFirstVisitDrafts, migratePatientHistory, requiredMigrationNames} from '../../../database/standardMigrations.js';
import Tenant from '../../auth/models/tenant.model.js';
import TenantUser from '../../auth/models/tenantUser.model.js';
import StructureUser from '../../auth/models/structureUser.model.js';
import User from '../../auth/models/user.model.js';
import Patient from '../../patients/models/patient.model.js';
import {CarePath, CarePathMember, ClinicalAudit} from '../models/clinical.model.js';
import {FirstVisitDraft} from '../models/firstVisitDraft.model.js';
import {VisitWorkspace} from '../models/visitWorkspace.model.js';
import {validateVisitWorkspace} from '../services/visitWorkspace.policy.js';
import {getVisitWorkspace, saveVisitWorkspace} from '../services/visitWorkspace.service.js';
import {migrateFirstVisitTenant} from '../services/firstVisit.migration.js';
import {validateFirstVisit} from '../services/firstVisit.policy.js';
import {getFirstVisit, saveFirstVisit} from '../services/firstVisit.service.js';

const userId = randomUUID(), patientId = randomUUID(), pathId = randomUUID(), problemId = randomUUID(), findingId = randomUUID();
const schema = 'rehablo_11111111111141118111111111111111';
const context = {location: 'Spalla destra', domains: ['Muscoloscheletrico'], reason: 'Dolore o sintomo'};
function visit() {
    const finding = {id:findingId, tool:'pain', label:'Dolore', fields:{intensity:'0'} as Record<string,string>, context:{...context}};
    return {selectedProblemId: problemId, problems: [{id:problemId, ...context, story:'Quando sollevo il braccio',
        goal:'Pettinarmi', findings:[finding]}]};
}

function fixture(t: TestContext) {
    const req = {tenantSchema:schema,user:{id:userId,tid:randomUUID(),sid:randomUUID(),actor:'staff'}} as Request;
    const path = {id:pathId,patientId,kind:'REHAB',status:'ACTIVE',ownerUserId:userId};
    const settings = {enabled:true, revoked:false, patientVisible:true, level:'CLINICAL'};
    const transaction = {LOCK:{SHARE:'SHARE', UPDATE:'UPDATE'}};
    const drafts = new Map<string,any>(), audits:unknown[] = [];
    t.mock.method(sequelize,'transaction',((run:Function)=>run(transaction)) as any);
    const row = (data:Record<string,unknown>)=>({get:(key:string)=>data[key]});
    t.mock.method(TenantUser,'findOne',async()=>row({role:'THERAPIST'}));
    t.mock.method(StructureUser,'findOne',async()=>row({role:null}));
    t.mock.method(User,'findByPk',async()=>row({isActive:true}));
    t.mock.method(Tenant,'findByPk',async()=>row({featureFlags:{clinical:{enabled:settings.enabled}}}));
    t.mock.method(CarePath,'schema',()=>({findOne:async({where,lock,transaction:tx}:any)=>{
        if (tx) assert.equal(lock,transaction.LOCK.UPDATE);
        return where.id === pathId ? path : null;
    }}));
    t.mock.method(Patient,'schema',()=>({findOne:async()=>settings.patientVisible ? {id:patientId} : null}));
    t.mock.method(CarePathMember,'schema',()=>({findOne:async()=>settings.revoked ? null : {level:settings.level}}));
    t.mock.method(ClinicalAudit,'schema',()=>({create:async(values:any)=>audits.push(values)}));
    t.mock.method(FirstVisitDraft,'schema',(tenantSchema: string)=>({
        findOne:async({where}:any)=>drafts.get([tenantSchema,where.carePathId,where.authorUserId].join('/')),
        create:async(values:any)=>{
            const key=[tenantSchema,values.carePathId,values.authorUserId].join('/');
            assert.ok(!drafts.has(key));
            const row={...values,createdAt:new Date('2026-02-01T10:00:00Z'),update:async(changes:any)=>Object.assign(row,changes)};
            drafts.set(key,row);
            return row;
        }
    }));
    const workspaces=new Map<string,any>();
    t.mock.method(VisitWorkspace,'schema',(tenantSchema: string)=>({
        findOne:async({where}:any)=>workspaces.get([tenantSchema,where.carePathId,where.authorUserId].join('/')),
        create:async(values:any)=>{
            const key=[tenantSchema,values.carePathId,values.authorUserId].join('/');
            assert.ok(!workspaces.has(key));
            const row={...values,update:async(changes:any)=>Object.assign(row,changes)};
            workspaces.set(key,row);
            return row;
        }
    }));
    return {req,path,settings,drafts,audits,workspaces};
}

function workspaceData() {
    const id='visit-1', pid='p1';
    const empty={id:pid,title:'',location:'Spalla',domains:['Muscoloscheletrico'],reason:'Dolore o sintomo',story:'',goal:'',findings:[]};
    return {workspace:{version:1,visits:[{id,index:1,date:'2026-12-04T10:00:00Z',selected:pid,problems:[empty],shared:[]}],
        treatment:{goals:[{id:'goal-1',target:'Riportare la spesa a casa'}]}},
        buffers:{['rehablo.visit.tool-draft.v1.'+JSON.stringify([id,pid,'rom',''])]:JSON.stringify({angle:0,side:'right'}),
            'rehablo.clinicalVisit.preferredTools.v1':'["rom","strength"]',
            'rehablo.privateHistory.v1.chart':JSON.stringify({salt:Buffer.alloc(16,1).toString('base64'),iv:Buffer.alloc(12,2).toString('base64'),data:Buffer.alloc(42,3).toString('base64')})} as Record<string,string>};
}

test('a complete workspace offers the previous private draft only before the first full save',async t=>{
    const {req,drafts,workspaces,audits}=fixture(t);
    assert.deepEqual(await getVisitWorkspace(req,pathId,patientId),{patientId,pathId,canEdit:true,version:0,firstVisitVersion:0,data:null});
    const first=visit();
    await saveFirstVisit(req,pathId,patientId,{expectedVersion:0,data:first});
    const migration=await getVisitWorkspace(req,pathId,patientId);
    assert.deepEqual(migration.firstVisit,first);
    assert.equal(migration.firstVisitVersion,1);
    assert.equal(migration.firstVisitCreatedAt,'2026-02-01T10:00:00.000Z');
    assert.equal(workspaces.size,0);
    const data=workspaceData();
    const saved=await saveVisitWorkspace(req,pathId,patientId,{expectedVersion:0,expectedFirstVisitVersion:1,data});
    assert.deepEqual(saved,{patientId,pathId,canEdit:true,version:1,data});
    assert.deepEqual(await saveVisitWorkspace(req,pathId,patientId,{expectedVersion:0,expectedFirstVisitVersion:1,data}),saved);
    assert.deepEqual(await getVisitWorkspace(req,pathId,patientId),saved);
    assert.equal((await getFirstVisit(req,pathId,patientId)).version,1); assert.equal(drafts.size,1);
    assert.equal(audits.length,2);
    const changed=structuredClone(data);changed.workspace.treatment.goals[0].target='Nuovo obiettivo';
    await assert.rejects(saveVisitWorkspace(req,pathId,patientId,{expectedVersion:0,data:changed}),(err:any)=>err.code==='VERSION_CONFLICT');
    assert.equal((await saveVisitWorkspace(req,pathId,patientId,{expectedVersion:1,data:changed})).version,2);
});

test('full workspace and migration source respect tenant, patient, author, role and clinical path access',async t=>{
    const {req,settings,path}=fixture(t);
    const payload={expectedVersion:0,expectedFirstVisitVersion:1,data:workspaceData()};
    await saveFirstVisit(req,pathId,patientId,{expectedVersion:0,data:visit()});
    await saveVisitWorkspace(req,pathId,patientId,payload);
    const other={...req,user:{...req.user,id:randomUUID()}} as Request;
    for (const actor of [other,{...req,tenantSchema:'rehablo_22222222222242228222222222222222'} as Request]) {
        const view=await getVisitWorkspace(actor,pathId,patientId);
        assert.equal(view.data,null);assert.equal(view.firstVisit,undefined);
    }
    await assert.rejects(getVisitWorkspace(req,pathId,randomUUID()),(err:any)=>err.statusCode===404);
    settings.level='OPERATIONAL'; await assert.rejects(getVisitWorkspace(req,pathId,patientId),(err:any)=>err.statusCode===404);
    settings.level='CLINICAL'; settings.revoked=true;
    await assert.rejects(saveVisitWorkspace(req,pathId,patientId,payload),(err:any)=>err.statusCode===404);
    settings.revoked=false;settings.enabled=false;
    assert.equal((await getVisitWorkspace(req,pathId,patientId)).canEdit,false);
    await assert.rejects(saveVisitWorkspace(req,pathId,patientId,payload),(err:any)=>err.statusCode===403);
    settings.enabled=true; path.status='SUSPENDED';
    assert.equal((await getVisitWorkspace(req,pathId,patientId)).canEdit,false);
});

test('cutover cannot discard a legacy save between opening and importing; old tabs cannot write after cutover',async t=>{
    const {req,workspaces}=fixture(t), first=visit(), full=workspaceData();
    const initial=await getVisitWorkspace(req,pathId,patientId);
    assert.equal(initial.firstVisitVersion,0);
    await saveFirstVisit(req,pathId,patientId,{expectedVersion:0,data:first});
    const transfer=(expectedFirstVisitVersion?: number)=>saveVisitWorkspace(req,pathId,patientId,{expectedVersion:0,expectedFirstVisitVersion,data:full});
    await assert.rejects(transfer(0),(e:any)=>e.code==='VERSION_CONFLICT');
    await assert.rejects(transfer(),(e:any)=>e.code==='VERSION_CONFLICT');
    const read=await getVisitWorkspace(req,pathId,patientId);assert.equal(read.firstVisitVersion,1);
    first.problems[0].goal='Modificato nella vecchia scheda';
    await saveFirstVisit(req,pathId,patientId,{expectedVersion:1,data:first});
    await assert.rejects(transfer(1),(e:any)=>e.code==='VERSION_CONFLICT');assert.equal(workspaces.size,0);
    assert.equal((await getVisitWorkspace(req,pathId,patientId)).firstVisit?.problems[0].goal,first.problems[0].goal);
    assert.equal((await transfer(2)).version,1);assert.equal((await transfer(2)).version,1);
    const legacy=await getFirstVisit(req,pathId,patientId);assert.equal(legacy.version,2);assert.equal(legacy.canEdit,false);
    await assert.rejects(saveFirstVisit(req,pathId,patientId,{expectedVersion:2,data:first}),(e:any)=>e.code==='VISIT_WORKSPACE_ACTIVE' && e.statusCode===409);
    assert.equal((await getFirstVisit(req,pathId,patientId)).version,2);
});

test('runtime data round-trips drafts, private ciphertext, treatment and reevaluations with the same problem',()=>{
    const data=workspaceData();
    data.workspace.visits.push({...structuredClone(data.workspace.visits[0]),id:'visit-2',index:2});
    Object.assign(data.workspace.visits[0],{closed:'2026-12-04T10:12:00Z'});
    const roles=[{toolId:'pain',id:'f1',at:null,details:[['Intensità','0']]},{toolId:'skin',id:'f2',marks:[{faceIndices:[0,1]}]}];
    Object.assign(data.workspace.visits[1].problems[0],{findings:roles});
    assert.deepEqual(validateVisitWorkspace(data),data);
});

test('a visit can be closed and followed up while its dated findings, shared history and goals stay fixed',async t=>{
    const {req}=fixture(t);
    const data:any=workspaceData();
    const visit=data.workspace.visits[0];
    visit.problems[0].findings=[{id:'reported',at:null,toolId:'pain',details:[],problemContext:context}];
    visit.shared=[{id:'history1',sharedHistory:true,toolId:'history',details:[]}];
    const save=(expectedVersion:number,body:any)=>saveVisitWorkspace(req,pathId,patientId,{expectedVersion,data:structuredClone(body)});
    await save(0,data);
    visit.closed='2026-12-04T11:00:00Z'; visit.conclusion='Riprendere il movimento';
    visit.goalSnapshot={p1:[{target:'Vestirsi senza dolore'}]};
    await save(1,data);
    const immutable=structuredClone(visit);
    data.workspace.visits.push({id:'control',index:2,date:'2026-12-05',closed:'',selected:'p1',
        problems:[{id:'p1',domains:[],findings:[]}],shared:[{id:'history2',sharedHistory:true,sharedHistoryId:'history1',toolId:'history',details:[]}]});
    data.workspace.treatment.goals[0].target='Lavarsi i capelli';
    const control=await save(2,data);assert.deepEqual((await save(2,data)),control);
    assert.deepEqual((control.data.workspace.visits as any[])[0],immutable);
    for (const change of [(d:any)=>d.workspace.visits.shift(),(d:any)=>d.workspace.visits[0].closed='',
        (d:any)=>d.workspace.visits[0].conclusion='Riscritta',(d:any)=>d.workspace.visits[0].shared.splice(0,1),
        (d:any)=>d.workspace.visits[0].problems[0].findings[0].details.push({label:'Modificato'}),
        (d:any)=>d.workspace.visits[0].goalSnapshot.p1[0].target='Cambiato',
        (d:any)=>d.workspace.visits[1].problems[0].findings.push(structuredClone(d.workspace.visits[0].problems[0].findings[0]))]){
        const invalid=structuredClone(data);change(invalid);await assert.rejects(save(3,invalid),(err:any)=>err.statusCode===400);
    }
    assert.equal((await getVisitWorkspace(req,pathId,patientId)).version,3);
});

test('context correction preserves registered findings, permits completion of pending symptoms and current problem removal',()=>{
    const data:any=workspaceData(), current=data.workspace.visits[0], problem=current.problems[0];
    problem.findings=[{id:'symptom',toolId:'pain',at:null,awaitingDetails:true,problemContext:context}];
    current.problems.push({...structuredClone(problem),id:'second',findings:[]});
    const complete=structuredClone(data);const p=complete.workspace.visits[0].problems[0];p.location='Ginocchio';
    const symptom=p.findings[0]; delete symptom.awaitingDetails; symptom.details=[{value:'5'}];
    symptom.problemContext={...context,location:'Ginocchio'};
    validateVisitWorkspace(complete,data);
    const corrected=structuredClone(complete);corrected.workspace.visits[0].problems[0].location='Spalla';
    validateVisitWorkspace(corrected,complete);
    const alter=structuredClone(corrected);alter.workspace.visits[0].problems[0].findings[0].problemContext=context;
    assert.throws(()=>validateVisitWorkspace(alter,corrected),(e:any)=>e.statusCode===400);
    const moved=structuredClone(corrected);moved.workspace.visits[0].problems[1].findings.push(moved.workspace.visits[0].problems[0].findings.pop());
    assert.throws(()=>validateVisitWorkspace(moved,corrected),(e:any)=>e.statusCode===400);
    corrected.workspace.visits[0].problems.shift();corrected.workspace.visits[0].selected='second';validateVisitWorkspace(corrected,complete);
});

test('invalid runtime drafts, embedded files and overflowing workspaces cannot replace clinical data',()=>{
    function rejected(change:(d:any)=>void,status=400) {
        const data=workspaceData();change(data);
        assert.throws(()=>validateVisitWorkspace(data),(e:any)=>e.statusCode===status);
    }
    rejected(d=>d.workspace.version=2);
    rejected(d=>d.workspace.visits=[]);
    rejected(d=>d.workspace.visits[0].selected='missing');
    rejected(d=>d.workspace.visits[0].problems.push(d.workspace.visits[0].problems[0]));
    rejected(d=>d.workspace.visits[0].shared=[{}]);
    rejected(d=>d.workspace.attachment={type:'Buffer',data:[31,2,1]});
    rejected(d=>d.buffers.unsaved=JSON.stringify({_attachment:'data:application/pdf;base64,JVBERi0='}));
    rejected(d=>d.buffers.private='blob:https://example.invalid/abc');
    rejected(d=>d.buffers['rehablo.privateHistory.v1.chart']='{"passphrase":"example"}');
    rejected(d=>d.workspace.injected=JSON.parse('{"__proto__":{}}'));
    rejected(d=>d.buffers.invalid='{"unfinished"');
    rejected(d=>d.workspace.notes=Array.from({length:6},()=>('test '.repeat(180000))),413);
});

test('opening a first visit is read-only and a partial problem can be resumed', async t=>{
    const {req,drafts,audits}=fixture(t);
    assert.deepEqual(await getFirstVisit(req,pathId,patientId),{pathId,patientId,version:0,data:null,canEdit:true});
    assert.equal(drafts.size,0);
    const data=visit();
    Object.assign(data.problems[0],{location:'',reason:'',domains:[],findings:[]});
    const saved=await saveFirstVisit(req,pathId,patientId,{expectedVersion:0,data});
    assert.equal(saved.version,1);
    assert.deepEqual((await getFirstVisit(req,pathId,patientId)).data,data);
    assert.equal(audits.length,1);
});

test('retries are idempotent and a stale writer cannot replace another tab’s edits', async t=>{
    const {req,audits}=fixture(t);
    const first={expectedVersion:0,data:visit()};
    await saveFirstVisit(req,pathId,patientId,first);
    const replay=await saveFirstVisit(req,pathId,patientId,first);
    assert.equal(replay.version,1);
    assert.equal(replay.data.problems[0].findings[0].fields.intensity,'0');
    const changed=visit();
    changed.problems[0].story='Nuovo racconto';
    await saveFirstVisit(req,pathId,patientId,{expectedVersion:1,data:changed});
    await assert.rejects(saveFirstVisit(req,pathId,patientId,{expectedVersion:1,data:visit()}),(err:any)=>err.code==='VERSION_CONFLICT');
    assert.equal(audits.length,2);
    assert.equal((await getFirstVisit(req,pathId,patientId)).data?.problems[0].story,'Nuovo racconto');
});

test('drafts stay scoped to the tenant, current professional, selected patient and clinical membership',async t=>{
    const {req,settings,path}=fixture(t);
    await saveFirstVisit(req,pathId,patientId,{expectedVersion:0,data:visit()});
    const otherAuthor={...req,user:{...req.user,id:randomUUID()}} as Request;
    assert.equal((await getFirstVisit(otherAuthor,pathId,patientId)).data,null);
    assert.equal((await getFirstVisit({...req,tenantSchema:'rehablo_22222222222242228222222222222222'} as Request,pathId,patientId)).data,null);
    await assert.rejects(getFirstVisit(req,pathId,randomUUID()),(err:any)=>err.statusCode===404);
    settings.revoked=true;
    await assert.rejects(getFirstVisit(req,pathId,patientId),(err:any)=>err.statusCode===404);
    settings.revoked=false;
    settings.level='OPERATIONAL';
    await assert.rejects(saveFirstVisit(req,pathId,patientId,{expectedVersion:1,data:visit()}),(err:any)=>err.statusCode===404);
    settings.level='CLINICAL'; settings.patientVisible=false;
    await assert.rejects(getFirstVisit(req,pathId,patientId),(err:any)=>err.statusCode===404);
    settings.patientVisible=true;path.kind='TRAINING';
    await assert.rejects(getFirstVisit(req,pathId,patientId),(err:any)=>err.statusCode===404);
});

test('disabling the module or suspending the path leaves an existing draft readable', async t=>{
    const {req,settings,path}=fixture(t);
    await saveFirstVisit(req,pathId,patientId,{expectedVersion:0,data:visit()});
    settings.enabled=false;
    assert.equal((await getFirstVisit(req,pathId,patientId)).canEdit,false);
    await assert.rejects(saveFirstVisit(req,pathId,patientId,{expectedVersion:1,data:visit()}),(err:any)=>err.statusCode===403);
    settings.enabled=true; path.status='SUSPENDED';
    assert.equal((await getFirstVisit(req,pathId,patientId)).canEdit,false);
    await assert.rejects(saveFirstVisit(req,pathId,patientId,{expectedVersion:1,data:visit()}),(err:any)=>err.statusCode===403);
    path.status='ACTIVE';
    assert.equal((await getFirstVisit(req,pathId,patientId)).canEdit,true);
});

test('a finding keeps its original context after an explicit correction to its problem',async t=>{
    const {req}=fixture(t);
    await saveFirstVisit(req,pathId,patientId,{expectedVersion:0,data:visit()});
    const data=visit();
    data.problems[0].location='Spalla sinistra';
    data.problems[0].findings[0].context.location='Spalla sinistra';
    const result=await saveFirstVisit(req,pathId,patientId,{expectedVersion:1,data});
    assert.equal(result.data.problems[0].location,'Spalla sinistra');
    assert.equal(result.data.problems[0].findings[0].context.location,'Spalla destra');
});

test('a surface picked from the body renderer survives reopening and context corrections preserve the original point',async t=>{
    const {req}=fixture(t);
    const draft=visit();
    const point={regionId:'front_right_shoulder',view:'front',anchor:{
        meshId:'rehablo-mesh-75041-150000-b6d870d0',atlasVersion:'rehablo-body-regions-v1',faceIndex:82728,
        barycentric:[-0.0000001,0.7500001,0.25]
    }};
    const picked={...draft.problems[0],surface:point,findings:[
        {...draft.problems[0].findings[0],context:{...context,surface:point}}
    ]};
    const data={...draft,problems:[picked]};
    await saveFirstVisit(req,pathId,patientId,{expectedVersion:0,data});
    assert.deepEqual((await getFirstVisit(req,pathId,patientId)).data,data);
    const other={...point,regionId:'back_left_shoulder',view:'back',anchor:{...point.anchor,faceIndex:132803}};
    picked.surface=other;
    picked.findings[0].context.surface=other;
    await saveFirstVisit(req,pathId,patientId,{expectedVersion:1,data});
    const revised=(await getFirstVisit(req,pathId,patientId)).data!.problems[0];
    assert.deepEqual(revised.surface,other);
    assert.deepEqual(revised.findings[0].context.surface,point);
    const cleared=await saveFirstVisit(req,pathId,patientId,{expectedVersion:2,data:draft});
    assert.ok(!Object.hasOwn(cleared.data.problems[0],'surface'));
    assert.deepEqual(cleared.data.problems[0].findings[0].context.surface,point);
});

test('a new finding requires the same picked point and only complete, finite surface coordinates are accepted',()=>{
    const draft=visit();
    const point={regionId:'front_right_shoulder',view:'front',anchor:{
        meshId:'rehablo-mesh-75041-150000-b6d870d0',atlasVersion:'rehablo-body-regions-v1',faceIndex:82728,
        barycentric:[0,0.25,0.75]
    }};
    const validate=(surface:unknown,onFinding:unknown)=>{
        const finding={...draft.problems[0].findings[0],context:{...context,surface:onFinding}};
        return validateFirstVisit({...draft,problems:[{...draft.problems[0],surface,findings:[finding]}]},null);
    };
    const invalid=(work:()=>unknown)=>assert.throws(work,(err:any)=>err.statusCode===400);
    invalid(()=>validate(point,undefined));
    invalid(()=>validate(point,{...point,anchor:{...point.anchor,faceIndex:82729}}));
    for (const change of [{faceIndex:-1},{faceIndex:0.5},{barycentric:[0,1]},{barycentric:[0,0,0]},
        {barycentric:[NaN,0,1]},{barycentric:[1.1,-0.1,0]},{atlasVersion:''},{meshId:''}]) {
        const bad={...point,anchor:{...point.anchor,...change}};
        invalid(()=>validate(bad,bad));
    }
    invalid(()=>validate({...point,view:'left'},point));
    const empty=validate(undefined,undefined).problems[0];
    assert.ok(!Object.hasOwn(empty,'surface') && !Object.hasOwn(empty.findings[0].context,'surface'));
});

test('a finding requires a complete matching context, a unique identity and valid observations',()=>{
    const change=(modify:(draft:ReturnType<typeof visit>)=>void)=>{
        const draft=visit(); modify(draft);
        assert.throws(()=>validateFirstVisit(draft,null),(err:any)=>err.statusCode===400);
    };
    change(draft=>{draft.problems[0].domains=[];});
    change(draft=>{draft.problems[0].findings[0].context.location='Ginocchio';});
    change(draft=>{draft.problems[0].findings[0].id=problemId;});
    change(draft=>{draft.problems[0].findings[0].fields.intensity='11';});
    change(draft=>{draft.problems[0].findings[0].fields.intensityStatus='Non sa';});
    change(draft=>{draft.problems[0].findings[0].fields.observationDate='2026-02-30';});
    change(draft=>{draft.selectedProblemId=randomUUID();});
});

test('all specialty reasons can be recorded and a reason survives a later correction of the domain',async t=>{
    const {req}=fixture(t);
    const choices = [
        ['Muscoloscheletrico','Rigidità articolare','Difficoltà nel movimento'],
        ['Neurologico','Disturbo della sensibilità','Difficoltà nel controllo motorio'],
        ['Cardiorespiratorio','Difficoltà respiratoria','Palpitazioni o ridotta tolleranza allo sforzo'],
        ['Vestibolare','Vertigine o instabilità','Difficoltà di equilibrio'],
        ['Pavimento pelvico','Perdite o urgenza urinaria','Peso pelvico']
    ];
    const data=visit(); data.problems=[];
    for (const [domain,...options] of choices) for (const reason of options) {
        const item=visit().problems[0];
        item.id=randomUUID(); item.domains=[domain]; item.reason=reason;
        item.findings[0].id=randomUUID(); item.findings[0].context={location:item.location,domains:[domain],reason};
        data.problems.push(item);
    }
    data.selectedProblemId=data.problems[0].id;
    await saveFirstVisit(req,pathId,patientId,{expectedVersion:0,data});
    data.problems[0].domains=['Neurologico'];
    const updated=await saveFirstVisit(req,pathId,patientId,{expectedVersion:1,data});
    assert.equal(updated.data.problems[0].reason,'Rigidità articolare');
    assert.deepEqual(updated.data.problems[0].findings[0].context.domains,['Muscoloscheletrico']);
    assert.deepEqual((await getFirstVisit(req,pathId,patientId)).data,updated.data);
});

test('reviewing the patient’s words preserves the original and the clinician’s explicit choices',()=>{
    const source=visit();
    const interview={id:randomUUID(),at:'2026-12-04T15:00:00.000Z',original:'Nel salire le scale sento dolore.',rows:[
        {id:randomUUID(),kind:'activity',value:'Salire le scale',quote:'salire le scale',status:'pending'}
    ]};
    const input={...source,problems:[{...source.problems[0],interviews:[interview]}]};
    const saved=validateFirstVisit(input,null);
    interview.rows[0].status='accepted';
    assert.equal(validateFirstVisit(input,saved).problems[0].interviews?.[0].rows[0].status,'accepted');
    interview.original='Testo cambiato';
    assert.throws(()=>validateFirstVisit(input,saved),(err:any)=>err.statusCode===400);
});

test('paper documents and precautions can be saved without inventing a date or a review outcome',()=>{
    const input={...visit(),precautions:{status:'',notes:''},paperDocuments:[
        {id:randomUUID(),title:'Relazione specialistica',date:'',notes:'Portata alla visita'}]};
    assert.deepEqual(validateFirstVisit(input,null),input);
    input.paperDocuments[0].date='2026-02-31';
    assert.throws(()=>validateFirstVisit(input,null),(err:any)=>err.statusCode===400);
});

test('the first-visit migration creates only tenant storage, with one draft per path and professional',async()=>{
    const statements:string[]=[];
    const database={query:async(sql:string)=>statements.push(sql)} as any;
    await migrateFirstVisitTenant(database,schema,{} as any);
    assert.equal(statements.length,1);
    assert.match(statements[0],/CREATE TABLE IF NOT EXISTS "rehablo_[0-9a-f]+".clinical_first_visit_drafts/i);
    assert.match(statements[0],/REFERENCES "rehablo_[0-9a-f]+".care_paths\(id\)/i);
    assert.match(statements[0],/PRIMARY KEY \("carePathId", "authorUserId"\)/);
    await assert.rejects(migrateFirstVisitTenant(database,'public',{} as any));
    assert.equal(statements.length,1);
});

test('stopping the CLI at patient history leaves first-visit storage for its own release',async()=>{
    const calls:string[]=[];
    const database={
        transaction:async(work:Function)=>work({}),
        query:async(sql:string)=>{
            calls.push(sql);
            if (sql === 'SELECT id FROM public.tenants ORDER BY id') return [[{id:'11111111-1111-4111-8111-111111111111'}]];
            if (sql.includes('SELECT to_regclass')) return [[{registry:'SequelizeMeta'}]];
            if (sql.includes('SELECT name FROM')) return [requiredMigrationNames.slice(0,requiredMigrationNames.indexOf('202612040001-clinical-first-visit-drafts.js')).map(name=>({name}))];
            return [[]];
        }
    } as any;
    await migratePatientHistory(database);
    assert.ok(!calls.some(sql=>sql.includes('clinical_first_visit_drafts')));
    await migrateFirstVisitDrafts(database);
    assert.equal(calls.filter(sql=>sql.includes('CREATE TABLE IF NOT EXISTS') && sql.includes('clinical_first_visit_drafts')).length,1);
    assert.ok(!calls.some(sql=>sql.includes('clinical_visit_workspaces')));
});
