import {isDeepStrictEqual} from 'node:util';
import {fail, object, uuid} from './clinical.policy.js';

interface VisitSurface {
    regionId: string;
    view: 'front' | 'back';
    anchor: { meshId: string; atlasVersion: string; faceIndex: number; barycentric: number[] };
}

export interface VisitContext {
    location: string;
    domains: string[];
    reason: string;
    surface?: VisitSurface;
}

interface VisitFinding {
    id: string;
    tool: string;
    label: string;
    fields: Record<string, string>;
    context: VisitContext;
}

interface VisitProblem extends VisitContext {
    id: string;
    story: string;
    goal: string;
    findings: VisitFinding[];
    interviews?: VisitInterview[];
}

interface VisitInterview {
    id: string;
    at: string;
    original: string;
    rows: {id:string; kind:string; value:string; quote:string; status:string}[];
}

export interface VisitData {
    selectedProblemId: string;
    problems: VisitProblem[];
    precautions?: {status: '' | 'pending' | 'reviewed'; notes: string};
    paperDocuments?: {id: string; title: string; date: string; notes: string}[];
}

const domains = new Set(['Muscoloscheletrico', 'Neurologico', 'Cardiorespiratorio', 'Pavimento pelvico', 'Vestibolare', 'Altro / da definire']);
const reasons = new Set([
    '', 'Dolore o sintomo', 'Limitazione funzionale', 'Post-operatorio', 'Trauma recente', 'Prevenzione / performance', 'Altro',
    'Rigidità articolare', 'Difficoltà nel movimento', 'Disturbo della sensibilità', 'Difficoltà nel controllo motorio',
    'Difficoltà respiratoria', 'Palpitazioni o ridotta tolleranza allo sforzo', 'Vertigine o instabilità', 'Difficoltà di equilibrio',
    'Perdite o urgenza urinaria', 'Peso pelvico'
]);
const identifier = /^[a-zA-Z][a-zA-Z0-9._-]{0,79}$/;
const numericFields = new Set(['duration', 'episodeDuration', 'morningMinutes', 'inactiveMinutes', 'rightCm', 'leftCm', 'offsetCm', 'onsetAmount']);
const dateFields = new Set(['onsetDate', 'observationDate', 'palpationDate', 'measurementDate', 'onsetReferenceDate']);

function properties(value: unknown, allowed: string[]) {
    const row = object(value);
    if (Object.keys(row).some(key => !allowed.includes(key))) fail('La bozza contiene campi non riconosciuti');
    return row;
}

function fieldText(value: unknown, limit: number, required = false): string {
    if (typeof value !== 'string' || value.length > limit || required && !value.trim() || value.includes('\0')) {
        fail('Valore della prima visita non valido');
    }
    return value;
}

function visitSurface(input: unknown): VisitSurface {
    const surface = properties(input, ['regionId','view','anchor']);
    const regionId = fieldText(surface.regionId, 120, true);
    if (!['front','back'].includes(surface.view) || !regionId.startsWith(surface.view + '_') || !/^[a-z0-9_]+$/.test(regionId)) {
        fail('Regione della superficie anatomica non valida');
    }
    const anchor = properties(surface.anchor, ['meshId','atlasVersion','faceIndex','barycentric']);
    const meshId = fieldText(anchor.meshId, 160, true);
    const atlasVersion = fieldText(anchor.atlasVersion, 120, true);
    const weights = anchor.barycentric;
    // The renderer rounds to seven decimals. Accept its tolerance at triangle edges.
    const tolerance = 0.00001;
    if (!Number.isSafeInteger(anchor.faceIndex) || anchor.faceIndex < 0 ||
        !Array.isArray(weights) || weights.length !== 3 ||
        weights.some(value => !Number.isFinite(value) || value < -tolerance || value > 1 + tolerance) ||
        Math.abs(weights.reduce((sum, value) => sum + value, 0) - 1) > tolerance) {
        fail('Punto della superficie anatomica non valido');
    }
    return {regionId, view:surface.view, anchor:{meshId, atlasVersion, faceIndex:anchor.faceIndex, barycentric:[...weights]}};
}

function contextOf(row: Record<string,unknown>, required: boolean): VisitContext {
    const location = fieldText(row.location, 240, required);
    const reason = fieldText(row.reason, 100, required);
    if (!reasons.has(reason) || !Array.isArray(row.domains) || row.domains.length > domains.size ||
        row.domains.some(domain => typeof domain !== 'string' || !domains.has(domain)) ||
        new Set(row.domains).size !== row.domains.length || required && !row.domains.length) {
        fail('Verifica ambito e motivo di accesso del problema');
    }
    const context: VisitContext = {location, domains: [...row.domains], reason};
    if (row.surface !== undefined) {
        if (!location.trim()) fail('Il punto anatomico richiede una sede');
        context.surface = visitSurface(row.surface);
    }
    return context;
}

function uniqueId(value: unknown, seen: Set<string>): string {
    const id = uuid(value)!.toLowerCase();
    if (seen.has(id)) fail('Identificativo ripetuto nella visita');
    seen.add(id);
    return id;
}

function isoDate(value:string): string {
    if (!value) return '';
    const date = new Date(value + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== value) {
        fail('Data della visita non valida');
    }
    return value;
}

