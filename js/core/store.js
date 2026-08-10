/* ==========================================================================
   ADCC STORE — Centralized Reactive State Management
   ========================================================================== */

import { eventBus, EVENTS } from './events.js';
import { CONFIG, generateId } from '../config.js';

/**
 * Deep clone with Date preservation
 */
function deepClone(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (obj instanceof Date) return new Date(obj);
  if (Array.isArray(obj)) return obj.map(deepClone);
  const cloned = {};
  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      cloned[key] = deepClone(obj[key]);
    }
  }
  return cloned;
}

/**
 * Reactive Proxy Store
 */
class Store {
  constructor(initialState = {}) {
    this._state = this._createReactiveState(initialState);
    this._subscribers = new Map(); // key -> Set of callbacks
    this._batchQueue = [];
    this._batching = false;
  }

  _createReactiveState(initialState) {
    const handler = {
      set: (target, prop, value) => {
        const oldValue = target[prop];
        if (oldValue === value) return true;
        
        target[prop] = value;
        
        if (!this._batching) {
          this._notify(prop, value, oldValue);
        } else {
          this._batchQueue.push({ key: prop, value, oldValue });
        }
        
        return true;
      },
      
      deleteProperty: (target, prop) => {
        const oldValue = target[prop];
        delete target[prop];
        if (!this._batching) {
          this._notify(prop, undefined, oldValue);
        }
        return true;
      }
    };
    
    return new Proxy(initialState, handler);
  }

  _notify(key, value, oldValue) {
    const subscribers = this._subscribers.get(key);
    if (subscribers) {
      subscribers.forEach(callback => {
        try {
          callback(value, oldValue, key);
        } catch (error) {
          console.error(`[Store] Subscriber error for "${key}":`, error);
        }
      });
    }
    
    // Also notify wildcard subscribers
    const wildcardSubs = this._subscribers.get('*');
    if (wildcardSubs) {
      wildcardSubs.forEach(callback => {
        try {
          callback(key, value, oldValue);
        } catch (error) {
          console.error('[Store] Wildcard subscriber error:', error);
        }
      });
    }
  }

  /**
   * Get value (reactive read)
   */
  get(key) {
    const keys = key.split('.');
    let value = this._state;
    for (const k of keys) {
      if (value === null || value === undefined) return undefined;
      value = value[k];
    }
    return value;
  }

  /**
   * Set value (reactive write)
   */
  set(key, value) {
    const keys = key.split('.');
    if (keys.length === 1) {
      this._state[key] = value;
      return;
    }
    
    let obj = this._state;
    for (let i = 0; i < keys.length - 1; i++) {
      const k = keys[i];
      if (!(k in obj) || obj[k] === null || typeof obj[k] !== 'object') {
        obj[k] = {};
      }
      obj = obj[k];
    }
    obj[keys[keys.length - 1]] = value;
  }

  /**
   * Update with function (immutable pattern)
   */
  update(key, updater) {
    const current = this.get(key);
    const next = updater(deepClone(current));
    this.set(key, next);
  }

  /**
   * Subscribe to changes
   * @param {string|string[]} key - Single key or array of keys, or '*' for all
   * @param {Function} callback - (newValue, oldValue, key) => void
   * @returns {Function} Unsubscribe function
   */
  subscribe(key, callback) {
    const keys = Array.isArray(key) ? key : [key];
    
    const unsubscribers = keys.map(k => {
      if (!this._subscribers.has(k)) {
        this._subscribers.set(k, new Set());
      }
      this._subscribers.get(k).add(callback);
      
      return () => {
        const subs = this._subscribers.get(k);
        if (subs) {
          subs.delete(callback);
          if (subs.size === 0) this._subscribers.delete(k);
        }
      };
    });
    
    // Return combined unsubscribe
    return () => unsubscribers.forEach(unsub => unsub());
  }

