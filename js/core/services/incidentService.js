/* ==========================================================================
   INCIDENT SERVICE — Incident Data Management & Intelligence
   ========================================================================== */

import { store, incidents, timeline, operatorLog, system, loading } from '../core/store.js';
import { eventBus, EVENTS } from '../core/events.js';
import { CONFIG, generateId, formatTimestamp, calculateDistance } from '../core/config.js';

export const incidentService = {
  async initialize() {
    console.log('[IncidentService] Initializing...');
    // Set up periodic refresh
    this._startPeriodicRefresh();
  },

  async loadIncidents() {
    loading.setLoading('incidents', true);
    try {
      // In production: fetch from API
      // const response = await fetch('/api/incidents');
      // const data = await response.json();
      
      // Demo: load from local JSON
      const response = await fetch('data/demo/incidents.json');
      if (!response.ok) throw new Error('Failed to load incidents');
      const data = await response.json();
      
      // Enrich with computed fields
      const enriched = data.map(incident => this._enrichIncident(incident));
      
      store.set('incidents', enriched);
      this._updateCounters();
      
      // Update data source status
      system.updateDataSource('INCIDENT_FEED', 'DEMO', new Date().toISOString());
      
      eventBus.emit(EVENTS.DATA_LOADED, { source: 'incidents', count: enriched.length });
      return enriched;
    } catch (error) {
      console.error('[IncidentService] Load failed:', error);
      system.updateDataSource('INCIDENT_FEED', 'UNAVAILABLE', new Date().toISOString());
      throw error;
    } finally {
      loading.setLoading('incidents', false);
    }
  },

  _enrichIncident(incident) {
    const now = new Date();
    const detected = new Date(incident.detectedAt);
    const hoursSinceDetection = (now - detected) / 3600000;
    
    return {
      ...incident,
      id: incident.id || generateId('INC'),
      detectedAt: incident.detectedAt || now.toISOString(),
      updatedAt: incident.updatedAt || now.toISOString(),
      hoursSinceDetection: Math.round(hoursSinceDetection * 10) / 10,
      dataSources: incident.dataSources || [],
      riskScore: incident.riskScore ?? this._calculateBaseRisk(incident),
      trend: incident.trend || 'STABLE',
      aiConfidence: incident.aiConfidence ?? 0.5,
      affectedPopulation: incident.affectedPopulation || 0,
      responseStatus: incident.responseStatus || 'PENDING',
      location: incident.location || { name: 'Unknown', coordinates: [0, 0] },
      // Computed
      isCritical: incident.severity === 'CRITICAL',
      isActive: incident.status === 'ACTIVE',
      requiresAttention: incident.severity === 'CRITICAL' || incident.trend === 'ESCALATING'
    };
  },

  _calculateBaseRisk(incident) {
    let risk = 0;
    switch (incident.severity) {
      case 'CRITICAL': risk += 60; break;
      case 'HIGH': risk += 40; break;
      case 'MODERATE': risk += 20; break;
      case 'LOW': risk += 5; break;
    }
    // Population factor
    risk += Math.min(30, (incident.affectedPopulation || 0) / 1000);
    // Confidence factor
    risk += (incident.aiConfidence || 0.5) * 10;
    return Math.min(100, Math.round(risk));
  },

  _updateCounters() {
    const all = store.get('incidents') || [];
    const critical = all.filter(i => i.severity === 'CRITICAL').length;
    const active = all.filter(i => i.status === 'ACTIVE').length;
    const monitoring = all.filter(i => i.status === 'MONITORING').length;
    
    // Update UI counters via event
    eventBus.emit(EVENTS.DATA_REFRESHED, { 
      counters: { critical, active, monitoring } 
    });
  },

  _startPeriodicRefresh() {
    setInterval(() => {
      if (!loading.isLoading('incidents')) {
        this.loadIncidents().catch(console.error);
      }
    }, 5 * 60 * 1000); // Every 5 minutes
  },

  // =========================================================================
  // PUBLIC API
  // =========================================================================

  getAll() {
    return incidents.getAll();
  },

  getById(id) {
    return incidents.getById(id);
  },

  getCritical() {
    return incidents.getCritical();
  },

  getActive() {
    return incidents.getActive();
  },

  async createIncident(data) {
    const incident = this._enrichIncident({
      ...data,
      id: generateId('INC'),
      detectedAt: new Date().toISOString(),
      status: 'ACTIVE',
      severity: data.severity || 'MODERATE'
    });
    
    incidents.add(incident);
    timeline.add({
      incidentId: incident.id,
      type: 'DETECTION',
      message: `Incident detected: ${incident.type} at ${incident.location.name}`,
      source: 'SYSTEM'
    });
    
    operatorLog.add({
      action: 'INCIDENT_CREATED',
      details: { incidentId: incident.id, type: incident.type },
      result: 'SUCCESS'
    });
    
    eventBus.emit(EVENTS.INCIDENT_CREATED, incident);
    this._updateCounters();
    
    return incident;
  },

  async updateIncident(id, updates) {
    const incident = incidents.getById(id);
    if (!incident) throw new Error(`Incident ${id} not found`);
    
    const previousSeverity = incident.severity;
    const previousStatus = incident.status;
    
    incidents.update(id, updates);
    
    // Log significant changes
    if (updates.severity && updates.severity !== previousSeverity) {
      timeline.add({
        incidentId: id,
        type: 'STATUS_UPDATE',
        message: `Severity changed: ${previousSeverity} → ${updates.severity}`,
        source: 'OPERATOR'
      });
    }
    if (updates.status && updates.status !== previousStatus) {
      timeline.add({
        incidentId: id,
        type: updates.status === 'RESOLVED' ? 'RESOLUTION' : 'STATUS_UPDATE',
        message: `Status changed: ${previousStatus} → ${updates.status}`,
        source: 'OPERATOR'
      });
    }
    
    operatorLog.add({
      action: 'INCIDENT_UPDATED',
      details: { incidentId: id, updates },
      result: 'SUCCESS'
    });
    
    eventBus.emit(EVENTS.INCIDENT_UPDATED, { id, updates, previous: { severity: previousSeverity, status: previousStatus } });
    this._updateCounters();
  },

  async resolveIncident(id, resolutionNotes = '') {
    await this.updateIncident(id, { 
      status: 'RESOLVED', 
      resolutionNotes,
      resolvedAt: new Date().toISOString()
    });
    
    timeline.add({
      incidentId: id,
      type: 'RESOLUTION',
      message: `Incident resolved: ${resolutionNotes || 'No notes provided'}`,
      source: 'OPERATOR'
    });
    
    eventBus.emit(EVENTS.INCIDENT_RESOLVED, { id, resolutionNotes });
  },

  // Filtering
  getFiltered(filters) {
    let result = incidents.getAll();
    
    if (filters.type?.length) {
      result = result.filter(i => filters.type.includes(i.type));
    }
    if (filters.severity?.length) {
      result = result.filter(i => filters.severity.includes(i.severity));
    }
    if (filters.region?.length) {
      result = result.filter(i => filters.region.some(r => 
        i.location.name.toLowerCase().includes(r.toLowerCase())
      ));
    }
    if (filters.status?.length) {
      result = result.filter(i => filters.status.includes(i.status));
    }
    if (filters.timeRange) {
      const cutoff = this._getTimeRangeCutoff(filters.timeRange);
      result = result.filter(i => new Date(i.detectedAt) >= cutoff);
    }
    
    return result;
  },

  _getTimeRangeCutoff(range) {
    const now = new Date();
    switch (range) {
      case '1h': return new Date(now - 3600000);
      case '6h': return new Date(now - 6 * 3600000);
      case '24h': return new Date(now - 24 * 3600000);
      case '7d': return new Date(now - 7 * 24 * 3600000);
      default: return new Date(0);
    }
  },

  // Statistics
  getStatistics() {
    const all = incidents.getAll();
    return {
      total: all.length,
      critical: all.filter(i => i.severity === 'CRITICAL').length,
      high: all.filter(i => i.severity === 'HIGH').length,
      active: all.filter(i => i.status === 'ACTIVE').length,
      monitoring: all.filter(i => i.status === 'MONITORING').length,
      resolved: all.filter(i => i.status === 'RESOLVED').length,
      byType: this._groupBy(all, 'type'),
      bySeverity: this._groupBy(all, 'severity'),
      avgRiskScore: all.reduce((sum, i) => sum + (i.riskScore || 0), 0) / (all.length || 1),
      totalAffected: all.reduce((sum, i) => sum + (i.affectedPopulation || 0), 0)
    };
  },

  _groupBy(array, key) {
    return array.reduce((acc, item) => {
      const val = item[key] || 'UNKNOWN';
      acc[val] = (acc[val] || 0) + 1;
      return acc;
    }, {});
  },

  // Distance calculation
  getIncidentsNear(coords, radiusKm = 50) {
    return incidents.getAll()
      .map(i => ({ ...i, distance: calculateDistance(coords, i.location.coordinates) }))
      .filter(i => i.distance <= radiusKm)
      .sort((a, b) => a.distance - b.distance);
  }
};

export default incidentService;
