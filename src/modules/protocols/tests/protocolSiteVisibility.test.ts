import assert from 'node:assert/strict';
import {test} from 'node:test';
import {sequelize} from '../../../config/database.js';
import {ProtocolInstance,ProtocolPhaseInstance} from '../models/index.js';
import {findAllProtocolInstances,findOneProtocolInstance,updateProtocolInstance} from '../controllers/protocolInstance.controller.js';
import {updateProtocolPhaseInstance,advanceProtocolPhase} from '../controllers/protocolPhaseInstance.controller.js';

const id=(n:number)=>`11111111-1111-4111-8111-${String(n).padStart(12,'0')}`;
const schema='rehablo_protocol_fixture';
const request=(scope='structure',structureId:string|null=id(2))=>({tenantSchema:schema,user:{id:id(1),sub:id(1)},
 access:{scope,userId:id(1),structureId,resource:'evaluation',action:'update'},query:{patientId:id(3),status:'ACTIVE'},
 params:{protocolInstanceId:id(4),protocolPhaseInstanceId:id(5)},body:{progressionNotes:'Aggiornata'}} as any);
const sql=(where:any)=>(sequelize as any).dialect.queryGenerator.whereQuery(where) as string;
function invoke(handler:any,req:any):Promise<any>{return new Promise((resolve,reject)=>{
 let status=200;const res:any={status(code:number){status=code;return this;},json(body:any){resolve({status,body});return this;}};
 handler(req,res,reject);
});}
function assertScope(query:string,scope:string,site:string|null){
 assert.ok(query.includes(`SELECT "id" FROM "${schema}"."patients"`));
 assert.ok(query.includes(site?`ARRAY['${site}']::uuid[]`:'1=0'));
 assert.equal(query.includes(`"userId" = '${id(1)}'`),scope==='own');
 assert.ok(!query.includes('"structureId" ='),'patient origin must not restrict a shared chart');
}

for(const scope of ['own','structure','tenant'])test(`protocol ${scope} list and detail intersect patient visibility and preserve explicit filters`,async t=>{
 const emitted:string[]=[];
 t.mock.method(ProtocolInstance,'schema',((selected:string)=>{assert.equal(selected,schema);return {
  findAll:async({where}:any)=>{emitted.push(sql(where));return [];},findOne:async({where}:any)=>{emitted.push(sql(where));return null;}
 };}) as any);
 const req=request(scope);assert.equal((await invoke(findAllProtocolInstances,req)).status,200);
 assert.equal((await invoke(findOneProtocolInstance,req)).status,404);
 for(const query of emitted)assertScope(query,scope,id(2));
 assert.ok(emitted[0].includes(`"patientId" = '${id(3)}'`));assert.ok(emitted[0].includes('"status" = \'ACTIVE\''));
 assert.ok(emitted[1].includes(`"id" = '${id(4)}'`));
});

for(const scope of ['own','structure','tenant'])test(`phase ${scope} updates authorize through the same shared-patient parent scope`,async t=>{
 let writes=0;const queries:string[]=[];
 const phase={get:()=>id(4),protocolPhaseTemplate:{order:1},update:async()=>{writes++;}};
 t.mock.method(ProtocolPhaseInstance,'schema',(()=>({findByPk:async()=>phase,findOne:async()=>null,update:async()=>{writes++;return [1];}})) as any);
 t.mock.method(ProtocolInstance,'schema',((selected:string)=>{assert.equal(selected,schema);return {findOne:async({where}:any)=>{queries.push(sql(where));return {};}};}) as any);
 t.mock.method(sequelize,'transaction',(async(callback:any)=>callback({LOCK:{UPDATE:'UPDATE'}})) as any);
 assert.equal((await invoke(updateProtocolPhaseInstance,request(scope))).status,200);
 assert.equal((await invoke(advanceProtocolPhase,request(scope))).status,200);assert.equal(writes,2);
 for(const query of queries){assertScope(query,scope,id(2));assert.ok(query.includes(`"id" = '${id(4)}'`));}
});