  /**
   * Subscribe to multiple keys with single callback
   */
  subscribeMap(keyMap) {
    const unsubscribers = [];
    for (const [key, callback] of Object.entries(keyMap)) {
      unsubscribers.push(this.subscribe(key, callback));
    }
    return () => unsubscribers.forEach(unsub => unsub());
  }

  /**
   * Batch multiple updates
   */
  batch(updates) {
    this._batching = true;
    try {
      updates();
    } finally {
      this._batching = false;
      this._batchQueue.forEach(({ key, value, oldValue }) => {
        this._notify(key, value, oldValue);
      });
      this._batchQueue = [];
    }
  }

  /**
   * Get entire state snapshot (non-reactive)
   */
  snapshot() {
    return deepClone(this._state);
  }

  /**
   * Reset to initial state
   */
  reset(initialState = {}) {
    this._state = this._createReactiveState(initialState);
    this._subscribers.clear();
    this._batchQueue = [];
  }

  /**
   * Select multiple keys as object
   */
  select(keys) {
    const result = {};
    for (const key of keys) {
      result[key] = this.get(key);
    }
    return result;
  }
}

// ============================================================================
// INITIAL STATE DEFINITION
// ============================================================================

const initialState = {
  // Core Operational Data
  incidents: [],
  selectedIncidentId: null,
  
  // Intelligence Layers
  citizenReports: [],
  weatherData: {},
  earthquakeData: [],
  satelliteData: [],
  
  // Response Operations
  resources: [],
  missions: [],
  routes: [],
  shelters: [],
  hospitals: [],
  
  // Alerting
  alerts: { incoming: [], outgoing: [] },
  
  // Temporal Tracking
  timelineEvents: [],
  operatorActions: [],
  
  // System Status
  systemStatus: 'INITIALIZING',
  aiStatus: 'STANDBY',
  dataSources: {},
  currentOperator: {
    id: 'OP-001',
    name: 'OPERATOR ALPHA',
    role: 'DISASTER OPERATIONS COMMANDER',
    station: 'ADCC PRIMARY'
  },
  
  // UI State
  activeModule: 'overview',
  sidebarCollapsed: false,
  intelligencePanelOpen: false,
  mapView: { 
    center: CONFIG.map.defaultCenter, 
    zoom: CONFIG.map.defaultZoom 
  },
  filters: {
    type: [],
    severity: [],
    region: [],
    status: [],
    timeRange: '24h'
  },
  
  // Notifications
  notifications: [],
  unreadNotifications: 0,
  
  // Demo
  demoRunning: false,
  demoStep: 0,
  
  // Loading States
  loading: {
    incidents: false,
    resources: false,
    routes: false,
    report: false
  }
};

// Create singleton store
export const store = new Store(initialState);

// ============================================================================
// CONVENIENCE SELECTORS & ACTIONS
// ============================================================================

// Selected Incident
export const selectedIncident = {
  get: () => {
    const id = store.get('selectedIncidentId');
    if (!id) return null;
    return store.get('incidents').find(i => i.id === id) || null;
  },
  set: (incident) => {
    store.set('selectedIncidentId', incident?.id || null);
    if (incident) {
      eventBus.emit(EVENTS.INCIDENT_SELECTED, incident);
    } else {
      eventBus.emit(EVENTS.INCIDENT_DESELECTED);
    }
  }
};

// Incidents
export const incidents = {
  getAll: () => store.get('incidents') || [],
  getCritical: () => (store.get('incidents') || []).filter(i => i.severity === 'CRITICAL'),
  getActive: () => (store.get('incidents') || []).filter(i => i.status === 'ACTIVE'),
  getById: (id) => (store.get('incidents') || []).find(i => i.id === id),
  add: (incident) => {
    const current = store.get('incidents') || [];
    store.set('incidents', [incident, ...current]);
  },
  update: (id, updates) => {
    store.update('incidents', arr => arr.map(i => i.id === id ? { ...i, ...updates, updatedAt: new Date().toISOString() } : i));
  },
  remove: (id) => {
    store.update('incidents', arr => arr.filter(i => i.id !== id));
  }
};

