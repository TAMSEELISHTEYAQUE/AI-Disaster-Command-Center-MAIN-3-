/* ==========================================================================
   MISSION SERVICE — Mission Lifecycle Management
   ========================================================================== */

import { store, missions, resources, timeline, operatorLog, system, loading } from '../core/store.js';
import { eventBus, EVENTS } from '../core/events.js';
import { CONFIG, generateId, formatTimestamp, calculateDistance } from '../core/config.js';
import { routingService } from './routingService.js';

export const missionService = {
  async initialize() {
    console.log('[MissionService] Initializing...');
  },

  async loadMissions() {
    // Missions are created dynamically, but load any persisted
    try {
      const response = await fetch('data/demo/missions.json');
      if (response.ok) {
        const data = await response.json();
        store.set('missions', data.map(m => this._enrichMission(m)));
      }
    } catch {
      // No persisted missions, start fresh
      store.set('missions', []);
    }
  },

  _enrichMission(mission) {
    return {
      ...mission,
      id: mission.id || generateId('MSN'),
      createdAt: mission.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: mission.status || 'PLANNED',
      priority: mission.priority || 'NORMAL',
      timeline: mission.timeline || [],
      // Computed
      progress: CONFIG.missionStatuses[mission.status]?.progress || 0,
      statusLabel: CONFIG.missionStatuses[mission.status]?.label || mission.status,
      statusColor: CONFIG.missionStatuses[mission.status]?.color || CONFIG.colorTextSecondary
    };
  },

  // =========================================================================
  // MISSION LIFECYCLE
  // =========================================================================

  async createMission(data) {
    const {
      incidentId,
      resourceId,
      objective,
      origin,
      destination,
      priority = 'NORMAL',
      routeId = null
    } = data;

    // Validate
    const incident = store.get('incidents')?.find(i => i.id === incidentId);
    if (!incident) throw new Error('Incident not found');
    
    const resource = resources.getById(resourceId);
    if (!resource) throw new Error('Resource not found');
    if (!resource.isDeployable) throw new Error('Resource not available for deployment');

    const mission = this._enrichMission({
      id: generateId('MSN'),
      incidentId,
      resourceId,
      objective,
      origin: origin || resource.location,
      destination,
      priority,
      routeId,
      status: 'PLANNED',
      createdAt: new Date().toISOString(),
      createdBy: store.get('currentOperator').id,
      approvedBy: null,
      approvedAt: null,
      deployedAt: null,
      completedAt: null,
      timeline: [{
        status: 'PLANNED',
        timestamp: new Date().toISOString(),
        actor: store.get('currentOperator').id,
        note: 'Mission created'
      }]
    });

    missions.add(mission);
    
    // Add to timeline
    timeline.add({
      incidentId,
      type: 'RESOURCE_ASSIGNMENT',
      message: `Mission created: ${objective} for ${resource.typeLabel}`,
      source: 'OPERATOR',
      metadata: { missionId: mission.id, resourceId }
    });

    operatorLog.add({
      action: 'MISSION_CREATED',
      details: { missionId: mission.id, incidentId, resourceId, objective },
      result: 'SUCCESS'
    });

    eventBus.emit(EVENTS.MISSION_CREATED, mission);
    
    return mission;
  },

  async approveMission(missionId, operatorId = null) {
    const mission = missions.getById(missionId);
    if (!mission) throw new Error('Mission not found');
    if (mission.status !== 'PLANNED') throw new Error(`Cannot approve mission in status: ${mission.status}`);

    missions.update(missionId, {
      status: 'APPROVED',
      approvedBy: operatorId || store.get('currentOperator').id,
      approvedAt: new Date().toISOString()
    });

    this._addTimelineEvent(missionId, 'APPROVED', 'Mission approved by operator');

    operatorLog.add({
      action: 'MISSION_APPROVED',
      details: { missionId },
      result: 'SUCCESS'
    });

    eventBus.emit(EVENTS.MISSION_APPROVED, { missionId, mission: missions.getById(missionId) });
    
    return missions.getById(missionId);
  },

  async deployMission(missionId) {
    const mission = missions.getById(missionId);
    if (!mission) throw new Error('Mission not found');
    if (mission.status !== 'APPROVED') throw new Error(`Mission must be approved first (current: ${mission.status})`);

    missions.updateStatus(missionId, 'DEPLOYING');
    this._addTimelineEvent(missionId, 'DEPLOYING', 'Mission deployment initiated');

    // Update resource status
    if (mission.resourceId) {
      await resources.updateStatus(mission.resourceId, 'DEPLOYED', missionId);
    }

    operatorLog.add({
      action: 'MISSION_DEPLOYED',
      details: { missionId },
      result: 'SUCCESS'
    });

    eventBus.emit(EVENTS.MISSION_DEPLOYED, { missionId, mission: missions.getById(missionId) });
    
    // Auto-transition to EN_ROUTE after short delay
    setTimeout(() => this.startMission(missionId), 2000);
  },

  async startMission(missionId) {
    const mission = missions.getById(missionId);
    if (!mission) throw new Error('Mission not found');
    if (!['DEPLOYING', 'APPROVED'].includes(mission.status)) return;

    missions.updateStatus(missionId, 'EN_ROUTE');
    this._addTimelineEvent(missionId, 'EN_ROUTE', 'Resource en route to destination');

    if (mission.resourceId) {
      await resources.updateStatus(mission.resourceId, 'EN_ROUTE', missionId);
    }

    eventBus.emit(EVENTS.MISSION_UPDATED, { missionId, status: 'EN_ROUTE' });
  },

  async arriveOnScene(missionId) {
    const mission = missions.getById(missionId);
    if (!mission) throw new Error('Mission not found');

    missions.updateStatus(missionId, 'ON_SCENE');
    this._addTimelineEvent(missionId, 'ON_SCENE', 'Resource arrived on scene');

    if (mission.resourceId) {
      await resources.updateStatus(mission.resourceId, 'BUSY', missionId);
    }

    eventBus.emit(EVENTS.MISSION_UPDATED, { missionId, status: 'ON_SCENE' });
  },

  async startOperations(missionId) {
    const mission = missions.getById(missionId);
    if (!mission) throw new Error('Mission not found');

    missions.updateStatus(missionId, 'OPERATIONS');
    this._addTimelineEvent(missionId, 'OPERATIONS', 'Active operations commenced');

    eventBus.emit(EVENTS.MISSION_UPDATED, { missionId, status: 'OPERATIONS' });
  },

  async completeMission(missionId, outcomeNotes = '') {
    const mission = missions.getById(missionId);
    if (!mission) throw new Error('Mission not found');

    missions.updateStatus(missionId, 'COMPLETED');
    missions.update(missionId, { 
      completedAt: new Date().toISOString(),
      outcomeNotes 
    });
    this._addTimelineEvent(missionId, 'COMPLETED', `Mission completed: ${outcomeNotes || 'Objectives achieved'}`);

    // Release resource
    if (mission.resourceId) {
      await resources.updateStatus(mission.resourceId, 'AVAILABLE');
    }

    operatorLog.add({
      action: 'MISSION_COMPLETED',
      details: { missionId, outcomeNotes },
      result: 'SUCCESS'
    });

    eventBus.emit(EVENTS.MISSION_COMPLETED, { missionId, mission: missions.getById(missionId) });
  },

  async abortMission(missionId, reason = '') {
    const mission = missions.getById(missionId);
    if (!mission) throw new Error('Mission not found');

    missions.updateStatus(missionId, 'ABORTED');
    missions.update(missionId, { abortedAt: new Date().toISOString(), abortReason: reason });
    this._addTimelineEvent(missionId, 'ABORTED', `Mission aborted: ${reason || 'No reason provided'}`);

    // Release resource
    if (mission.resourceId) {
      await resources.updateStatus(mission.resourceId, 'AVAILABLE');
    }

    operatorLog.add({
      action: 'MISSION_ABORTED',
      details: { missionId, reason },
      result: 'SUCCESS'
    });

    eventBus.emit(EVENTS.MISSION_ABORTED, { missionId, reason });
  },

  _addTimelineEvent(missionId, status, note) {
    const mission = missions.getById(missionId);
    if (!mission) return;
    
    const timeline = [...(mission.timeline || []), {
      status,
      timestamp: new Date().toISOString(),
      actor: store.get('currentOperator').id,
      note
    }];
    
    missions.update(missionId, { timeline });
  },

  // =========================================================================
  // PUBLIC API
  // =========================================================================

  getAll() {
    return missions.getAll();
  },

  getById(id) {
    return missions.getById(id);
  },

  getByIncident(incidentId) {
    return missions.getByIncident(incidentId);
  },

  getActive() {
    return missions.getActive();
  },

  getByResource(resourceId) {
    return missions.getAll().filter(m => m.resourceId === resourceId);
  },

  getByStatus(status) {
    return missions.getAll().filter(m => m.status === status);
  },

  // Statistics
  getStatistics() {
    const all = this.getAll();
    return {
      total: all.length,
      planned: all.filter(m => m.status === 'PLANNED').length,
      approved: all.filter(m => m.status === 'APPROVED').length,
      deploying: all.filter(m => m.status === 'DEPLOYING').length,
      enRoute: all.filter(m => m.status === 'EN_ROUTE').length,
      onScene: all.filter(m => m.status === 'ON_SCENE').length,
      operations: all.filter(m => m.status === 'OPERATIONS').length,
      completed: all.filter(m => m.status === 'COMPLETED').length,
      aborted: all.filter(m => m.status === 'ABORTED').length,
      byPriority: this._groupBy(all, 'priority'),
      avgDuration: this._calculateAvgDuration(all.filter(m => m.completedAt))
    };
  },

  _groupBy(array, key) {
    return array.reduce((acc, item) => {
      const val = item[key] || 'UNKNOWN';
      acc[val] = (acc[val] || 0) + 1;
      return acc;
    }, {});
  },

  _calculateAvgDuration(completed) {
    if (completed.length === 0) return 0;
    const total = completed.reduce((sum, m) => {
      const start = new Date(m.deployedAt || m.createdAt).getTime();
      const end = new Date(m.completedAt).getTime();
      return sum + (end - start);
    }, 0);
    return total / completed.length;
  }
};

export default missionService;