test('denied restricted parent or missing site blocks phase update and advance before any write',async t=>{
 let writes=0;const queries:string[]=[];const phase={get:()=>id(4),update:async()=>{writes++;}};
 t.mock.method(ProtocolPhaseInstance,'schema',(()=>({findByPk:async()=>phase,update:async()=>{writes++;return [1];}})) as any);
 t.mock.method(ProtocolInstance,'schema',(()=>({findOne:async({where}:any)=>{queries.push(sql(where));return null;}})) as any);
 t.mock.method(sequelize,'transaction',(async(callback:any)=>callback({LOCK:{UPDATE:'UPDATE'}})) as any);
 for(const site of [id(2),null])for(const handler of [updateProtocolPhaseInstance,advanceProtocolPhase]){
  assert.equal((await invoke(handler,request('tenant',site))).status,404);assertScope(queries.at(-1)!,'tenant',site);
 }
 assert.equal(writes,0);
});

test('phase identity and parent cannot be changed, while matching full payload preserves ordinary edits',async t=>{
 const stored:any={id:id(5),protocolInstanceId:id(4),protocolPhaseTemplateId:id(6),status:'IN_PROGRESS',progressionNotes:'Prima'};
 let writes=0;let payload:any;
 const phase={get:(field:string)=>stored[field]};
 t.mock.method(ProtocolPhaseInstance,'schema',(()=>({findByPk:async()=>phase,update:async(data:any)=>{writes++;payload=data;return [1];}})) as any);
 t.mock.method(ProtocolInstance,'schema',(()=>({findOne:async()=>({})})) as any);
 for(const field of ['id','protocolInstanceId','protocolPhaseTemplateId']){
  const req=request();req.body={...stored,[field]:id(99),progressionNotes:'Tentativo'};
  assert.equal((await invoke(updateProtocolPhaseInstance,req)).status,400,field);assert.equal(writes,0);
 }
 const req=request();req.body={...stored,status:'COMPLETED',progressionNotes:'Dopo',startDate:'2026-11-20',endDate:'2026-11-22'};
 assert.equal((await invoke(updateProtocolPhaseInstance,req)).status,200);assert.equal(writes,1);
 assert.equal(payload.status,'COMPLETED');assert.equal(payload.progressionNotes,'Dopo');assert.equal(payload.startDate,'2026-11-20');assert.equal(payload.endDate,'2026-11-22');
 for(const field of ['id','protocolInstanceId','protocolPhaseTemplateId'])assert.equal(field in payload,false);
 assert.equal(stored.protocolInstanceId,id(4));
});

test('protocol identity, patient, author and template reject changes but accept matching full payload',async t=>{
 const stored:any={id:id(4),patientId:id(3),userId:id(1),protocolTemplateId:id(6),notes:'Prima',status:'ACTIVE'};
 let writes=0;let payload:any;const instance={get:(field:string)=>stored[field]};
 t.mock.method(ProtocolInstance,'schema',(()=>({findOne:async()=>instance,findByPk:async()=>instance,update:async(data:any)=>{writes++;payload=data;return [1];}})) as any);
 for(const field of ['id','patientId','userId','protocolTemplateId']){
  const req=request();req.body={...stored,[field]:id(99),notes:'Tentativo'};
  assert.equal((await invoke(updateProtocolInstance,req)).status,400,field);assert.equal(writes,0);
 }
 const req=request();req.body={...stored,notes:'Dopo',status:'SUSPENDED',startDate:'2026-11-20',endDate:null};
 assert.equal((await invoke(updateProtocolInstance,req)).status,200);assert.equal(writes,1);
 assert.deepEqual(payload,{startDate:'2026-11-20',endDate:null,status:'SUSPENDED',notes:'Dopo'});
 assert.equal(stored.patientId,id(3));assert.equal(stored.userId,id(1));
});
