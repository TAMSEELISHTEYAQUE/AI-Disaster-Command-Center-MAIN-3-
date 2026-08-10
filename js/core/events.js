/* ==========================================================================
   ADCC EVENTS — Centralized Event Bus for Cross-Module Communication
   ========================================================================== */

export class EventBus {
  constructor() {
    this._events = new Map();
    this._wildcardHandlers = new Set();
    this._history = [];
    this._maxHistory = 100;
    this._debug = false;
  }

  /**
   * Subscribe to an event
   * @param {string} event - Event name (supports 'namespace:*' wildcards)
   * @param {Function} handler - Callback function
   * @param {Object} context - Optional context for 'this' binding
   * @returns {Function} Unsubscribe function
   */
  on(event, handler, context = null) {
    if (typeof handler !== 'function') {
      throw new Error('Handler must be a function');
    }

    const wrappedHandler = context ? handler.bind(context) : handler;
    
    if (event.endsWith('*')) {
      this._wildcardHandlers.add({ pattern: event, handler: wrappedHandler, context });
      return () => this._wildcardHandlers.delete(
        this._findWildcard(event, wrappedHandler)
      );
    }

    if (!this._events.has(event)) {
      this._events.set(event, new Set());
    }
    
    this._events.get(event).add(wrappedHandler);
    
    return () => this.off(event, wrappedHandler);
  }

  /**
   * Subscribe once
   */
  once(event, handler, context = null) {
    const off = this.on(event, (...args) => {
      off();
      handler.apply(context, args);
    }, context);
    return off;
  }

  /**
   * Unsubscribe
   */
  off(event, handler) {
    if (event.endsWith('*')) {
      const entry = this._findWildcard(event, handler);
      if (entry) this._wildcardHandlers.delete(entry);
      return;
    }

    const handlers = this._events.get(event);
    if (handlers) {
      handlers.delete(handler);
      if (handlers.size === 0) {
        this._events.delete(event);
      }
    }
  }

  /**
   * Emit an event
   */
  emit(event, ...args) {
    const timestamp = Date.now();
    const eventData = { event, args, timestamp };

    // Record history
    this._history.push(eventData);
    if (this._history.length > this._maxHistory) {
      this._history.shift();
    }

    // Debug logging
    if (this._debug) {
      console.log(`[EventBus] ${event}`, ...args);
    }

    // Direct handlers
    const handlers = this._events.get(event);
    if (handlers) {
      handlers.forEach(handler => {
        try {
          handler(...args);
        } catch (error) {
          console.error(`[EventBus] Error in handler for "${event}":`, error);
        }
      });
    }

    // Wildcard handlers
    this._wildcardHandlers.forEach(({ pattern, handler }) => {
      const regex = new RegExp('^' + pattern.replace('*', '.*') + '$');
      if (regex.test(event)) {
        try {
          handler(event, ...args);
        } catch (error) {
          console.error(`[EventBus] Error in wildcard handler for "${pattern}":`, error);
        }
      }
    });
  }

  /**
   * Emit asynchronously (next tick)
   */
  emitAsync(event, ...args) {
    Promise.resolve().then(() => this.emit(event, ...args));
  }

  /**
   * Get event history
   */
  getHistory(event = null) {
    if (event) {
      return this._history.filter(e => e.event === event);
    }
    return [...this._history];
  }

  /**
   * Clear history
   */
  clearHistory() {
    this._history = [];
  }

  /**
   * Enable/disable debug mode
   */
  setDebug(enabled) {
    this._debug = enabled;
  }

  /**
   * Remove all listeners
   */
  clear() {
    this._events.clear();
    this._wildcardHandlers.clear();
  }

  _findWildcard(pattern, handler) {
    for (const entry of this._wildcardHandlers) {
      if (entry.pattern === pattern && entry.handler === handler) {
        return entry;
      }
    }
    return null;
  }
}

// Singleton instance
export const eventBus = new EventBus();