// Resources
export const resources = {
  getAll: () => store.get('resources') || [],
  getById: (id) => (store.get('resources') || []).find(r => r.id === id),
  getAvailable: () => (store.get('resources') || []).filter(r => r.status === 'AVAILABLE'),
  getByType: (type) => (store.get('resources') || []).filter(r => r.type === type),
  getByIncident: (incidentId) => (store.get('resources') || []).filter(r => r.currentMission?.incidentId === incidentId),
  updateStatus: (id, status, missionId = null) => {
    store.update('resources', arr => arr.map(r => {
      if (r.id !== id) return r;
      const updated = { ...r, status, updatedAt: new Date().toISOString() };
      if (missionId) updated.currentMission = { ...r.currentMission, missionId };
      else if (status === 'AVAILABLE') updated.currentMission = null;
      return updated;
    }));
  },
  assign: (resourceId, missionId) => {
    resources.updateStatus(resourceId, 'DEPLOYED', missionId);
  }
};

// Missions
export const missions = {
  getAll: () => store.get('missions') || [],
  getById: (id) => (store.get('missions') || []).find(m => m.id === id),
  getByIncident: (incidentId) => (store.get('missions') || []).filter(m => m.incidentId === incidentId),
  getActive: () => (store.get('missions') || []).filter(m => 
    ['APPROVED', 'DEPLOYING', 'EN_ROUTE', 'ON_SCENE', 'OPERATIONS'].includes(m.status)
  ),
  add: (mission) => {
    const current = store.get('missions') || [];
    store.set('missions', [...current, mission]);
  },
  update: (id, updates) => {
    store.update('missions', arr => arr.map(m => m.id === id ? { ...m, ...updates, updatedAt: new Date().toISOString() } : m));
  },
  updateStatus: (id, status) => {
    missions.update(id, { status });
    if (status === 'DEPLOYING' || status === 'EN_ROUTE') {
      const mission = missions.getById(id);
      if (mission?.resourceId) {
        resources.updateStatus(mission.resourceId, status === 'DEPLOYING' ? 'DEPLOYED' : 'EN_ROUTE', id);
      }
    }
  }
};

// Routes
export const routes = {
  getAll: () => store.get('routes') || [],
  getByMission: (missionId) => (store.get('routes') || []).filter(r => r.missionId === missionId),
  add: (route) => {
    const current = store.get('routes') || [];
    store.set('routes', [...current, route]);
  },
  clear: () => store.set('routes', [])
};

// Shelters & Hospitals
export const facilities = {
  getShelters: () => store.get('shelters') || [],
  getHospitals: () => store.get('hospitals') || [],
  getNearby: (coords, radiusKm = 50, type = 'all') => {
    const shelters = store.get('shelters') || [];
    const hospitals = store.get('hospitals') || [];
    const all = [...shelters.map(s => ({ ...s, facilityType: 'shelter' })), 
                 ...hospitals.map(h => ({ ...h, facilityType: 'hospital' }))];
    
    return all
      .map(f => ({ ...f, distance: CONFIG.calculateDistance(coords, f.coordinates) }))
      .filter(f => f.distance <= radiusKm)
      .sort((a, b) => a.distance - b.distance);
  }
};

// Timeline
export const timeline = {
  getForIncident: (incidentId) => (store.get('timelineEvents') || []).filter(e => e.incidentId === incidentId),
  add: (event) => {
    const current = store.get('timelineEvents') || [];
    store.set('timelineEvents', [...current, { ...event, id: generateId('TL'), timestamp: new Date().toISOString() }]);
    eventBus.emit(EVENTS.TIMELINE_EVENT_ADDED, event);
  }
};

