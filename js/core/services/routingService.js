/* ==========================================================================
   ROUTING SERVICE — OSRM Integration with Hazard-Aware Route Calculation
   ========================================================================== */

import { store, routes, system, loading } from '../core/store.js';
import { eventBus, EVENTS } from '../core/events.js';
import { CONFIG, generateId, calculateDistance } from '../core/config.js';

export const routingService = {
  _cache: new Map(),
  _hazardZones: [],

  async initialize() {
    console.log('[RoutingService] Initializing...');
    // Load hazard zones from incidents
    this._updateHazardZones();
    
    // Listen for incident updates
    eventBus.on('incident:updated', () => this._updateHazardZones());
    eventBus.on('incident:created', () => this._updateHazardZones());
  },

  _updateHazardZones() {
    const incidents = store.get('incidents') || [];
    this._hazardZones = incidents
      .filter(i => i.status === 'ACTIVE' && i.location?.coordinates)
      .map(i => ({
        id: i.id,
        coordinates: i.location.coordinates,
        radius: Math.max(5000, (i.affectedPopulation || 1000) * 5), // Dynamic radius
       severity: i.severity,
        type: i.type
      }));
  },

  // =========================================================================
  // ROUTE CALCULATION
  // =========================================================================

  async calculateRoute(origin, destination, options = {}) {
    const {
      profile = 'driving',
      alternatives = true,
      steps = true,
      annotations = true,
      geometry = 'geojson',
      hazardAware = true,
      missionId = null
    } = options;

    const cacheKey = `${origin.join(',')}-${destination.join(',')}-${profile}`;
    if (this._cache.has(cacheKey)) {
      return this._cache.get(cacheKey);
    }

    loading.setLoading('routes', true);

    try {
      let routes;
      
      if (CONFIG.routing.demoMode) {
        routes = await this._calculateDemoRoute(origin, destination, options);
      } else {
        routes = await this._calculateOSRMRoute(origin, destination, options);
      }

      // Apply hazard analysis if enabled
      if (hazardAware && routes.length > 0) {
        routes = this._analyzeHazards(routes);
      }

      // Sort by risk (lower risk first) then by duration
      routes.sort((a, b) => {
        const riskOrder = { 'LOWER': 0, 'MODERATE': 1, 'HIGHER': 2 };
        const aRisk = riskOrder[a.riskLevel] || 1;
        const bRisk = riskOrder[b.riskLevel] || 1;
        if (aRisk !== bRisk) return aRisk - bRisk;
        return (a.duration || 0) - (b.duration || 0);
      });

      // Enrich with metadata
      const enriched = routes.map((route, index) => this._enrichRoute(route, {
        origin,
        destination,
        missionId,
        isPrimary: index === 0,
        calculatedAt: new Date().toISOString()
      }));

      // Cache
      this._cache.set(cacheKey, enriched);

      eventBus.emit(EVENTS.ROUTE_CALCULATED, { routes: enriched, origin, destination });
      
      return enriched;
    } catch (error) {
      console.error('[RoutingService] Calculation failed:', error);
      throw error;
    } finally {
      loading.setLoading('routes', false);
    }
  },

  async _calculateOSRMRoute(origin, destination, options) {
    const { profile = 'driving', alternatives = true, steps = true, geometry = 'geojson' } = options;
    const coords = `${origin[1]},${origin[0]};${destination[1]},${destination[0]}`;
    const url = `${CONFIG.routing.osrm.baseUrl}/route/v1/${profile}/${coords}?alternatives=${alternatives}&steps=${steps}&annotations=${annotations}&geometries=${geometry}&overview=full`;
    
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), CONFIG.routing.timeout);
    
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`OSRM error: ${response.status}`);
      const data = await response.json();
      
      if (data.code !== 'Ok' || !data.routes?.length) {
        throw new Error('No route found');
      }
      
      return data.routes.map(route => ({
        geometry: route.geometry,
        distance: route.distance, // meters
        duration: route.duration, // seconds
        legs: route.legs || [],
        weight: route.weight
      }));
    } finally {
      clearTimeout(timeout);
    }
  },

  async _calculateDemoRoute(origin, destination, options) {
    // Generate realistic demo routes with variations
    const baseDistance = calculateDistance(origin, destination) * 1000; // meters
    const baseDuration = baseDistance / 13.89; // ~50 km/h average
    
    const routes = [];
    const alternativeCount = options.alternatives ? CONFIG.routing.alternativesCount : 1;
    
    for (let i = 0; i < alternativeCount; i++) {
      const variation = 1 + (i * 0.15) + (Math.random() * 0.1);
      const distance = baseDistance * variation;
      const duration = baseDuration * variation;
      
      // Generate curved path
      const geometry = this._generateDemoGeometry(origin, destination, i);
      
      routes.push({
        geometry,
        distance: Math.round(distance),
        duration: Math.round(duration),
        legs: [{
          distance: Math.round(distance),
          duration: Math.round(duration),
          steps: this._generateDemoSteps(origin, destination, distance)
        }],
        weight: distance * 1.2
      });
    }
    
    return routes;
  },

  _generateDemoGeometry(origin, destination, variantIndex) {
    // Create a curved linestring with some variation
    const [lat1, lon1] = origin;
    const [lat2, lon2] = destination;
    const points = [];
    const segments = 20;
    
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      // Base interpolation
      let lat = lat1 + (lat2 - lat1) * t;
      let lon = lon1 + (lon2 - lon1) * t;
      
      // Add curve variation
      const curve = Math.sin(t * Math.PI) * 0.05 * (variantIndex + 1) * (Math.random() > 0.5 ? 1 : -1);
      lat += curve;
      lon += curve * 0.5;
      
      points.push([lon, lat]); // GeoJSON is [lon, lat]
    }
    
    return {
      type: 'LineString',
      coordinates: points
    };
  },

  _generateDemoSteps(origin, destination, distance) {
    const steps = [];
    const numSteps = Math.max(3, Math.floor(distance / 5000));
    const segmentDist = distance / numSteps;
    
    for (let i = 0; i < numSteps; i++) {
      steps.push({
        distance: Math.round(segmentDist),
        duration: Math.round(segmentDist / 13.89),
        maneuver: {
          type: i === 0 ? 'depart' : i === numSteps - 1 ? 'arrive' : ['turn', 'continue', 'roundabout'][Math.floor(Math.random() * 3)],
          modifier: ['left', 'right', 'straight', 'slight-left', 'slight-right'][Math.floor(Math.random() * 5)],
          instruction: this._generateInstruction(i, numSteps)
        },
        name: `Road ${String.fromCharCode(65 + (i % 26))}`
      });
    }
    
    return steps;
  },

  _generateInstruction(stepIndex, totalSteps) {
    if (stepIndex === 0) return 'Head toward destination';
    if (stepIndex === totalSteps - 1) return 'Arrive at destination';
    const actions = ['Continue on', 'Turn left onto', 'Turn right onto', 'Merge onto', 'Take the ramp to'];
    return `${actions[Math.floor(Math.random() * actions.length)]} Road ${String.fromCharCode(65 + Math.floor(Math.random() * 26))}`;
  },

  // =========================================================================
  // HAZARD ANALYSIS
  // =========================================================================

  _analyzeHazards(routes) {
    return routes.map(route => {
      let hazardScore = 0;
      const hazards = [];
      
      // Check each hazard zone
      for (const zone of this._hazardZones) {
        const intersection = this._checkRouteHazardIntersection(route.geometry, zone);
        if (intersection.intersects) {
          hazardScore += intersection.severityWeight;
          hazards.push({
            zoneId: zone.id,
            type: zone.type,
            severity: zone.severity,
            intersectionLength: intersection.length,
            distanceFromStart: intersection.distanceFromStart
          });
        }
      }
      
      // Determine risk level
      let riskLevel = 'LOWER';
      if (hazardScore > 0.7) riskLevel = 'HIGHER';
      else if (hazardScore > 0.3) riskLevel = 'MODERATE';
      
      return {
        ...route,
        hazardScore: Math.round(hazardScore * 100) / 100,
        riskLevel,
        hazards,
        hazardSummary: this._generateHazardSummary(hazards)
      };
    });
  },

  _checkRouteHazardIntersection(routeGeometry, hazardZone) {
    if (!routeGeometry?.coordinates || routeGeometry.coordinates.length < 2) {
      return { intersects: false };
    }
    
    const coords = routeGeometry.coordinates;
    let totalIntersectionLength = 0;
    let firstIntersectionIndex = -1;
    
    for (let i = 0; i < coords.length - 1; i++) {
      const [lon1, lat1] = coords[i];
      const [lon2, lat2] = coords[i + 1];
      const [hzLat, hzLon] = hazardZone.coordinates;
      const radiusDeg = hazardZone.radius / 111000; // Approximate degrees
      
      // Check if segment intersects circle
      const intersects = this._lineCircleIntersection(
        [lon1, lat1], [lon2, lat2],
        [hzLon, hzLat], radiusDeg
      );
      
      if (intersects) {
        if (firstIntersectionIndex === -1) firstIntersectionIndex = i;
        totalIntersectionLength += this._segmentLength([lon1, lat1], [lon2, lat2]);
      }
    }
    
    if (firstIntersectionIndex === -1) {
      return { intersects: false };
    }
    
    const routeLength = this._calculateRouteLength(routeGeometry);
    const distanceFromStart = this._calculateDistanceAlongRoute(routeGeometry, firstIntersectionIndex);
    const severityWeight = this._getSeverityWeight(hazardZone.severity);
    
    return {
      intersects: true,
      length: totalIntersectionLength,
      distanceFromStart,
      severityWeight: severityWeight * Math.min(1, totalIntersectionLength / (routeLength * 0.5))
    };
  },

  _lineCircleIntersection(p1, p2, center, radius) {
    const [x1, y1] = p1;
    const [x2, y2] = p2;
    const [cx, cy] = center;
    
    // Translate to circle center
    const dx = x2 - x1;
    const dy = y2 - y1;
    const fx = x1 - cx;
    const fy = y1 - cy;
    
    const a = dx * dx + dy * dy;
    const b = 2 * (fx * dx + fy * dy);
    const c = (fx * fx + fy * fy) - radius * radius;
    
    const discriminant = b * b - 4 * a * c;
    if (discriminant < 0) return false;
    
    discriminant = Math.sqrt(discriminant);
    const t1 = (-b - discriminant) / (2 * a);
    const t2 = (-b + discriminant) / (2 * a);
    
    return (t1 >= 0 && t1 <= 1) || (t2 >= 0 && t2 <= 1);
  },

  _segmentLength(p1, p2) {
    return calculateDistance([p1[1], p1[0]], [p2[1], p2[0]]) * 1000; // meters
  },

  _calculateRouteLength(geometry) {
    const coords = geometry.coordinates;
    let length = 0;
    for (let i = 0; i < coords.length - 1; i++) {
      length += this._segmentLength(coords[i], coords[i + 1]);
    }
    return length;
  },

  _calculateDistanceAlongRoute(geometry, segmentIndex) {
    const coords = geometry.coordinates;
    let length = 0;
    for (let i = 0; i < segmentIndex; i++) {
      length += this._segmentLength(coords[i], coords[i + 1]);
    }
    return length;
  },

  _getSeverityWeight(severity) {
    switch (severity) {
      case 'CRITICAL': return 1.0;
      case 'HIGH': return 0.7;
      case 'MODERATE': return 0.4;
      case 'LOW': return 0.2;
      default: return 0.5;
    }
  },

  _generateHazardSummary(hazards) {
    if (hazards.length === 0) return 'No hazards detected';
    
    const bySeverity = {};
    for (const h of hazards) {
      bySeverity[h.severity] = (bySeverity[h.severity] || 0) + 1;
    }
    
    const parts = [];
    if (bySeverity.CRITICAL) parts.push(`${bySeverity.CRITICAL} critical zone(s)`);
    if (bySeverity.HIGH) parts.push(`${bySeverity.HIGH} high-risk zone(s)`);
    if (bySeverity.MODERATE) parts.push(`${bySeverity.MODERATE} moderate zone(s)`);
    
    return parts.join(', ');
  },

  // =========================================================================
  // ROUTE ENRICHMENT
  // =========================================================================

  _enrichRoute(route, meta) {
    const distanceKm = route.distance / 1000;
    const durationMin = Math.round(route.duration / 60);
    
    return {
      ...route,
      id: generateId('RTE'),
      missionId: meta.missionId,
      origin: meta.origin,
      destination: meta.destination,
      isPrimary: meta.isPrimary,
      calculatedAt: meta.calculatedAt,
      // Formatted
      distanceKm: Math.round(distanceKm * 10) / 10,
      durationFormatted: this._formatDuration(route.duration),
      durationMin,
      // Risk
      riskLevel: route.riskLevel || 'LOWER',
      hazardScore: route.hazardScore || 0,
      hazards: route.hazards || [],
      hazardSummary: route.hazardSummary || 'No hazards detected',
      // Geometry for map
      geometry: route.geometry,
      // Steps
      steps: route.legs?.[0]?.steps || [],
      // Metadata
      source: CONFIG.routing.demoMode ? 'DEMO_OSRM' : 'OSRM',
      status: 'CALCULATED'
    };
  },

  _formatDuration(seconds) {
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    if (hours > 0) return `${hours}h ${mins}m`;
    return `${mins}m`;
  },

  // =========================================================================
  // PUBLIC API
  // =========================================================================

  getAll() {
    return routes.getAll();
  },

  getByMission(missionId) {
    return routes.getByMission(missionId);
  },

  async calculateAndStore(origin, destination, options = {}) {
    const calculated = await this.calculateRoute(origin, destination, options);
    
    // Store primary route
    for (const route of calculated) {
      routes.add(route);
    }
    
    return calculated;
  },

  async compareRoutes(routeIds) {
    const routeObjects = routeIds.map(id => this.getById(id)).filter(Boolean);
    return this._generateComparison(routeObjects);
  },

  _generateComparison(routes) {
    if (routes.length < 2) return null;
    
    const primary = routes[0];
    const alternatives = routes.slice(1);
    
    return {
      primary: {
        id: primary.id,
        distance: primary.distanceKm,
        duration: primary.durationFormatted,
        riskLevel: primary.riskLevel,
        hazardSummary: primary.hazardSummary
      },
      alternatives: alternatives.map(r => ({
        id: r.id,
        distance: r.distanceKm,
        duration: r.durationFormatted,
        riskLevel: r.riskLevel,
        hazardSummary: r.hazardSummary,
        extraDistance: Math.round((r.distanceKm - primary.distanceKm) * 10) / 10,
        extraTime: Math.round((r.durationMin - primary.durationMin)),
        riskDifference: this._compareRisk(primary.riskLevel, r.riskLevel)
      })),
      recommendation: this._getRecommendation(routes)
    };
  },

  _compareRisk(primary, alternative) {
    const levels = { 'LOWER': 0, 'MODERATE': 1, 'HIGHER': 2 };
    const diff = (levels[alternative] || 1) - (levels[primary] || 1);
    if (diff < 0) return 'LOWER_RISK';
    if (diff > 0) return 'HIGHER_RISK';
    return 'SAME_RISK';
  },

  _getRecommendation(routes) {
    const primary = routes[0];
    const lowerRiskAlt = routes.find(r => r.riskLevel === 'LOWER' && r !== primary);
    
    if (lowerRiskAlt) {
      return {
        routeId: lowerRiskAlt.id,
        reason: `Alternative route avoids ${primary.hazardSummary.toLowerCase()}`,
        tradeoff: `+${Math.round(lowerRiskAlt.distanceKm - primary.distanceKm)}km, +${lowerRiskAlt.durationMin - primary.durationMin}min`
      };
    }
    
    return {
      routeId: primary.id,
      reason: 'Primary route has lowest risk profile',
      tradeoff: 'Optimal balance of distance, time, and safety'
    };
  },

  getById(id) {
    return (store.get('routes') || []).find(r => r.id === id);
  },

  clearCache() {
    this._cache.clear();
  }
};

export default routingService;
