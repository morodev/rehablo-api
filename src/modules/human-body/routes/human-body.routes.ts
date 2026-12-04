import { Router } from 'express';
import { requireAuth } from '../../../middleware/auth.js';
import { requireAnyPermission, requirePermission } from '../../../middleware/rbac.js';
import { resolveTenantSchema } from '../../../middleware/tenantSchema.js';

import questionnaireController from '../controllers/questionnaire.controller.js';
import scaleController from '../controllers/scale.controller.js';
import testController from '../controllers/test.controller.js';

const router = Router();

router.use(requireAuth, resolveTenantSchema);

// Questionari configurati dal centro
router.post('/questionnaire', requirePermission('clinical_content', 'create', 'tenant'), questionnaireController.saveQuestionnaire);
router.get('/questionnaires', requireAnyPermission(['clinical_content', 'read'], ['bodymap', 'read']), questionnaireController.getAllQuestionnaires);
router.get('/questionnaires/search', requireAnyPermission(['clinical_content', 'read'], ['bodymap', 'read']), questionnaireController.searchQuestionnaires);
router.put('/questionnaire/:questionnaireId', requirePermission('clinical_content', 'update', 'tenant'), questionnaireController.updateQuestionnaireById);
router.delete('/questionnaire/:questionnaireId', requirePermission('clinical_content', 'delete', 'tenant'), questionnaireController.deleteQuestionnaireById);
router.get('/questionnaire/:questionnaireId', requireAnyPermission(['clinical_content', 'read'], ['bodymap', 'read']), questionnaireController.getQuestionnaireById);

// Standardized scales catalog (public schema)
router.get('/scales', requireAnyPermission(['clinical_content', 'read'], ['evaluation', 'read']), scaleController.getAllScales);
router.get('/scales/search', requireAnyPermission(['clinical_content', 'read'], ['evaluation', 'read']), scaleController.searchScales);

// Standardized clinical/orthopedic tests catalog (public schema)
router.get('/tests', requireAnyPermission(['clinical_content', 'read'], ['evaluation', 'read']), testController.getAllTests);
router.get('/tests-orthopedic', requireAnyPermission(['clinical_content', 'read'], ['evaluation', 'read']), testController.getAllOrthopedicTests);
router.get('/tests-clinic', requireAnyPermission(['clinical_content', 'read'], ['evaluation', 'read']), testController.getAllClinicTests);
router.get('/tests/search', requireAnyPermission(['clinical_content', 'read'], ['evaluation', 'read']), testController.searchTests);

export default router;


