/* ==========================================================================
   ADCC CONFIG — Centralized Configuration & Constants
   ========================================================================== */

export const CONFIG = {
  // Application Metadata
  app: {
    name: 'ADCC',
    fullName: 'AI DISASTER COMMAND CENTER',
    version: '2.0.0-OPERATIONAL',
    buildDate: '2024-07-15'
  },

  // Map Configuration
  map: {
    defaultCenter: [26.2006, 92.9376], // Assam, India
    defaultZoom: 7,
    minZoom: 3,
    maxZoom: 19,
    tileLayers: {
      dark: {
        name: 'Dark Operations',
        url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
        subdomains: 'abcd',
        maxZoom: 19
      },
      satellite: {
        name: 'Satellite Imagery',
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community',
        maxZoom: 19
      },
      terrain: {
        name: 'Terrain',
        url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
        attribution: 'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, <a href="http://viewfinderpanoramas.org">SRTM</a> | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC-BY-SA</a>)',
        maxZoom: 17
      }
    },
    // Assam flood bounds for demo
    assamBounds: [[24.0, 89.5], [28.5, 96.5]]
  },

  // Routing Configuration
  routing: {
    osrm: {
      baseUrl: 'https://router.project-osrm.org',
      profile: 'driving',
      timeout: 10000,
      retryAttempts: 2
    },
    // Fallback for offline/demo
    demoMode: true,
    hazardBuffer: 5000, // 5km buffer around hazards
    alternativesCount: 3
  },

  // AI Configuration
  ai: {
    confidenceThreshold: 0.7,
    riskWeights: {
      rainfall: 0.25,
      riverLevel: 0.20,
      populationExposure: 0.20,
      citizenReports: 0.15,
      satelliteConfirmation: 0.10,
      infrastructure: 0.05,
      accessibility: 0.05
    },
    updateInterval: 300000, // 5 minutes
    trendWindow: 3600000 // 1 hour
  },

  // Data Source Status
  dataSources: {
    SATELLITE_S1: { name: 'Sentinel-1 SAR', provider: 'Copernicus', type: 'SATELLITE' },
    SATELLITE_S2: { name: 'Sentinel-2 Optical', provider: 'Copernicus', type: 'SATELLITE' },
    CWC_RIVER_GAUGE: { name: 'River Gauge Network', provider: 'Central Water Commission', type: 'ENVIRONMENTAL' },
    IMD_RAINFALL: { name: 'Rainfall Monitoring', provider: 'India Meteorological Dept', type: 'WEATHER' },
    CITIZEN_REPORTS: { name: 'Citizen Intelligence', provider: 'ADCC Mobile/App', type: 'CROWD' },
    FIELD_TEAMS: { name: 'Field Team Reports', provider: 'NDRF/SDRF', type: 'AGENCY' },
    SOCIAL_MEDIA: { name: 'Social Media Monitor', provider: 'AI NLP Pipeline', type: 'OSINT' }
  },

  // Severity Definitions
  severity: {
    levels: ['LOW', 'MODERATE', 'HIGH', 'CRITICAL'],
    colors: {
      LOW: '#22C55E',
      MODERATE: '#FFB020',
      HIGH: '#FF6A3D',
      CRITICAL: '#FF3B30'
    },
    icons: {
      LOW: 'circle-check',
      MODERATE: 'triangle-exclamation',
      HIGH: 'exclamation-triangle',
      CRITICAL: 'radiation'
    }
  },

  // Incident Types
  incidentTypes: {
    FLOOD: { label: 'FLOOD', icon: 'water', color: '#0066FF', subtypes: ['RIVERINE', 'FLASH', 'COASTAL', 'URBAN'] },
    EARTHQUAKE: { label: 'EARTHQUAKE', icon: 'wave-square', color: '#FF6A3D', subtypes: ['TECTONIC', 'INDUCED', 'AFTERSHOCK'] },
    LANDSLIDE: { label: 'LANDSLIDE', icon: 'mountain', color: '#8B5E3C', subtypes: ['DEBRIS_FLOW', 'ROCKFALL', 'SLUMP'] },
    CYCLONE: { label: 'CYCLONE', icon: 'hurricane', color: '#9333EA', subtypes: ['TROPICAL', 'EXTRATROPICAL'] },
    FIRE: { label: 'WILDFIRE', icon: 'fire', color: '#EF4444', subtypes: ['FOREST', 'GRASSLAND', 'URBAN_INTERFACE'] },
    INDUSTRIAL: { label: 'INDUSTRIAL', icon: 'factory', color: '#6B7280', subtypes: ['CHEMICAL', 'NUCLEAR', 'STRUCTURAL'] },
    EPIDEMIC: { label: 'EPIDEMIC', icon: 'virus', color: '#EC4899', subtypes: ['OUTBREAK', 'PANDEMIC'] }
  },

  // Resource Types
  resourceTypes: {
    NDRF: { label: 'NDRF TEAM', icon: 'people-robe', color: '#0066FF', capabilities: ['SEARCH_RESCUE', 'MEDICAL', 'EVACUATION'] },
    SDRF: { label: 'SDRF TEAM', icon: 'people-group', color: '#00E5FF', capabilities: ['SEARCH_RESCUE', 'LOCAL_KNOWLEDGE'] },
    AMBULANCE: { label: 'AMBULANCE', icon: 'ambulance', color: '#22C55E', capabilities: ['MEDICAL_TRANSPORT', 'BLS', 'ALS'] },
    HELICOPTER: { label: 'HELICOPTER', icon: 'helicopter', color: '#FFB020', capabilities: ['AIRLIFT', 'RECON', 'MEDEVAC'] },
    RESCUE_BOAT: { label: 'RESCUE BOAT', icon: 'ship', color: '#06B6D4', capabilities: ['WATER_RESCUE', 'EVACUATION', 'SUPPLY'] },
    FIRE_UNIT: { label: 'FIRE UNIT', icon: 'fire-truck', color: '#EF4444', capabilities: ['FIRE_SUPPRESSION', 'RESCUE', 'HAZMAT'] },
    MEDICAL_TEAM: { label: 'MEDICAL TEAM', icon: 'user-doctor', color: '#EC4899', capabilities: ['TRAUMA', 'TRIAGE', 'FIELD_HOSPITAL'] }
  },

  // Resource Statuses
  resourceStatuses: {
    AVAILABLE: { label: 'AVAILABLE', color: '#22C55E', deployable: true },
    DEPLOYED: { label: 'DEPLOYED', color: '#0066FF', deployable: false },
    EN_ROUTE: { label: 'EN ROUTE', color: '#00E5FF', deployable: false },
    BUSY: { label: 'ENGAGED', color: '#FF6A3D', deployable: false },
    UNAVAILABLE: { label: 'UNAVAILABLE', color: '#6B7280', deployable: false },
    STAND_DOWN: { label: 'STAND DOWN', color: '#8EA6C8', deployable: true }
  },

  // Mission Statuses
  missionStatuses: {
    PLANNED: { label: 'PLANNED', color: '#8EA6C8', progress: 0 },
    APPROVED: { label: 'APPROVED', color: '#0066FF', progress: 10 },
    DEPLOYING: { label: 'DEPLOYING', color: '#00E5FF', progress: 25 },
    EN_ROUTE: { label: 'EN ROUTE', color: '#FFB020', progress: 50 },
    ON_SCENE: { label: 'ON SCENE', color: '#FF6A3D', progress: 75 },
    OPERATIONS: { label: 'OPERATIONS', color: '#EF4444', progress: 85 },
    COMPLETED: { label: 'COMPLETED', color: '#22C55E', progress: 100 },
    ABORTED: { label: 'ABORTED', color: '#6B7280', progress: 0 }
  },

  // Alert Types
  alertTypes: {
    INCOMING: {
      WEATHER: { label: 'WEATHER ALERT', icon: 'cloud-bolt', color: '#0066FF' },
      FLOOD: { label: 'FLOOD ALERT', icon: 'water', color: '#00E5FF' },
      EARTHQUAKE: { label: 'EARTHQUAKE ALERT', icon: 'wave-square', color: '#FF6A3D' },
      CITIZEN: { label: 'CITIZEN EMERGENCY', icon: 'person-dots-from-line', color: '#FFB020' },
      AI_ESCALATION: { label: 'AI RISK ESCALATION', icon: 'brain', color: '#9333EA' },
      AGENCY: { label: 'AGENCY UPDATE', icon: 'building-columns', color: '#22C55E' }
    },
    OUTGOING: {
      EVACUATION: { label: 'EVACUATION ORDER', icon: 'people-arrows', color: '#FF3B30', requiresApproval: true },
      ROUTE_ADVISORY: { label: 'ROUTE ADVISORY', icon: 'road', color: '#FF6A3D', requiresApproval: true },
      SHELTER_ADVISORY: { label: 'SHELTER ADVISORY', icon: 'house-medical', color: '#00E5FF', requiresApproval: true },
      PUBLIC_WARNING: { label: 'PUBLIC WARNING', icon: 'bullhorn', color: '#FFB020', requiresApproval: true }
    }
  },

  // Timeline Event Types
  timelineEvents: {
    DETECTION: { label: 'INCIDENT DETECTED', icon: 'radar', color: '#0066FF' },
    VERIFICATION: { label: 'VERIFIED', icon: 'check-circle', color: '#22C55E' },
    AI_ANALYSIS: { label: 'AI ASSESSMENT', icon: 'brain', color: '#9333EA' },
    OPERATOR_REVIEW: { label: 'OPERATOR REVIEW', icon: 'user-gear', color: '#FFB020' },
    RESOURCE_ASSIGNMENT: { label: 'RESOURCE ASSIGNED', icon: 'plus-circle', color: '#00E5FF' },
    ROUTE_APPROVAL: { label: 'ROUTE APPROVED', icon: 'route', color: '#06B6D4' },
    MISSION_DEPLOYMENT: { label: 'MISSION DEPLOYED', icon: 'rocket', color: '#EF4444' },
    ALERT_ISSUED: { label: 'ALERT ISSUED', icon: 'bell', color: '#FF3B30' },
    STATUS_UPDATE: { label: 'STATUS UPDATE', icon: 'circle-info', color: '#8EA6C8' },
    RESOLUTION: { label: 'INCIDENT RESOLVED', icon: 'flag-checkered', color: '#22C55E' }
  },

  // Demo Data Paths
  demoData: {
    basePath: 'data/demo/',
    files: [
      'incidents.json',
      'citizenReports.json',
      'resources.json',
      'shelters.json',
      'hospitals.json',
      'weather.json',
      'earthquakes.json',
      'satellite.json'
    ]
  },

  // UI Constants
  ui: {
    refreshIntervals: {
      clock: 1000,
      dataFreshness: 30000,
      aiAssessment: 60000,
      resourceTracking: 15000,
      notifications: 10000
    },
    animationDurations: {
      fast: 120,
      normal: 200,
      slow: 350,
      fly: 1200
    },
    map: {
      clusterDistance: 80,
      markerZIndexOffset: 1000,
      popupOffset: [0, -20]
    }
  },

  // Demo Scenario: Assam Flood
  demoScenario: {
    name: 'ASSAM FLOOD RESPONSE',
    incidentId: 'INC-2024-0715-ASM-001',
    region: 'Dhemaji District, Assam',
    coordinates: [27.4833, 94.5667],
    zoom: 9,
    steps: [
      'overview',
      'incidentIntelligence',
      'aiAssessment',
      'evidenceReview',
      'citizenReports',
      'mapFocus',
      'riskAnalysis',
      'resourceSelection',
      'routeCalculation',
      'routeComparison',
      'shelterHospitalFinder',
      'missionCreation',
      'operatorApproval',
      'deployment',
      'timelineUpdate',
      'alertDraft',
      'alertApproval',
      'incidentUpdate',
      'reportGeneration'
    ],
    stepDurations: {
      overview: 2000,
      incidentIntelligence: 3000,
      aiAssessment: 2500,
      evidenceReview: 2000,
      citizenReports: 2000,
      mapFocus: 1500,
      riskAnalysis: 2000,
      resourceSelection: 2000,
      routeCalculation: 3000,
      routeComparison: 2500,
      shelterHospitalFinder: 2000,
      missionCreation: 3000,
      operatorApproval: 2000,
      deployment: 2500,
      timelineUpdate: 1500,
      alertDraft: 2500,
      alertApproval: 1500,
      incidentUpdate: 1500,
      reportGeneration: 3000
    }
  }
};

