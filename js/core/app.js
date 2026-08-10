/* ==========================================================================
   ADCC APP — Application Bootstrap & Initialization
   ========================================================================== */

import { store, system, loading, ui, demo } from './store.js';
import { eventBus, EVENTS } from './events.js';
import { router, navigateTo } from './router.js';
import { CONFIG, formatTimestamp } from '../config.js';
import { incidentService } from '../services/incidentService.js';
import { citizenService } from '../services/citizenService.js';
import { resourceService } from '../services/resourceService.js';
import { weatherService } from '../services/weatherService.js';
import { earthquakeService } from '../services/earthquakeService.js';
import { satelliteService } from '../services/satelliteService.js';
import { aiService } from '../services/aiService.js';
import { alertService } from '../services/alertService.js';

// Module imports (side-effect registration)
import '../modules/commandBar.js';
import '../modules/sidebar.js';
import '../modules/overview.js';
import '../modules/incidents.js';
import '../modules/incidentIntelligence.js';
import '../modules/disasterMap.js';
import '../modules/aiIntelligence.js';
import '../modules/citizenReports.js';
import '../modules/responseOps.js';
import '../modules/missionControl.js';
import '../modules/sheltersHospitals.js';
import '../modules/alerts.js';
import '../modules/weather.js';
import '../modules/earthquakes.js';
import '../modules/satellite.js';
import '../modules/analytics.js';
import '../modules/reports.js';
import '../modules/timeline.js';
import '../modules/settings.js';
import '../modules/help.js';

import { assamFloodDemo } from '../demo/assamFloodDemo.js';

class ADCCApplication {
  constructor() {
    this._initialized = false;
    this._bootProgress = 0;
    this._bootSteps = [
      { id: 'config', label: 'LOADING CONFIGURATION', weight: 5 },
      { id: 'store', label: 'INITIALIZING STATE STORE', weight: 5 },
      { id: 'services', label: 'REGISTERING SERVICES', weight: 10 },
      { id: 'modules', label: 'LOADING MODULES', weight: 20 },
      { id: 'map', label: 'INITIALIZING GIS ENGINE', weight: 15 },
      { id: 'data', label: 'LOADING OPERATIONAL DATA', weight: 25 },
      { id: 'ai', label: 'ACTIVATING AI INTELLIGENCE', weight: 10 },
      { id: 'ready', label: 'SYSTEMS NOMINAL', weight: 10 }
    ];
    this._currentStep = 0;
  }

  async initialize() {
    if (this._initialized) return;
    
    console.log('[ADCC] Starting boot sequence...');
    
    // Show boot screen
    this._showBootScreen();
    
    try {
      // Step 1: Configuration
      await this._runBootStep('config', () => this._initConfig());
      
      // Step 2: Store
      await this._runBootStep('store', () => this._initStore());
      
      // Step 3: Services
      await this._runBootStep('services', () => this._initServices());
      
      // Step 4: Modules
      await this._runBootStep('modules', () => this._initModules());
      
      // Step 5: Map
      await this._runBootStep('map', () => this._initMap());
      
      // Step 6: Data
      await this._runBootStep('data', () => this._loadOperationalData());
      
      // Step 7: AI
      await this._runBootStep('ai', () => this._initAI());
      
      // Step 8: Ready
      await this._runBootStep('ready', () => this._finalizeBoot());
      
      this._initialized = true;
      system.setStatus('OPERATIONAL');
      system.setAIStatus('ACTIVE');
      
      console.log('[ADCC] Boot complete. All systems operational.');
      
    } catch (error) {
      console.error('[ADCC] Boot failed:', error);
      system.setStatus('CRITICAL_ERROR');
      this._showBootError(error);
    }
  }

  _showBootScreen() {
    const bootScreen = document.getElementById('boot-screen');
    const app = document.getElementById('app');
    if (bootScreen) bootScreen.classList.remove('hidden');
    if (app) app.hidden = true;
  }

  async _runBootStep(stepId, task) {
    const step = this._bootSteps.find(s => s.id === stepId);
    if (!step) return;
    
    this._currentStep++;
    this._updateBootUI(step.label, this._calculateProgress());
    
    await task();
    
    this._updateBootUI(step.label, this._calculateProgress(), true);
    
    // Small delay for visual feedback
    await new Promise(r => setTimeout(r, 200));
  }

