import {sequelize} from '../../../config/database.js';
import {getCurrentTenantId} from '../../../middleware/auth.js';
import {assertClinicalWriteContext,clinicalInputError} from '../../evaluations/services/clinicalWriteGuard.js';
import RawFile from '../models/rawFile.model.js';
import { createHash } from 'node:crypto';
import { authorizedIngestion } from '../services/authorizedIngestion.service.js';
import { Request, Response } from 'express';
import { asyncHandler } from '../../../utils/asyncHandler.js';
import { sendErrorResponse, sendSuccessResponse } from '../../../utils/response.js';
import { listDeviceSources } from '../mapping/deviceMappings.js';
import { applyMapping, inspectCsv, parseCsv } from '../mapping/mappingEngine.js';
import { resolveDeviceMapping } from '../mapping/mappingResolver.js';
import { ingestObservations, prepareObservationRows, loadMetricInfo, type ObservationInput } from '../services/observation.service.js';
import { assertEvaluationEditable } from '../../evaluations/services/evaluationGuard.js';

/**
 * Elenco delle sorgenti/dispositivi disponibili per l'import (alimenta il menù a tendina del frontend,
 * da cui l'operatore sceglie il `sourceId`). In futuro arriverà dal catalogo `DeviceSource`.
 */
export const sources = asyncHandler(async (_req: Request, res: Response) => {
    return sendSuccessResponse(res, 200, listDeviceSources(), 'Sorgenti con mappatura CSV');
});

/**
 * ISPEZIONE CSV (per il mapping wizard): restituisce colonne + righe di esempio, senza mappare nulla.
 * L'operatore poi trascina colonna -> metrica e salva un ImportProfile.
 * Body JSON: { csv }.
 */
export const inspect = asyncHandler(async (req: Request, res: Response) => {
    const { csv } = req.body as { csv?: string };
    if (!csv) {
        return sendErrorResponse(res, 400, 'csv è obbligatorio');
    }
    return sendSuccessResponse(res, 200, inspectCsv(csv), 'Anteprima CSV');
});

/**
 * Canale ③ IMPORT FILE (CSV).
 * Body JSON: { sourceId, patientId, csv }  (l'upload multipart con `multer` è l'upgrade di Fase 1).
 * - `sourceId`: scelto dall'operatore -> determina QUALE mappatura usare.
 * - il motore traduce il CSV nelle metriche canoniche + calcola le derivate (LSI).
 * - l'imbuto unico salva le Observation.
 */
export const importCsv = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const tenantId = req.user!.tenants[0].id;
    const operatorId = req.user!.id;
    const { sourceId, patientId, csv, evaluationId, humanBodyPointId } = req.body as {
        sourceId?: string;
        patientId?: string;
        csv?: string;
        evaluationId?: string;
        humanBodyPointId?: string;
    };

    if (!sourceId || !patientId || !csv) {
        return sendErrorResponse(res, 400, 'sourceId, patientId e csv sono obbligatori');
    }

    // FASE E: se l'import è agganciato a una valutazione, questa deve essere ancora modificabile.
    await assertEvaluationEditable(schema, evaluationId, req.access?.scope === 'own' ? req.access.userId : undefined);

    const mapping = await resolveDeviceMapping(sourceId);
    if (!mapping) {
        return sendErrorResponse(
            res,
            404,
            `Nessuna mappatura per "${sourceId}". Crea un profilo di import (wizard) prima di importare.`
        );
    }

    // Il dizionario (unità canoniche + verso) serve al motore per conversione e prova migliore.
    const dictionary = await loadMetricInfo();
    const { measurements, warnings } = applyMapping(csv, mapping, dictionary);

    // Da misura mappata -> input canonico per l'imbuto, agganciando il paziente scelto dall'operatore
    // e, quando presenti (FASE E), la valutazione e il punto del corpo umano.
    const inputs=csvObservationInputs(measurements,mapping,req.body);
    if(req.body.previewFingerprint!==undefined&&req.body.previewFingerprint!==csvPreviewFingerprint(req.body,mapping,dictionary))throw clinicalInputError('Il file o il profilo è cambiato: aggiorna l’anteprima prima di importare',409);

    const fingerprintInput={sourceId,patientId,csv,evaluationId:evaluationId??null,humanBodyPointId:humanBodyPointId??null,pointToCreate:req.body.pointToCreate??null,rawFileId:req.body.rawFileId??null,...(req.body.previewFingerprint===undefined?{}:{previewFingerprint:req.body.previewFingerprint})};
    const operationId=req.body.operationId??('csv:'+createHash('sha256').update(JSON.stringify(fingerprintInput)).digest('hex'));
    const result=await authorizedIngestion(req,inputs,{operationId,pointToCreate:req.body.pointToCreate,fingerprintInput});

    return sendSuccessResponse(
        res,
        201,
        {
            imported: result.created.length,
            skipped: result.skipped,
            warnings,
            observations: result.created,
            humanBodyPoint:result.humanBodyPoint,
            replayed:result.replayed
        },
        `Import da ${mapping.label} completato`
    );
});