// Helper Functions
export function getSeverityColor(severity) {
  return CONFIG.severity.colors[severity] || CONFIG.severity.colors.MODERATE;
}

export function getSeverityIcon(severity) {
  return CONFIG.severity.icons[severity] || CONFIG.severity.icons.MODERATE;
}

export function getIncidentTypeConfig(type) {
  return CONFIG.incidentTypes[type] || CONFIG.incidentTypes.FLOOD;
}

export function getResourceTypeConfig(type) {
  return CONFIG.resourceTypes[type] || CONFIG.resourceTypes.NDRF;
}

export function getResourceStatusConfig(status) {
  return CONFIG.resourceStatuses[status] || CONFIG.resourceStatuses.UNAVAILABLE;
}

export function getMissionStatusConfig(status) {
  return CONFIG.missionStatuses[status] || CONFIG.missionStatuses.PLANNED;
}

export function formatTimestamp(isoString, options = {}) {
  const date = new Date(isoString);
  const defaultOptions = {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'UTC',
    hour12: false
  };
  return date.toLocaleString('en-US', { ...defaultOptions, ...options });
}

export function formatDuration(ms) {
  if (ms < 1000) return `${ms}ms`;
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

export function calculateDistance(coord1, coord2) {
  // Haversine formula
  const R = 6371; // km
  const [lat1, lon1] = coord1;
  const [lat2, lon2] = coord2;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

export function generateId(prefix = 'ID') {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix}-${timestamp}-${random}`;
}