  _calculateProgress() {
    const completedWeight = this._bootSteps
      .slice(0, this._currentStep)
      .reduce((sum, s) => sum + s.weight, 0);
    const totalWeight = this._bootSteps.reduce((sum, s) => sum + s.weight, 0);
    return Math.round((completedWeight / totalWeight) * 100);
  }

  _updateBootUI(label, progress, complete = false) {
    const statusEl = document.getElementById('boot-status');
    const progressBar = document.getElementById('boot-progress-bar');
    
    if (statusEl) statusEl.textContent = label;
    if (progressBar) progressBar.style.width = `${progress}%`;
    
    if (complete && progress === 100) {
      // Final transition
      setTimeout(() => this._hideBootScreen(), 500);
    }
  }

  _hideBootScreen() {
    const bootScreen = document.getElementById('boot-screen');
    const app = document.getElementById('app');
    
    if (bootScreen) bootScreen.classList.add('hidden');
    if (app) app.hidden = false;
    
    // Trigger entrance animations
    document.body.classList.add('adcc-ready');
  }

  _showBootError(error) {
    const statusEl = document.getElementById('boot-status');
    const progressBar = document.getElementById('boot-progress-bar');
    
    if (statusEl) {
      statusEl.textContent = `BOOT FAILED: ${error.message}`;
      statusEl.style.color = 'var(--color-critical)';
    }
    if (progressBar) {
      progressBar.style.background = 'var(--color-critical)';
    }
  }

  // =========================================================================
  // INITIALIZATION STEPS
  // =========================================================================

  async _initConfig() {
    // Configuration already loaded via ES module
    // Validate critical config
    if (!CONFIG.map.defaultCenter || !CONFIG.map.tileLayers) {
      throw new Error('Invalid map configuration');
    }
  }

  async _initStore() {
    // Store is already initialized via module import
    // Verify reactivity
    store.set('test', 'value');
    if (store.get('test') !== 'value') {
      throw new Error('Store reactivity failed');
    }
    store.set('test', undefined);
  }

  async _initServices() {
    // Services are initialized via their module imports
    // Verify critical services exist
    const requiredServices = [
      incidentService,
      citizenService,
      resourceService,
      weatherService,
      earthquakeService,
      satelliteService,
      aiService,
      alertService
    ];
    
    for (const service of requiredServices) {
      if (!service || typeof service.initialize !== 'function') {
        throw new Error(`Service missing initialize(): ${service?.constructor?.name || 'unknown'}`);
      }
      await service.initialize();
    }
  }

  async _initModules() {
    // Modules register routes on import
    // Verify router has routes
    if (router._routes.size === 0) {
      throw new Error('No modules registered routes');
    }
    
    // Start router
    router.start();
  }

  async _initMap() {
    // Map module initializes Leaflet
    const mapModule = router._routes.get('map')?.module;
    if (mapModule && typeof mapModule.initializeMap === 'function') {
      await mapModule.initializeMap();
    }
  }

  async _loadOperationalData() {
    loading.setMultiple({
      incidents: true,
      resources: true,
      shelters: true,
      hospitals: true,
      weather: true
    });

    try {
      // Load all data in parallel
      await Promise.all([
        incidentService.loadIncidents(),
        resourceService.loadResources(),
        citizenService.loadReports(),
        weatherService.loadWeather(),
        earthquakeService.loadEarthquakes(),
        satelliteService.loadSatelliteData()
      ]);
    } finally {
      loading.setMultiple({
        incidents: false,
        resources: false,
        shelters: false,
        hospitals: false,
        weather: false
      });
    }
  }

  async _initAI() {
    await aiService.initialize();
    system.setAIStatus('ACTIVE');
  }

  async _finalizeBoot() {
    // Start clock
    this._startClock();
    
    // Start data freshness updates
    this._startDataFreshnessMonitor();
    
    // Start periodic AI assessments
    this._startAIAssessmentLoop();
    
    // Load demo data if in demo mode
    if (CONFIG.demoMode !== false) {
      await this._loadDemoData();
    }
    
    // Emit ready event
    eventBus.emit(EVENTS.SYSTEM_READY);
    eventBus.emit(EVENTS.SYSTEM_BOOT_COMPLETE);
  }

  // =========================================================================
  // BACKGROUND TASKS
  // =========================================================================