function findingFields(input: unknown, tool: string): Record<string,string> {
    const entries = Object.entries(object(input));
    if (!entries.length || entries.length > 100) fail('Verifica i campi del rilievo');
    const fields: Record<string,string> = {};
    for (const [key, raw] of entries) {
        if (!identifier.test(key) || ['constructor', 'prototype'].includes(key)) fail('Campo del rilievo non valido');
        const value = fieldText(raw, 8000);
        if (value !== '' && (numericFields.has(key) || key === 'intensity' && ['pain','stiffness','swelling'].includes(tool))) {
            const number = Number(value);
            if (!/^\d+(?:\.\d+)?$/.test(value) || !Number.isFinite(number) ||
                key === 'intensity' && (!Number.isInteger(number) || number > 10) ||
                key === 'onsetAmount' && !Number.isInteger(number)) fail('Misura del rilievo non valida');
        }
        if (dateFields.has(key)) isoDate(value);
        fields[key] = value;
    }
    if (!Object.values(fields).some(value => value.trim()) || fields.intensity && fields.intensityStatus) fail('Verifica i valori del rilievo');
    return fields;
}

function interviewRows(input:unknown, previous: VisitInterview[], ids:Set<string>): VisitInterview[] {
    if (!Array.isArray(input) || input.length > 100) fail('Elenco revisioni del racconto non valido');
    return input.map(value => {
        const row = properties(value, ['id','at','original','rows']);
        const id = uniqueId(row.id, ids);
        const at = fieldText(row.at, 32, true);
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(at) ||
            !Number.isFinite(Date.parse(at)) || new Date(at).toISOString() !== at) fail('Data della revisione non valida');
        const original = fieldText(row.original, 16000, true);
        const prior = previous.find(interview => interview.id === id);
        if (prior && (prior.at !== at || prior.original !== original)) fail('Il testo originale della revisione è già registrato');
        if (!Array.isArray(row.rows) || row.rows.length > 200) fail('Elenco proposte non valido');
        const rows = row.rows.map((v:unknown) => {
            const p = properties(v, ['id','kind','value','quote','status']);
            if (!['symptom','site','duration','activity','words','domain'].includes(p.kind) ||
                !['pending','accepted','excluded','later'].includes(p.status)) fail('Proposta della revisione non valida');
            return {id:uniqueId(p.id, ids), kind:p.kind, value:fieldText(p.value,8000,true),
                quote:fieldText(p.quote,16000,true), status:p.status};
        });
        return {id, at, original, rows};
    });
}

export function validateFirstVisit(input: unknown, previous: VisitData | null): VisitData {
    const row = properties(input, ['selectedProblemId','problems','precautions','paperDocuments']);
    if (!Array.isArray(row.problems) || !row.problems.length || row.problems.length > 100) fail('La visita richiede almeno un problema');
    const originals = new Map((previous?.problems ?? []).flatMap(p => p.findings.map(f => [f.id, {problemId: p.id, finding: f}] as const)));
    const ids = new Set<string>();
    const problems: VisitProblem[] = row.problems.map((value: unknown) => {
        const problem = properties(value, ['id','location','domains','reason','surface','story','goal','findings','interviews']);
        const id = uniqueId(problem.id, ids);
        if (!Array.isArray(problem.findings) || problem.findings.length > 500) fail('Elenco rilievi non valido');
        const context = contextOf(problem, problem.findings.length > 0);
        const findings: VisitFinding[] = problem.findings.map((item: unknown) => {
            const finding = properties(item, ['id','tool','label','fields','context']);
            const findingId = uniqueId(finding.id, ids);
            const tool = fieldText(finding.tool, 80, true);
            if (!identifier.test(tool)) fail('Strumento non valido');
            const original = originals.get(findingId);
            if (original && (original.problemId !== id || original.finding.tool !== tool)) fail('Il rilievo appartiene a un altro problema o strumento');
            const snapshot = contextOf(properties(finding.context, ['location','domains','reason','surface']), true);
            if (!original && !isDeepStrictEqual(snapshot, context)) fail('Il contesto del nuovo rilievo deve corrispondere al problema');
            return {id: findingId, tool, label: fieldText(finding.label, 240, true),
                fields: findingFields(finding.fields, tool), context: original?.finding.context ?? snapshot};
        });
        const result:VisitProblem = {id, ...context, story: fieldText(problem.story, 5000), goal: fieldText(problem.goal, 5000), findings};
        if (problem.interviews !== undefined) {
            result.interviews = interviewRows(problem.interviews, previous?.problems.find(p => p.id === id)?.interviews ?? [], ids);
        }
        return result;
    });
    const selectedProblemId = uuid(row.selectedProblemId)!.toLowerCase();
    if (!problems.some(problem => problem.id === selectedProblemId)) fail('Problema selezionato non presente nella visita');
    const result: VisitData = {selectedProblemId, problems};
    if (row.precautions !== undefined) {
        const {status, notes} = properties(row.precautions, ['status','notes']);
        if (!['', 'pending', 'reviewed'].includes(status)) fail('Verifica lo stato delle precauzioni');
        result.precautions = {status, notes: fieldText(notes, 4000)};
    }
    if (row.paperDocuments !== undefined) {
        if (!Array.isArray(row.paperDocuments) || row.paperDocuments.length > 200) fail('Elenco documenti cartacei non valido');
        result.paperDocuments = row.paperDocuments.map((item: unknown) => {
            const doc = properties(item, ['id','title','date','notes']);
            return {id:uniqueId(doc.id, ids), title:fieldText(doc.title, 180, true),
                date:isoDate(fieldText(doc.date, 10)), notes:fieldText(doc.notes, 4000)};
        });
    }
    return result;
}
