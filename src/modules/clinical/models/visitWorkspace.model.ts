import {DataTypes, Model} from 'sequelize';
import {sequelize} from '../../../config/database.js';
import type {VisitWorkspaceData} from '../services/visitWorkspace.policy.js';

export class VisitWorkspace extends Model {
    declare carePathId: string;
    declare authorUserId: string;
    declare version: number;
    declare data: VisitWorkspaceData;
}

VisitWorkspace.init({
    carePathId: {type: DataTypes.UUID, primaryKey: true},
    authorUserId: {type: DataTypes.UUID, primaryKey: true},
    version: {type: DataTypes.INTEGER, allowNull: false},
    data: {type: DataTypes.JSONB, allowNull: false}
}, {sequelize, modelName: 'clinicalVisitWorkspace', tableName: 'clinical_visit_workspaces'});
