/* ==========================================================================
   CITIZEN SERVICE — Citizen Report Intelligence & Verification Workflow
   ========================================================================== */

import { store, system, loading } from '../core/store.js';
import { eventBus, EVENTS } from '../core/events.js';
import { CONFIG, generateId, formatTimestamp, calculateDistance } from '../core/config.js';

export const citizenService = {
  async initialize() {
    console.log('[CitizenService] Initializing...');
  },

  async loadReports() {
    loading.setLoading('reports', true);
    try {
      const response = await fetch('data/demo/citizenReports.json');
      if (!response.ok) throw new Error('Failed to load citizen reports');
      const data = await response.json();
      
      const enriched = data.map(report => this._enrichReport(report));
      store.set('citizenReports', enriched);
      
      system.updateDataSource('CITIZEN_REPORTS', 'DEMO', new Date().toISOString());
      eventBus.emit(EVENTS.DATA_LOADED, { source: 'citizenReports', count: enriched.length });
      
      return enriched;
    } catch (error) {
      console.error('[CitizenService] Load failed:', error);
      system.updateDataSource('CITIZEN_REPORTS', 'UNAVAILABLE', new Date().toISOString());
      throw error;
    } finally {
      loading.setLoading('reports', false);
    }
  },

  _enrichReport(report) {
    return {
      ...report,
      id: report.id || generateId('CR'),
      timestamp: report.timestamp || new Date().toISOString(),
      location: report.location || { name: 'Unknown', coordinates: [0, 0], gpsAccuracy: 0 },
      gps: report.gps || report.location?.coordinates || [0, 0],
      status: report.status || 'PENDING', // PENDING, VERIFIED, REJECTED, DUPLICATE, LINKED
      verification: report.verification || {
        locationValidated: false,
        duplicateChecked: false,
        crossChecked: false,
        aiConfidence: 0,
        operatorReviewed: false
      },
      severity: report.severity || 'MODERATE',
      description: report.description || '',
      media: report.media || [], // { type: 'image'|'video', url, thumbnail, timestamp }
      linkedIncidentId: report.linkedIncidentId || null,
      source: report.source || 'MOBILE_APP',
      reporter: report.reporter || { anonymous: true }
    };
  },

  // =========================================================================
  // VERIFICATION WORKFLOW
  // =========================================================================

  async validateLocation(reportId) {
    const report = this.getById(reportId);
    if (!report) throw new Error('Report not found');
    
    // Simulate GPS validation
    const gps = report.gps;
    const valid = gps && gps[0] !== 0 && gps[1] !== 0;
    
    this.updateVerification(reportId, { locationValidated: valid });
    
    if (valid) {
      // Reverse geocode for location name
      report.location.name = await this._reverseGeocode(gps) || report.location.name;
    }
    
    return valid;
  },

  async checkDuplicates(reportId) {
    const report = this.getById(reportId);
    if (!report) throw new Error('Report not found');
    
    const allReports = this.getAll();
    const recent = allReports.filter(r => 
      r.id !== reportId &&
      r.timestamp > new Date(Date.now() - 2 * 3600000).toISOString() && // Last 2 hours
      calculateDistance(r.gps, report.gps) < 2 // Within 2km
    );
    
    const isDuplicate = recent.length > 0;
    this.updateVerification(reportId, { duplicateChecked: true });
    
    if (isDuplicate) {
      this.updateReport(reportId, { status: 'DUPLICATE', duplicateOf: recent[0].id });
    }
    
    return { isDuplicate, duplicates: recent };
  },

  async crossCheck(reportId) {
    const report = this.getById(reportId);
    if (!report) throw new Error('Report not found');
    
    // Cross-check with other data sources
    const incidents = store.get('incidents') || [];
    const nearbyIncidents = incidents.filter(i => 
      calculateDistance(i.location.coordinates, report.gps) < 10
    );
    
    const satellite = store.get('satelliteData') || [];
    const satelliteConfirm = satellite.some(s => 
      s.detectedArea && this._pointInPolygon(report.gps, s.detectedArea)
    );
    
    this.updateVerification(reportId, { 
      crossChecked: true,
      crossCheckResults: {
        nearbyIncidents: nearbyIncidents.length,
        satelliteConfirmed: satelliteConfirm
      }
    });
    
    return { nearbyIncidents, satelliteConfirm };
  },

  async assessAIConfidence(reportId) {
    const report = this.getById(reportId);
    if (!report) throw new Error('Report not found');
    
    let confidence = 0.3; // Base
    
    // Location validated
    if (report.verification.locationValidated) confidence += 0.15;
    
    // Not duplicate
    if (report.verification.duplicateChecked && report.status !== 'DUPLICATE') confidence += 0.1;
    
    // Cross-check results
    const cross = report.verification.crossCheckResults;
    if (cross?.nearbyIncidents > 0) confidence += 0.2;
    if (cross?.satelliteConfirmed) confidence += 0.25;
    
    // Media presence
    if (report.media?.length > 0) confidence += 0.1;
    
    // Reporter credibility (simplified)
    if (!report.reporter?.anonymous) confidence += 0.1;
    
    confidence = Math.min(0.95, confidence);
    
    this.updateVerification(reportId, { aiConfidence: confidence });
    
    // Auto-verify if high confidence
    if (confidence > 0.8) {
      await this.verifyReport(reportId, 'AUTO_HIGH_CONFIDENCE');
    }
    
    return confidence;
  },

  async verifyReport(reportId, verifiedBy = 'OPERATOR') {
    const report = this.getById(reportId);
    if (!report) throw new Error('Report not found');
    
    this.updateReport(reportId, { 
      status: 'VERIFIED',
      verifiedAt: new Date().toISOString(),
      verifiedBy
    });
    
    this.updateVerification(reportId, { operatorReviewed: true });
    
    // Link to nearby incident or create new
    await this._linkToIncident(reportId);
    
    eventBus.emit(EVENTS.REPORT_VERIFIED, { reportId, verifiedBy });
    return true;
  },

  async rejectReport(reportId, reason = '') {
    this.updateReport(reportId, { 
      status: 'REJECTED',
      rejectionReason: reason,
      rejectedAt: new Date().toISOString()
    });
    
    eventBus.emit(EVENTS.REPORT_REJECTED, { reportId, reason });
  },

  async _linkToIncident(reportId) {
    const report = this.getById(reportId);
    if (!report) return;
    
    const incidents = store.get('incidents') || [];
    const nearby = incidents
      .filter(i => i.status === 'ACTIVE' && calculateDistance(i.location.coordinates, report.gps) < 15)
      .sort((a, b) => calculateDistance(a.location.coordinates, report.gps) - calculateDistance(b.location.coordinates, report.gps));
    
    if (nearby.length > 0) {
      const incident = nearby[0];
      this.updateReport(reportId, { 
        status: 'LINKED',
        linkedIncidentId: incident.id
      });
      
      // Update incident with citizen report evidence
      eventBus.emit(EVENTS.REPORT_LINKED, { reportId, incidentId: incident.id });
    }
  },

  // =========================================================================
  // PUBLIC API
  // =========================================================================

  getAll() {
    return store.get('citizenReports') || [];
  },

  getById(id) {
    return (store.get('citizenReports') || []).find(r => r.id === id);
  },

  getPending() {
    return this.getAll().filter(r => r.status === 'PENDING');
  },

  getVerified() {
    return this.getAll().filter(r => r.status === 'VERIFIED');
  },

  getByIncident(incidentId) {
    return this.getAll().filter(r => r.linkedIncidentId === incidentId);
  },

  getNearby(coords, radiusKm = 10) {
    return this.getAll()
      .map(r => ({ ...r, distance: calculateDistance(coords, r.gps) }))
      .filter(r => r.distance <= radiusKm)
      .sort((a, b) => a.distance - b.distance);
  },

  updateReport(id, updates) {
    const reports = store.get('citizenReports') || [];
    const index = reports.findIndex(r => r.id === id);
    if (index >= 0) {
      reports[index] = { ...reports[index], ...updates };
      store.set('citizenReports', [...reports]);
    }
  },

  updateVerification(id, verificationUpdates) {
    const reports = store.get('citizenReports') || [];
    const index = reports.findIndex(r => r.id === id);
    if (index >= 0) {
      reports[index] = {
        ...reports[index],
        verification: { ...reports[index].verification, ...verificationUpdates }
      };
      store.set('citizenReports', [...reports]);
    }
  },

  async createReport(data) {
    const report = this._enrichReport({
      ...data,
      id: generateId('CR'),
      timestamp: new Date().toISOString(),
      status: 'PENDING'
    });
    
    const reports = store.get('citizenReports') || [];
    store.set('citizenReports', [report, ...reports]);
    
    eventBus.emit(EVENTS.REPORT_CREATED, report);
    
    // Auto-start verification
    this._autoVerify(report.id);
    
    return report;
  },

  async _autoVerify(reportId) {
    // Run verification pipeline
    await this.validateLocation(reportId);
    await this.checkDuplicates(reportId);
    await this.crossCheck(reportId);
    await this.assessAIConfidence(reportId);
  },

  _reverseGeocode(coords) {
    // Simplified - in production use Nominatim or similar
    const [lat, lon] = coords;
    return `${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E`;
  },

  _pointInPolygon(point, polygon) {
    // Ray casting algorithm
    const [x, y] = point;
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [xi, yi] = polygon[i];
      const [xj, yj] = polygon[j];
      const intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  },

  // Statistics
  getStatistics() {
    const all = this.getAll();
    return {
      total: all.length,
      pending: all.filter(r => r.status === 'PENDING').length,
      verified: all.filter(r => r.status === 'VERIFIED').length,
      rejected: all.filter(r => r.status === 'REJECTED').length,
      duplicates: all.filter(r => r.status === 'DUPLICATE').length,
      linked: all.filter(r => r.status === 'LINKED').length,
      withMedia: all.filter(r => r.media?.length > 0).length,
      avgConfidence: all.reduce((sum, r) => sum + (r.verification?.aiConfidence || 0), 0) / (all.length || 1)
    };
  }
};

export default citizenService;
