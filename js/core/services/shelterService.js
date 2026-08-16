/* ==========================================================================
   SHELTER SERVICE — Emergency Shelter Intelligence & Capacity Management
   ========================================================================== */

import { store, system, loading } from '../core/store.js';
import { eventBus, EVENTS } from '../core/events.js';
import { CONFIG, generateId, calculateDistance } from '../core/config.js';

export const shelterService = {
  async initialize() {
    console.log('[ShelterService] Initializing...');
  },

  async loadShelters() {
    loading.setLoading('shelters', true);
    try {
      const response = await fetch('data/demo/shelters.json');
      if (!response.ok) throw new Error('Failed to load shelters');
      const data = await response.json();
      
      const enriched = data.map(s => this._enrichShelter(s));
      store.set('shelters', enriched);
      
      system.updateDataSource('SHELTER_REGISTRY', 'DEMO', new Date().toISOString());
      eventBus.emit(EVENTS.DATA_LOADED, { source: 'shelters', count: enriched.length });
      
      return enriched;
    } catch (error) {
      console.error('[ShelterService] Load failed:', error);
      system.updateDataSource('SHELTER_REGISTRY', 'UNAVAILABLE', new Date().toISOString());
      throw error;
    } finally {
      loading.setLoading('shelters', false);
    }
  },

  _enrichShelter(shelter) {
    const occupancyRate = shelter.capacity > 0 ? (shelter.currentOccupancy || 0) / shelter.capacity : 0;
    const availableCapacity = shelter.capacity - (shelter.currentOccupancy || 0);
    
    return {
      ...shelter,
      id: shelter.id || generateId('SHL'),
      name: shelter.name || 'Unnamed Shelter',
      location: shelter.location || { name: 'Unknown', coordinates: CONFIG.map.defaultCenter },
      coordinates: shelter.coordinates || shelter.location?.coordinates || CONFIG.map.defaultCenter,
      capacity: shelter.capacity || 0,
      currentOccupancy: shelter.currentOccupancy || 0,
      availableCapacity,
      occupancyRate: Math.round(occupancyRate * 100),
      status: shelter.status || 'OPERATIONAL', // OPERATIONAL, FULL, DAMAGED, CLOSED
      facilities: shelter.facilities || [], // WATER, FOOD, MEDICAL, POWER, COMMS, SANITATION
      contact: shelter.contact || {},
      manager: shelter.manager || {},
      lastUpdate: shelter.lastUpdate || new Date().toISOString(),
      // Computed
      isAccepting: shelter.status === 'OPERATIONAL' && availableCapacity > 0,
      occupancyLevel: this._getOccupancyLevel(occupancyRate),
      distance: null // Set when queried with coordinates
    };
  },

  _getOccupancyLevel(rate) {
    if (rate >= 0.95) return 'CRITICAL';
    if (rate >= 0.8) return 'HIGH';
    if (rate >= 0.5) return 'MODERATE';
    if (rate > 0) return 'LOW';
    return 'EMPTY';
  },

  // =========================================================================
  // PUBLIC API
  // =========================================================================

  getAll() {
    return store.get('shelters') || [];
  },

  getById(id) {
    return (store.get('shelters') || []).find(s => s.id === id);
  },

  getOperational() {
    return this.getAll().filter(s => s.status === 'OPERATIONAL');
  },

  getWithCapacity(minCapacity = 1) {
    return this.getAll().filter(s => s.availableCapacity >= minCapacity && s.isAccepting);
  },

  getNearby(coords, radiusKm = 50, options = {}) {
    const { minCapacity = 1, requireOperational = true, facilities = [] } = options;
    
    let shelters = this.getAll();
    
    if (requireOperational) {
      shelters = shelters.filter(s => s.status === 'OPERATIONAL');
    }
    if (minCapacity > 1) {
      shelters = shelters.filter(s => s.availableCapacity >= minCapacity);
    }
    if (facilities.length > 0) {
      shelters = shelters.filter(s => facilities.every(f => s.facilities.includes(f)));
    }
    
    return shelters
      .map(s => ({ ...s, distance: calculateDistance(coords, s.coordinates) }))
      .filter(s => s.distance <= radiusKm)
      .sort((a, b) => a.distance - b.distance);
  },

  async updateOccupancy(shelterId, newOccupancy) {
    const shelter = this.getById(shelterId);
    if (!shelter) throw new Error('Shelter not found');
    
    const occupancy = Math.max(0, Math.min(newOccupancy, shelter.capacity));
    const availableCapacity = shelter.capacity - occupancy;
    const occupancyRate = shelter.capacity > 0 ? occupancy / shelter.capacity : 0;
    
    const updates = {
      currentOccupancy: occupancy,
      availableCapacity,
      occupancyRate: Math.round(occupancyRate * 100),
      occupancyLevel: this._getOccupancyLevel(occupancyRate),
      lastUpdate: new Date().toISOString()
    };
    
    // Update status if full
    if (occupancy >= shelter.capacity) {
      updates.status = 'FULL';
    } else if (shelter.status === 'FULL' && occupancy < shelter.capacity * 0.9) {
      updates.status = 'OPERATIONAL';
    }
    
    const all = store.get('shelters') || [];
    const index = all.findIndex(s => s.id === shelterId);
    if (index >= 0) {
      all[index] = { ...all[index], ...updates };
      store.set('shelters', [...all]);
    }
    
    eventBus.emit('shelter:occupancy:updated', { shelterId, ...updates });
    return true;
  },

  async updateStatus(shelterId, status) {
    const validStatuses = ['OPERATIONAL', 'FULL', 'DAMAGED', 'CLOSED', 'EVACUATING'];
    if (!validStatuses.includes(status)) throw new Error('Invalid status');
    
    const all = store.get('shelters') || [];
    const index = all.findIndex(s => s.id === shelterId);
    if (index >= 0) {
      all[index] = { ...all[index], status, lastUpdate: new Date().toISOString() };
      store.set('shelters', [...all]);
    }
    
    eventBus.emit('shelter:status:updated', { shelterId, status });
  },

  // Statistics
  getStatistics() {
    const all = this.getAll();
    const operational = all.filter(s => s.status === 'OPERATIONAL');
    
    return {
      total: all.length,
      operational: operational.length,
      full: all.filter(s => s.status === 'FULL').length,
      damaged: all.filter(s => s.status === 'DAMAGED').length,
      closed: all.filter(s => s.status === 'CLOSED').length,
      totalCapacity: all.reduce((sum, s) => sum + s.capacity, 0),
      currentOccupancy: all.reduce((sum, s) => sum + s.currentOccupancy, 0),
      availableCapacity: all.reduce((sum, s) => sum + s.availableCapacity, 0),
      avgOccupancyRate: all.length > 0 
        ? Math.round(all.reduce((sum, s) => sum + s.occupancyRate, 0) / all.length)
        : 0,
      byFacility: this._countByFacility(all)
    };
  },

  _countByFacility(shelters) {
    const counts = {};
    for (const s of shelters) {
      for (const f of s.facilities || []) {
        counts[f] = (counts[f] || 0) + 1;
      }
    }
    return counts;
  }
};

export default shelterService;