  _startClock() {
    const updateClock = () => {
      const now = new Date();
      const timeEl = document.getElementById('clock-time');
      const dateEl = document.getElementById('clock-date');
      
      if (timeEl) {
        timeEl.textContent = now.toISOString().substr(11, 8); // HH:MM:SS
      }
      if (dateEl) {
        dateEl.textContent = now.toISOString().substr(0, 10).replace(/-/g, ' '); // YYYY MM DD
      }
    };
    
    updateClock();
    setInterval(updateClock, CONFIG.ui.refreshIntervals.clock);
  }

  _startDataFreshnessMonitor() {
    const updateFreshness = () => {
      const sources = system.getDataSources();
      const statuses = Object.values(sources).map(s => s.status);
      
      let overallStatus = 'LIVE';
      if (statuses.some(s => s === 'UNAVAILABLE')) overallStatus = 'DEGRADED';
      if (statuses.every(s => s === 'DEMO' || s === 'SIMULATED')) overallStatus = 'DEMO';
      if (statuses.every(s => s === 'UNAVAILABLE')) overallStatus = 'OFFLINE';
      
      const dot = document.getElementById('freshness-dot');
      const text = document.getElementById('freshness-text');
      const updated = document.getElementById('freshness-updated');
      
      if (dot) {
        dot.className = 'freshness-indicator';
        if (overallStatus === 'LIVE') dot.classList.add('live');
        else if (overallStatus === 'DEMO') dot.classList.add('demo');
      }
      if (text) text.textContent = overallStatus;
      if (updated) {
        const latest = Object.values(sources)
          .filter(s => s.lastUpdated)
          .sort((a, b) => new Date(b.lastUpdated) - new Date(a.lastUpdated))[0];
        if (latest) {
          const diff = Date.now() - new Date(latest.lastUpdated).getTime();
          if (diff < 60000) updated.textContent = 'Just now';
          else if (diff < 3600000) updated.textContent = `${Math.round(diff / 60000)}m ago`;
          else updated.textContent = `${Math.round(diff / 3600000)}h ago`;
        }
      }
    };
    
    updateFreshness();
    setInterval(updateFreshness, CONFIG.ui.refreshIntervals.dataFreshness);
  }

  _startAIAssessmentLoop() {
    const runAssessment = async () => {
      const incidents = store.get('incidents') || [];
      const activeIncidents = incidents.filter(i => i.status === 'ACTIVE');
      
      for (const incident of activeIncidents) {
        try {
          await aiService.assessIncident(incident.id);
        } catch (error) {
          console.warn(`[AI] Assessment failed for ${incident.id}:`, error);
        }
      }
    };
    
    // Initial run
    setTimeout(runAssessment, 5000);
    
    // Periodic
    setInterval(runAssessment, CONFIG.ai.updateInterval);
  }

  async _loadDemoData() {
    try {
      // Load shelter/hospital data
      const [shelters, hospitals] = await Promise.all([
        fetch('data/demo/shelters.json').then(r => r.json()),
        fetch('data/demo/hospitals.json').then(r => r.json())
      ]);
      
      store.set('shelters', shelters);
      store.set('hospitals', hospitals);
      
      // Update data source statuses
      system.updateDataSource('SATELLITE_S1', 'DEMO', new Date().toISOString());
      system.updateDataSource('CWC_RIVER_GAUGE', 'SIMULATED', new Date().toISOString());
      system.updateDataSource('IMD_RAINFALL', 'DEMO', new Date().toISOString());
      system.updateDataSource('CITIZEN_REPORTS', 'DEMO', new Date().toISOString());
      
    } catch (error) {
      console.warn('[ADCC] Demo data load failed:', error);
    }
  }

  // =========================================================================
  // PUBLIC API
  // =========================================================================

  startDemo() {
    if (demo.isRunning()) return;
    assamFloodDemo.start();
  }

  stopDemo() {
    assamFloodDemo.stop();
  }

  getModule(modulePath) {
    return router._routes.get(modulePath)?.module;
  }
}

// Initialize on DOM ready
document.addEventListener('DOMContentLoaded', () => {
  window.adcc = new ADCCApplication();
  window.adcc.initialize();
});

// Global error handler
window.addEventListener('error', (event) => {
  console.error('[ADCC] Uncaught error:', event.error);
  eventBus.emit(EVENTS.ERROR, event.error);
});

window.addEventListener('unhandledrejection', (event) => {
  console.error('[ADCC] Unhandled rejection:', event.reason);
  eventBus.emit(EVENTS.ERROR, event.reason);
});

export { ADCCApplication };
