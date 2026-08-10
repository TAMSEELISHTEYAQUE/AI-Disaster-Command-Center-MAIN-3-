/* ==========================================================================
   RESOURCE SERVICE — Response Resource Management & Tracking
   ========================================================================== */

import { store, resources, system, loading } from '../core/store.js';
import { eventBus, EVENTS } from '../core/events.js';
import { CONFIG, generateId, calculateDistance } from '../core/config.js';

export const resourceService = {
  async initialize() {
    console.log('[ResourceService] Initializing...');
  },

  async loadResources() {
    loading.setLoading('resources', true);
    try {
      const response = await fetch('data/demo/resources.json');
      if (!response.ok) throw new Error('Failed to load resources');
      const data = await response.json();
      
      const enriched = data.map(r => this._enrichResource(r));
      store.set('resources', enriched);
      
      system.updateDataSource('RESOURCE_TRACKER', 'DEMO', new Date().toISOString());
      eventBus.emit(EVENTS.DATA_LOADED, { source: 'resources', count: enriched.length });
      
      return enriched;
    } catch (error) {
      console.error('[ResourceService] Load failed:', error);
      system.updateDataSource('RESOURCE_TRACKER', 'UNAVAILABLE', new Date().toISOString());
      throw error;
    } finally {
      loading.setLoading('resources', false);
    }
  },

  _enrichResource(resource) {
    const typeConfig = CONFIG.resourceTypes[resource.type] || {};
    return {
      ...resource,
      id: resource.id || generateId('RES'),
      type: resource.type || 'NDRF',
      location: resource.location || { name: 'HQ', coordinates: CONFIG.map.defaultCenter },
      status: resource.status || 'AVAILABLE',
      availability: resource.availability !== undefined ? resource.availability : 100,
      currentMission: resource.currentMission || null,
      capabilities: resource.capabilities || typeConfig.capabilities || [],
      lastUpdate: resource.lastUpdate || new Date().toISOString(),
      eta: resource.eta || null,
      // Computed
      isDeployable: CONFIG.resourceStatuses[resource.status]?.deployable ?? false,
      typeLabel: typeConfig.label || resource.type,
      typeIcon: typeConfig.icon || 'users',
      typeColor: typeConfig.color || CONFIG.colorPrimary
    };
  },

  // =========================================================================
  // RESOURCE OPERATIONS
  // =========================================================================

  getAll() {
    return resources.getAll();
  },

  getById(id) {
    return resources.getById(id);
  },

  getAvailable() {
    return resources.getAvailable();
  },

  getByType(type) {
    return resources.getByType(type);
  },

  getByIncident(incidentId) {
    return resources.getByIncident(incidentId);
  },

  getNearby(coords, radiusKm = 100, availableOnly = true) {
    let pool = availableOnly ? this.getAvailable() : this.getAll();
    return pool
      .map(r => ({ ...r, distance: calculateDistance(coords, r.location.coordinates) }))
      .filter(r => r.distance <= radiusKm)
      .sort((a, b) => a.distance - b.distance);
  },

  async updateStatus(resourceId, status, missionId = null) {
    const resource = this.getById(resourceId);
    if (!resource) throw new Error(`Resource ${resourceId} not found`);
    
    const previousStatus = resource.status;
    const statusConfig = CONFIG.resourceStatuses[status];
    
    if (!statusConfig) throw new Error(`Invalid status: ${status}`);
    
    resources.updateStatus(resourceId, status, missionId);
    
    // Log status change
    eventBus.emit(EVENTS.RESOURCE_STATUS_CHANGE, { 
      resourceId, 
      previousStatus, 
      newStatus: status,
      missionId 
    });
    
    // Update map marker
    eventBus.emit('map:resource:update', { resourceId, status });
    
    return true;
  },

  async deploy(resourceId, missionId) {
    const resource = this.getById(resourceId);
    if (!resource) throw new Error(`Resource ${resourceId} not found`);
    if (!resource.isDeployable) throw new Error(`Resource ${resourceId} not deployable (status: ${resource.status})`);
    
    resources.assign(resourceId, missionId);
    
    eventBus.emit(EVENTS.RESOURCE_DEPLOYED, { resource, missionId });
    
    return true;
  },

  async returnToBase(resourceId) {
    await this.updateStatus(resourceId, 'AVAILABLE');
    eventBus.emit(EVENTS.RESOURCE_RETURNED, { resourceId });
  },

  async assignToMission(resourceId, missionId) {
    return this.deploy(resourceId, missionId);
  },

  async createResource(data) {
    const resource = this._enrichResource({
      ...data,
      id: generateId('RES'),
      status: 'AVAILABLE',
      lastUpdate: new Date().toISOString()
    });
    
    const current = store.get('resources') || [];
    store.set('resources', [...current, resource]);
    
    return resource;
  },

  // =========================================================================
  // TRACKING & MOVEMENT
  // =========================================================================

  async updateLocation(resourceId, coordinates, locationName = null) {
    const resource = this.getById(resourceId);
    if (!resource) throw new Error(`Resource ${resourceId} not found`);
    
    const updated = {
      location: {
        coordinates,
        name: locationName || resource.location.name
      },
      lastUpdate: new Date().toISOString()
    };
    
    // Update in store
    const all = store.get('resources') || [];
    const index = all.findIndex(r => r.id === resourceId);
    if (index >= 0) {
      all[index] = { ...all[index], ...updated };
      store.set('resources', [...all]);
    }
    
    // Emit for map update
    eventBus.emit('map:resource:move', { resourceId, coordinates });
    
    return true;
  },

  async updateETA(resourceId, eta) {
    const all = store.get('resources') || [];
    const index = all.findIndex(r => r.id === resourceId);
    if (index >= 0) {
      all[index] = { ...all[index], eta, lastUpdate: new Date().toISOString() };
      store.set('resources', [...all]);
    }
  },

  // =========================================================================
  // STATISTICS
  // =========================================================================

  getStatistics() {
    const all = this.getAll();
    const byStatus = {};
    const byType = {};
    
    for (const r of all) {
      byStatus[r.status] = (byStatus[r.status] || 0) + 1;
      byType[r.type] = (byType[r.type] || 0) + 1;
    }
    
    return {
      total: all.length,
      available: byStatus.AVAILABLE || 0,
      deployed: byStatus.DEPLOYED || 0,
      enRoute: byStatus.EN_ROUTE || 0,
      busy: byStatus.BUSY || 0,
      unavailable: byStatus.UNAVAILABLE || 0,
      byType,
      byStatus,
      deployableCount: all.filter(r => r.isDeployable).length
    };
  },

  getStatusSummary() {
    const stats = this.getStatistics();
    return Object.entries(CONFIG.resourceStatuses)
      .map(([key, config]) => ({
        status: key,
        label: config.label,
        count: stats.byStatus[key] || 0,
        color: config.color,
        deployable: config.deployable
      }));
  }
};

export default resourceService;