// Event Name Constants
export const EVENTS = {
  // System
  SYSTEM_READY: 'system:ready',
  SYSTEM_BOOT_COMPLETE: 'system:boot:complete',
  SYSTEM_STATUS_CHANGE: 'system:status:change',
  
  // Data
  DATA_LOADED: 'data:loaded',
  DATA_REFRESHED: 'data:refreshed',
  DATA_SOURCE_CHANGE: 'data:source:change',
  
  // Incidents
  INCIDENT_SELECTED: 'incident:selected',
  INCIDENT_DESELECTED: 'incident:deselected',
  INCIDENT_CREATED: 'incident:created',
  INCIDENT_UPDATED: 'incident:updated',
  INCIDENT_RESOLVED: 'incident:resolved',
  INCIDENT_FILTER_CHANGE: 'incident:filter:change',
  
  // Citizen Reports
  REPORT_CREATED: 'report:created',
  REPORT_VERIFIED: 'report:verified',
  REPORT_REJECTED: 'report:rejected',
  REPORT_LINKED: 'report:linked',
  
  // Map
  MAP_READY: 'map:ready',
  MAP_CLICK: 'map:click',
  MAP_FLY_START: 'map:fly:start',
  MAP_FLY_END: 'map:fly:end',
  MAP_LAYER_TOGGLE: 'map:layer:toggle',
  MARKER_CLICK: 'marker:click',
  
  // AI Intelligence
  AI_ASSESSMENT_START: 'ai:assessment:start',
  AI_ASSESSMENT_COMPLETE: 'ai:assessment:complete',
  AI_RISK_ESCALATION: 'ai:risk:escalation',
  
  // Resources
  RESOURCE_SELECTED: 'resource:selected',
  RESOURCE_DEPLOYED: 'resource:deployed',
  RESOURCE_RETURNED: 'resource:returned',
  RESOURCE_STATUS_CHANGE: 'resource:status:change',
  
  // Missions
  MISSION_CREATED: 'mission:created',
  MISSION_APPROVED: 'mission:approved',
  MISSION_DEPLOYED: 'mission:deployed',
  MISSION_UPDATED: 'mission:updated',
  MISSION_COMPLETED: 'mission:completed',
  MISSION_ABORTED: 'mission:aborted',
  
  // Routing
  ROUTE_CALCULATED: 'route:calculated',
  ROUTE_COMPARISON_READY: 'route:comparison:ready',
  ROUTE_APPROVED: 'route:approved',
  ROUTE_REJECTED: 'route:rejected',
  
  // Shelters & Hospitals
  FACILITY_SELECTED: 'facility:selected',
  FACILITY_ROUTE_REQUESTED: 'facility:route:requested',
  
  // Alerts
  ALERT_RECEIVED: 'alert:received',
  ALERT_DRAFTED: 'alert:drafted',
  ALERT_APPROVED: 'alert:approved',
  ALERT_ISSUED: 'alert:issued',
  
  // Timeline
  TIMELINE_EVENT_ADDED: 'timeline:event:added',
  OPERATOR_ACTION_LOGGED: 'operator:action:logged',
  
  // Reports
  REPORT_GENERATION_START: 'report:generation:start',
  REPORT_GENERATION_COMPLETE: 'report:generation:complete',
  REPORT_DOWNLOADED: 'report:downloaded',
  
  // Modules
  MODULE_CHANGE: 'module:change',
  MODULE_READY: 'module:ready',
  
  // Demo
  DEMO_START: 'demo:start',
  DEMO_STEP: 'demo:step',
  DEMO_COMPLETE: 'demo:complete',
  DEMO_STOP: 'demo:stop',
  
  // UI
  TOAST_SHOW: 'ui:toast:show',
  MODAL_OPEN: 'ui:modal:open',
  MODAL_CLOSE: 'ui:modal:close',
  PANEL_OPEN: 'ui:panel:open',
  PANEL_CLOSE: 'ui:panel:close',
  NOTIFICATION_ADD: 'ui:notification:add',
  
  // Errors
  ERROR: 'error',
  API_ERROR: 'api:error'
};

// Typed event emitters for common patterns
export function emitIncidentSelected(incident) {
  eventBus.emit(EVENTS.INCIDENT_SELECTED, incident);
}

export function emitResourceDeployed(resource, mission) {
  eventBus.emit(EVENTS.RESOURCE_DEPLOYED, { resource, mission });
}

export function emitMissionCreated(mission) {
  eventBus.emit(EVENTS.MISSION_CREATED, mission);
}

export function emitRouteCalculated(routes, incidentId) {
  eventBus.emit(EVENTS.ROUTE_CALCULATED, { routes, incidentId });
}

export function emitAlertIssued(alert) {
  eventBus.emit(EVENTS.ALERT_ISSUED, alert);
}

export function logOperatorAction(action, details, result) {
  eventBus.emit(EVENTS.OPERATOR_ACTION_LOGGED, { action, details, result, timestamp: new Date().toISOString() });
}

export function showToast(message, type = 'info', duration = 5000) {
  eventBus.emit(EVENTS.TOAST_SHOW, { message, type, duration });
}

export function openModal(content, options = {}) {
  eventBus.emit(EVENTS.MODAL_OPEN, { content, options });
}

export function openPanel(panelId, data = {}) {
  eventBus.emit(EVENTS.PANEL_OPEN, { panelId, data });
}
