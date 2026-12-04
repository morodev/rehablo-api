import {isDeepStrictEqual} from 'node:util';
import {fail, object} from './clinical.policy.js';

export interface VisitWorkspaceData {
    workspace: Record<string, unknown>;
    buffers: Record<string, string>;
}

const maxBytes = 4 * 1024 * 1024;
const unsafeKeys = new Set(['__proto__','constructor','prototype']);

function keyAllowed(key: string, limit: number) {
    if (!key || key.length > limit || unsafeKeys.has(key) || key.includes('\0')) fail('Chiave della valutazione non valida');
}

function checkTree(input: unknown, depth = 0): void {
    if (depth > 40) fail('Struttura della valutazione troppo annidata');
    if (input === null || typeof input === 'boolean' || typeof input === 'number' && Number.isFinite(input)) return;
    if (typeof input === 'string') {
        if (input.length > 1024 * 1024 || input.includes('\0') ||
            /^\s*(?:blob:|data:[^,]*;base64,|data:(?:application|image|video|audio)\/|JVBERi0|iVBORw0KGgo|\/9j\/|R0lGOD[lh]|UEsDB[AQ])/i.test(input)) {
            fail('Allega il file al percorso invece di inserirlo nei dati della visita');
        }
        return;
    }
    if (Array.isArray(input)) {
        // A drawn area may identify thousands of triangles on the anatomical mesh.
        if (input.length > 160000) fail('Elenco della valutazione troppo lungo');
        for (const value of input) checkTree(value,depth+1);
        return;
    }
    const row = object(input);
    if (Object.getPrototypeOf(row) !== Object.prototype && Object.getPrototypeOf(row) !== null ||
        row.type === 'Buffer' && Array.isArray(row.data) || Object.keys(row).length > 4096) fail('Oggetto della valutazione non valido');
    for (const [key,value] of Object.entries(row)) {
        keyAllowed(key,2048);
        if (/^(?:base64|dataUrl|binaryData|fileBytes|blob)$/i.test(key) && value) fail('Contenuto binario non ammesso nella visita');
        checkTree(value,depth+1);
    }
}

function rowId(value: unknown): string {
    if (typeof value !== 'string' || !value.trim() || value.length > 240) fail('Identificativo della visita non valido');
    return value;
}

function uniqueRows(items: unknown, max: number, allowEmpty = true): Record<string,any>[] {
    if (!Array.isArray(items) || items.length > max || !allowEmpty && !items.length) fail('Elenco della visita non valido');
    const rows = items.map(object);
    if (new Set(rows.map(item => rowId(item.id))).size !== rows.length) fail('Identificativo ripetuto nella visita');
    return rows;
}

