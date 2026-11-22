import assert from 'node:assert/strict';
import {it, TestContext} from 'node:test';
import {Op} from 'sequelize';
import {sequelize} from '../../../config/database.js';
import Invoice from '../models/invoice.model.js';
import InvoicePayment from '../models/invoicePayment.model.js';
import {invoicePaymentSummaries} from './invoicePaymentSummary.controller.js';
import {findOneInvoice, searchInvoices} from './invoice.controller.js';
import {listPayments} from './payment.controller.js';
import {createInvoiceShareLink, sendInvoiceByEmail} from './invoiceShare.controller.js';
import Patient from '../../patients/models/patient.model.js';

const id = (n: number) => '12121212-1212-4212-8212-' + String(n).padStart(12, '0');
const siteA=id(1), siteB=id(2), patientId=id(3), userId=id(4);
function record(value: any): any {return {...value, get: (field: any) => typeof field === 'string' ? value[field] : {...value}};}
function run(handler: any, req: any): Promise<{status: number; body: any}> {return new Promise(resolve => {
    const res:any={statusCode:200,status(code:number){this.statusCode=code;return this;},json(body:any){resolve({status:this.statusCode,body});return this;}};
    handler(req,res,(error:any)=>resolve({status:error?.statusCode??500,body:error}));
});}
function fixture(t:TestContext, scope='structure') {
    const patient:any={id:patientId,structureId:siteA,userId,visibleStructureIds:null,name:'Live name'};
    const invoices=[record({id:id(10),patientID:patientId,structureId:siteA,status:'unpaid',invoiceTotal:40,issuer:{businessName:'Snapshot'}}),
        record({id:id(11),patientID:patientId,structureId:siteB,status:'unpaid',invoiceTotal:50,issuer:{businessName:'Snapshot'},
            recipient:{firstName:'Frozen',lastName:'Patient',taxCode:'FROZEN'}})];
    function matches(row:any,where:any):boolean {return Reflect.ownKeys(where).every(key=>{
        if(key===Op.and)return where[key].every((part:any)=>matches(row,part));
        if(key===Op.or)return where[key].some((part:any)=>matches(row,part));
        const value=where[key];
        if(value&&typeof value==='object'&&Op.in in value){
            const target=value[Op.in];if(Array.isArray(target))return target.includes(row[key]);
            const text=String(target.val??'');
            const owner=text.match(/"userId" = '([^']+)'/); const origin=text.match(/"structureId" = '([^']+)'/);
            return row[key]===patientId&&(!owner||patient.userId===owner[1])&&(!origin||patient.structureId===origin[1]);
        }
        if(value&&typeof value==='object'&&Op.contains in value)return Array.isArray(row[key])&&value[Op.contains].every((x:any)=>row[key].includes(x));
        return row[key]===value;
    });}
    t.mock.method(Invoice,'schema',(()=>({findAll:async({where}:any)=>invoices.filter(row=>matches(row,where)),
        findOne:async({where}:any)=>invoices.find(row=>matches(row,where))??null})) as any);
    t.mock.method(InvoicePayment,'schema',(()=>({findAll:async()=>[]})) as any);
    t.mock.method(Patient,'schema',(()=>({findAll:async({where}:any)=>matches(patient,where)?[patient]:[],
        findOne:async({where}:any)=>matches(patient,where)?record(patient):null})) as any);
    t.mock.method(sequelize,'transaction',(async(_options:any,callback:any)=>callback({})) as any);
    t.mock.method(sequelize,'query',(async()=>undefined) as any);
    const req:any={tenantSchema:'invoice_scope_test',params:{invoiceId:id(11)},query:{ids:[id(10),id(11)].join(',')},body:{},
        user:{sub:userId,sid:siteB,tid:id(20)},access:{resource:'invoice',action:'read',scope,userId,structureId:siteB}};
    return {req,patient,invoices};
}
it('site B reads its invoice for a patient registered in A, without exposing the invoice of A',async t=>{
    const f=fixture(t);const result=await run(invoicePaymentSummaries,f.req);
    assert.equal(result.status,200);assert.deepEqual(result.body.data.items.map((row:any)=>row.id),[id(11)]);
});
for(const [name,handler] of Object.entries({findOneInvoice,listPayments,createInvoiceShareLink}))
it(`${name} blocks another-site document even when the patient originated in the active site`,async t=>{
    const f=fixture(t);f.patient.structureId=siteB;f.req.params.invoiceId=id(10);
    assert.equal((await run(handler,f.req)).status,404);
});
it('restricting an anagraphic record does not hide the historical document of the active site',async t=>{
    const f=fixture(t);f.patient.visibleStructureIds=[siteA];
    const result=await run(invoicePaymentSummaries,f.req);
    assert.deepEqual(result.body.data.items.map((row:any)=>row.id),[id(11)]);
});
it('tenant-wide financial aggregation retains both sites',async t=>{
    const f=fixture(t,'tenant');const result=await run(invoicePaymentSummaries,f.req);
    assert.deepEqual(result.body.data.items.map((row:any)=>row.id),[id(10),id(11)]);
});
it('own financial permission retains patient authorship and does not grant another author documents',async t=>{
    const f=fixture(t,'own');let result=await run(invoicePaymentSummaries,f.req);
    assert.deepEqual(result.body.data.items.map((row:any)=>row.id),[id(10),id(11)]);
    f.patient.userId=id(99);result=await run(invoicePaymentSummaries,f.req);assert.deepEqual(result.body.data.items,[]);
});
it('invoice list uses the frozen recipient when the current patient is hidden',async t=>{
    const f=fixture(t);f.patient.visibleStructureIds=[siteA];
    const result=await run(searchInvoices,f.req);
    assert.equal(result.status,200);assert.equal(result.body.data.length,1);
    assert.equal(result.body.data[0].patient.name,'Frozen');
    assert.notEqual(result.body.data[0].patient.name,'Live name');
});
it('invoice email does not use the current address of a patient hidden from the active site',async t=>{
    const f=fixture(t);f.patient.visibleStructureIds=[siteA];
    f.patient.emails=[{email:'hidden@example.test',primary:true}];
    const result=await run(sendInvoiceByEmail,f.req);
    assert.equal(result.status,422);
    assert.match(result.body.message,/indirizzo email/);
});
