import Evaluation from '../models/evaluation.model.js';
import type { Transaction } from 'sequelize';

/** Errore applicativo con statusCode, gestito da errorHandler.ts. */
function httpError(statusCode: number, message: string): Error {
    const err = new Error(message) as Error & { statusCode: number };
    err.statusCode = statusCode;
    return err;
}

function isSameDay(a: Date, b: Date): boolean {
    return (
        a.getFullYear() === b.getFullYear() &&
        a.getMonth() === b.getMonth() &&
        a.getDate() === b.getDate()
    );
}

/** Modifiche consentite alle bozze create nella giornata corrente. */
export function isEvaluationEditable(evaluation: Evaluation): boolean {
    if (evaluation.get('status') !== 'DRAFT') return false;
    const createdAt = evaluation.get('createdAt') as Date | undefined;
    if (!createdAt) return false;
    return isSameDay(new Date(createdAt), new Date());
}

/**
 * Guardia da chiamare nei save dei sotto-record clinici PRIMA di scrivere: se la valutazione target
 * non è più modificabile risponde `409`. Se `evaluationId` è assente (flusso legacy senza valutazione)
 * non blocca nulla, per retrocompatibilità.
 */
export async function assertEvaluationEditable(
    schema: string,
    evaluationId?: string | null,
    ownerUserId?: string,
    transaction?: Transaction
): Promise<void> {
    if (!evaluationId) return;
    const evaluation = await Evaluation.schema(schema).findByPk(evaluationId, {
        transaction,
        // Keep the evaluation editable until all writes in this operation have finished.
        ...(transaction ? { lock: transaction.LOCK.SHARE } : {})
    });
    if (!evaluation) {
        throw httpError(404, 'Valutazione non trovata');
    }
    if (ownerUserId && evaluation.get('userId') !== ownerUserId) {
        throw httpError(404, 'Valutazione non trovata');
    }
    if (!isEvaluationEditable(evaluation)) {
        throw httpError(
            409,
            'La registrazione è chiusa o appartiene a un’altra giornata.'
        );
    }
}