function inspectBuffer(key: string, raw: string) {
    if (key.includes('rehablo.privateHistory.v1.')) {
        // private-history.js stores only an AES-GCM envelope. Never persist its passphrase or plaintext.
        let envelope: Record<string,any>;
        try { envelope=object(JSON.parse(raw)); } catch { fail('Appunto riservato non valido'); }
        const base64 = /^[A-Za-z0-9+/]+={0,2}$/;
        if (Object.keys(envelope).sort().join(',') !== 'data,iv,salt' ||
            ![envelope.salt,envelope.iv,envelope.data].every(value => typeof value === 'string' && base64.test(value)) ||
            Buffer.from(envelope.salt,'base64').length !== 16 || Buffer.from(envelope.iv,'base64').length !== 12 ||
            Buffer.from(envelope.data,'base64').length < 16) fail('Appunto riservato non valido');
        return;
    }
    if (/^\s*[\[{]/.test(raw)) {
        let value: unknown;
        try { value=JSON.parse(raw); } catch { fail('Bozza dello strumento non valida'); }
        checkTree(value);
    } else checkTree(raw);
}

type RuntimeRow = Record<string,any>;

function clinicalRecords(visits: RuntimeRow[]) {
    const records = new Map<string,Map<string,RuntimeRow>>();
    for (const visit of visits) {
        const remember=(owner:string, record:RuntimeRow) => {
            const scopes=records.get(record.id) ?? new Map<string,RuntimeRow>();
            scopes.set(visit.id+'\0'+owner,record);
            records.set(record.id,scopes);
        };
        for (const problem of visit.problems) for (const record of problem.findings) remember(problem.id,record);
        for (const record of visit.shared) remember('',record);
    }
    return records;
}

function preserveVisitHistory(visits:RuntimeRow[], previous:VisitWorkspaceData) {
    const priorVisits=previous.workspace.visits as RuntimeRow[];
    for (const [index,prior] of priorVisits.entries()) {
        const next=visits[index];
        if (!next || next.id!==prior.id || next.date!==prior.date || next.index!==prior.index) {
            fail('La sequenza delle visite già registrate non può essere riscritta');
        }
        // The current selection is navigation state even when looking at a closed visit.
        if (prior.closed && !isDeepStrictEqual({...prior,selected:next.selected},next)) {
            fail('La visita conclusa e il suo riepilogo devono restare invariati');
        }
    }
    const oldRecords=clinicalRecords(priorVisits);
    for (const [id,locations] of clinicalRecords(visits)) {
        const original=oldRecords.get(id);
        if (!original) continue;
        for (const [owner,next] of locations) {
            const prior=original.get(owner);
            if (!prior) fail('Il rilievo appartiene a un altro problema o visita');
            const completing=prior.awaitingDetails===true && !next.awaitingDetails;
            if (completing && (!next.problemContext || typeof next.problemContext.location!=='string' ||
                !Array.isArray(next.problemContext.domains) || typeof next.problemContext.reason!=='string')) {
                fail('Il completamento del sintomo richiede il contesto di raccolta');
            }
            if (next.at!==prior.at || (!prior.awaitingDetails && next.awaitingDetails) ||
                (!completing && (next.toolId!==prior.toolId ||
                    prior.problemContext!==undefined && !isDeepStrictEqual(next.problemContext,prior.problemContext)))) {
                fail('Il contesto originale del rilievo deve restare invariato');
            }
        }
    }
}

export function validateVisitWorkspace(input: unknown, previous: VisitWorkspaceData | null = null): VisitWorkspaceData {
    const data = object(input);
    if (Object.keys(data).some(key => !['workspace','buffers'].includes(key))) fail('Campo della valutazione non riconosciuto');
    const workspace = object(data.workspace);
    const buffers = object(data.buffers);
    if (workspace.version !== 1) fail('Versione del formato di valutazione non supportata');
    checkTree(workspace);
    const visits = uniqueRows(workspace.visits,1000,false);
    for (const [index,visit] of visits.entries()) {
        if (visit.index !== index+1 || index<visits.length-1 && !visit.closed) fail('Chiudi la visita prima di aprire la rivalutazione');
        const problems = uniqueRows(visit.problems,200,false);
        if (!problems.some(problem => problem.id === visit.selected)) fail('Problema selezionato non presente nella visita');
        for (const problem of problems) {
            if (!Array.isArray(problem.domains) || problem.domains.length > 32 || problem.domains.some((d:unknown) => typeof d !== 'string')) fail('Ambiti del problema non validi');
            uniqueRows(problem.findings,4096);
        }
        uniqueRows(visit.shared,4096);
    }
    if (Object.keys(buffers).length > 4096) fail('Troppe bozze di strumenti');
    for (const [key,raw] of Object.entries(buffers)) {
        keyAllowed(key,4096);
        if (typeof raw !== 'string' || raw.length > 1024 * 1024 || raw.includes('\0')) fail('Bozza dello strumento non valida');
        inspectBuffer(key,raw);
    }
    if (Buffer.byteLength(JSON.stringify(data),'utf8') > maxBytes) fail('La valutazione supera 4 MiB', 'VISIT_TOO_LARGE', 413);
    if (previous) preserveVisitHistory(visits,previous);
    return {workspace,buffers};
}