export function csvObservationInputs(measurements:any[],mapping:any,body:any):ObservationInput[]{
 const {patientId,evaluationId,humanBodyPointId}=body;
    return measurements.map((m) => ({
        patientId,
        rawFileId:body.rawFileId??null,
        evaluationId: evaluationId ?? null,
        humanBodyPointId: humanBodyPointId ?? null,
        metricCode: m.metricCode,
        value: m.value,
        unit: m.unit,
        side: m.side,
        effectiveDateTime: m.effectiveDateTime,
        sourceId: m.sourceId,
        aggregation: m.aggregation,
        calculationMethod: m.calculationMethod ?? null,
        provenance: m.provenance,
        metadata: { device: mapping.label, vendor: mapping.vendor }
    }));
}

export function csvPreviewFingerprint(body:any,mapping:any,dictionary:any):string {const canonical=(value:any):any=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;return createHash('sha256').update(JSON.stringify(canonical({sourceId:body.sourceId,patientId:body.patientId,csv:body.csv,evaluationId:body.evaluationId??null,humanBodyPointId:body.humanBodyPointId??null,pointToCreate:body.pointToCreate??null,mapping,dictionary}))).digest('hex');}

/** Mapping and ingestion validation only. No raw file, point or Observation is created. */
export const preview=asyncHandler(async(req:Request,res:Response)=>{
 const body=req.body;const {sourceId,patientId,csv}=body;if(typeof sourceId!=='string'||typeof patientId!=='string'||typeof csv!=='string'||!sourceId||!patientId||!csv||csv.length>5_000_000)throw clinicalInputError('sourceId, patientId e csv sono obbligatori; il CSV deve rispettare il limite di 5 MB');
 const result=await sequelize.transaction(async transaction=>{
  const context={patientId,evaluationId:body.evaluationId??null,humanBodyPointId:body.humanBodyPointId??null};await assertClinicalWriteContext(req,context,transaction);
  if(body.rawFileId&&!await RawFile.schema(req.tenantSchema!).findOne({where:{id:body.rawFileId,uploadedBy:req.user!.id},transaction}))throw clinicalInputError('File originale non disponibile',404);
  const mapping=await resolveDeviceMapping(sourceId);if(!mapping)throw clinicalInputError('Nessuna mappatura disponibile per la sorgente',404);
  const dictionary=await loadMetricInfo();const {measurements,warnings}=applyMapping(csv,mapping,dictionary);const inputs=csvObservationInputs(measurements,mapping,{...body,...context});
  const {toCreate,skipped}=prepareObservationRows(inputs,{tenantId:getCurrentTenantId(req),operatorId:req.user!.id},dictionary);
  return {observations:toCreate,skipped,warnings,rowCount:parseCsv(csv).length,previewFingerprint:csvPreviewFingerprint(body,mapping,dictionary)};
 });return sendSuccessResponse(res,200,result,'Anteprima delle misure da importare');
});
export default {sources,inspect,importCsv,preview};
