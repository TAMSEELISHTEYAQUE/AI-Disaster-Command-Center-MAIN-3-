/* ==========================================================================
   ADCC ROUTER — Hash-based Module Navigation
   ========================================================================== */

import { eventBus, EVENTS } from './events.js';
import { store } from './store.js';
import { ui } from './store.js';

export class Router {
  constructor() {
    this._routes = new Map();
    this._currentRoute = null;
    this._beforeHooks = [];
    this._afterHooks = [];
    this._listening = false;
  }

  /**
   * Register a route
   * @param {string} path - Route path (e.g., 'incidents', 'incidents/:id')
   * @param {Object} module - Module instance with show/hide methods
   */
  add(path, module) {
    const keys = [];
    const pattern = path.replace(/:([^/]+)/g, (_, key) => {
      keys.push(key);
      return '([^/]+)';
    });
    this._routes.set(path, { module, pattern: new RegExp(`^${pattern}$`), keys });
  }

  /**
   * Add navigation guard
   */
  beforeEach(hook) {
    this._beforeHooks.push(hook);
  }

  afterEach(hook) {
    this._afterHooks.push(hook);
  }

  /**
   * Start listening to hash changes
   */
  start() {
    if (this._listening) return;
    this._listening = true;
    window.addEventListener('hashchange', this._onHashChange.bind(this));
    // Handle initial load
    this._navigateTo(window.location.hash.slice(1) || 'overview');
  }

  /**
   * Navigate to a route
   */
  navigate(path) {
    window.location.hash = path;
  }

  _onHashChange() {
    const hash = window.location.hash.slice(1) || 'overview';
    this._navigateTo(hash);
  }

  async _navigateTo(hash) {
    const [path, ...queryParts] = hash.split('?');
    const query = queryParts.join('?');
    
    // Find matching route
    for (const [routePath, route] of this._routes) {
      const match = path.match(route.pattern);
      if (match) {
        const params = {};
        route.keys.forEach((key, i) => {
          params[key] = decodeURIComponent(match[i + 1]);
        });

        // Run before hooks
        for (const hook of this._beforeHooks) {
          const result = await hook({ path: routePath, params, query, current: this._currentRoute });
          if (result === false) return; // Navigation cancelled
        }

        // Hide current module
        if (this._currentRoute) {
          this._currentRoute.module.hide?.();
        }

        // Show new module
        const routeInfo = { path: routePath, params, query, module: route.module };
        this._currentRoute = routeInfo;
        
        await route.module.show(params, query);
        
        // Update UI state
        ui.setActiveModule(routePath.split('/')[0]);
        
        // Run after hooks
        for (const hook of this._afterHooks) {
          await hook(routeInfo);
        }

        eventBus.emit(EVENTS.MODULE_CHANGE, routeInfo);
        return;
      }
    }

    // No match - redirect to overview
    if (path !== 'overview') {
      this.navigate('overview');
    }
  }

  getCurrentRoute() {
    return this._currentRoute;
  }

  getCurrentModule() {
    return this._currentRoute?.module;
  }
}

// Singleton
export const router = new Router();

// Route definitions (modules register themselves)
export const ROUTES = {
  OVERVIEW: 'overview',
  INCIDENTS: 'incidents',
  INCIDENT_DETAIL: 'incidents/:id',
  MAP: 'map',
  AI_INTELLIGENCE: 'ai-intelligence',
  CITIZEN_REPORTS: 'citizen-reports',
  RESPONSE_OPS: 'response-ops',
  MISSION_CONTROL: 'mission-control',
  SHELTERS_HOSPITALS: 'shelters-hospitals',
  ALERTS: 'alerts',
  WEATHER: 'weather',
  EARTHQUAKES: 'earthquakes',
  SATELLITE: 'satellite',
  ANALYTICS: 'analytics',
  REPORTS: 'reports',
  TIMELINE: 'timeline',
  SETTINGS: 'settings',
  HELP: 'help'
};

// Navigation helpers
export function navigateTo(module, params = {}) {
  let path = module;
  if (params.id) {
    path = `${module}/${params.id}`;
    delete params.id;
  }
  const query = new URLSearchParams(params).toString();
  router.navigate(query ? `${path}?${query}` : path);
}

export function navigateToIncident(incidentId) {
  router.navigate(`incidents/${incidentId}`);
}

export function goBack() {
  window.history.back();
}