// Operator Actions (Audit Log)
export const operatorLog = {
  getAll: () => store.get('operatorActions') || [],
  add: (action) => {
    const current = store.get('operatorActions') || [];
    store.set('operatorActions', [...current, { ...action, id: generateId('OP'), timestamp: new Date().toISOString() }]);
    eventBus.emit(EVENTS.OPERATOR_ACTION_LOGGED, action);
  }
};

// Notifications
export const notifications = {
  getAll: () => store.get('notifications') || [],
  getUnread: () => store.get('unreadNotifications') || 0,
  add: (notification) => {
    store.update('notifications', arr => [notification, ...arr].slice(0, 100));
    store.set('unreadNotifications', (store.get('unreadNotifications') || 0) + 1);
    eventBus.emit(EVENTS.NOTIFICATION_ADD, notification);
  },
  markRead: (id) => {
    store.update('notifications', arr => arr.map(n => n.id === id ? { ...n, read: true } : n));
    store.set('unreadNotifications', Math.max(0, (store.get('unreadNotifications') || 1) - 1));
  },
  markAllRead: () => {
    store.update('notifications', arr => arr.map(n => ({ ...n, read: true })));
    store.set('unreadNotifications', 0);
  }
};

// UI State
export const ui = {
  getActiveModule: () => store.get('activeModule'),
  setActiveModule: (module) => store.set('activeModule', module),
  toggleSidebar: () => store.set('sidebarCollapsed', !store.get('sidebarCollapsed')),
  setSidebarCollapsed: (collapsed) => store.set('sidebarCollapsed', collapsed),
  openIntelligencePanel: () => store.set('intelligencePanelOpen', true),
  closeIntelligencePanel: () => store.set('intelligencePanelOpen', false),
  setMapView: (view) => store.set('mapView', view),
  getFilters: () => store.get('filters'),
  setFilters: (filters) => store.set('filters', { ...store.get('filters'), ...filters }),
  clearFilters: () => store.set('filters', initialState.filters)
};

// System Status
export const system = {
  getStatus: () => store.get('systemStatus'),
  setStatus: (status) => {
    store.set('systemStatus', status);
    eventBus.emit(EVENTS.SYSTEM_STATUS_CHANGE, status);
  },
  getAIStatus: () => store.get('aiStatus'),
  setAIStatus: (status) => store.set('aiStatus', status),
  getDataSources: () => store.get('dataSources'),
  updateDataSource: (sourceId, status, lastUpdated = new Date().toISOString()) => {
    store.update('dataSources', sources => ({
      ...sources,
      [sourceId]: { ...sources[sourceId], status, lastUpdated }
    }));
  }
};

// Loading States
export const loading = {
  isLoading: (key) => store.get(`loading.${key}`) || false,
  setLoading: (key, value) => store.set(`loading.${key}`, value),
  setMultiple: (loadings) => {
    store.batch(() => {
      Object.entries(loadings).forEach(([key, value]) => {
        store.set(`loading.${key}`, value);
      });
    });
  }
};

// Demo State
export const demo = {
  isRunning: () => store.get('demoRunning'),
  getStep: () => store.get('demoStep'),
  start: () => {
    store.set('demoRunning', true);
    store.set('demoStep', 0);
    eventBus.emit(EVENTS.DEMO_START);
  },
  nextStep: () => {
    const step = store.get('demoStep') + 1;
    store.set('demoStep', step);
    eventBus.emit(EVENTS.DEMO_STEP, step);
  },
  complete: () => {
    store.set('demoRunning', false);
    eventBus.emit(EVENTS.DEMO_COMPLETE);
  },
  stop: () => {
    store.set('demoRunning', false);
    store.set('demoStep', 0);
    eventBus.emit(EVENTS.DEMO_STOP);
  }
};

// Initialize data sources from config
Object.entries(CONFIG.dataSources).forEach(([id, config]) => {
  store.set(`dataSources.${id}`, {
    ...config,
    id,
    status: 'UNAVAILABLE',
    lastUpdated: null
  });
});

export default store;
