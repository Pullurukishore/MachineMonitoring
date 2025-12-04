/**
 * Centralized Machine Configuration
 * Single source of truth for machine-specific settings
 */

// Machine-specific weight limits (kg per tray)
// Used for load capacity calculations across the application
const MACHINE_WEIGHT_LIMITS = {
  'AFM Shuttle XP 007': 400,
  'Store Shuttle XP 002': 400,
  'Store Shuttle XP 004': 400,
  'Store Shuttle XP 005': 400,
  'Store Shuttle XP 006': 400,
  'TRD Shuttle XP 001': 400,
  // Add more C3000 machines as needed
};

// Cache total load capacity per machine and tray count to avoid recomputation
const totalLoadCapacityCache = new Map();

// Custom tray weight configurations (trays with non-standard weight capacity)
// Light trays: 200kg, Medium trays: 280kg, Strong trays: 400kg (default)
// Format: { 'machineId': { trayNumber: weightLimit } }
const LIGHT_TRAY_LIMITS = {
  'AFM Shuttle XP 007': {
    7: 200,
    8: 200,
    9: 200,
    10: 200,
    12: 200,
    13: 200,
    14: 200,
    15: 200,
    16: 200,
    18: 200,
    19: 200,
    20: 200,
    21: 200,
    22: 200,
    23: 200,
    25: 200,
    26: 200,
    27: 200,
    28: 200,
    29: 200,
    30: 200,
    31: 200,
    32: 200,
    33: 200,
    34: 200,
    36: 200,
    37: 200,
    38: 200,
    39: 200
  },
  'TRD Shuttle XP 001': {
    1: 200,
    11: 200,
    12: 200,
    13: 200,
    14: 200,
    15: 200,
    16: 200,
    17: 200,
    18: 200,
    19: 200,
    20: 200,
    21: 200,
    22: 200,
    23: 200,
    24: 200,
    26: 200,
    27: 200,
    28: 200,
    29: 200,
    32: 200,
    33: 200,
    35: 200,
    37: 200,
    38: 200,
    39: 200,
    41: 200,
    42: 200,
    43: 200,
    44: 200
  },
  'Store Shuttle XP 004': {
    11: 200,
    13: 200,
    16: 200,
    18: 280,  // Medium tray
    21: 200,
    25: 200,
    26: 200,
    28: 200,
    29: 200,
    30: 200,
    37: 200,
    41: 200,
    42: 200,
    44: 200
  },
  'Store Shuttle XP 005': {
    12: 200,
    14: 200,
    15: 200,
    16: 200,
    19: 200,
    20: 200,
    21: 200,
    24: 200,
    25: 200,
    26: 200,
    27: 200,
    28: 280,  // Medium tray
    29: 200,
    30: 280,  // Medium tray
    31: 200,
    32: 280,  // Medium tray
    33: 200,
    34: 200,
    35: 200,
    37: 200,
    38: 200,
    42: 200,
    43: 200
  },
  'Store Shuttle XP 006': {
    11: 200,
    12: 200,
    13: 200,
    14: 200,
    15: 200,
    16: 200,
    17: 200,
    18: 200,
    19: 200,
    20: 200,
    24: 200,
    25: 200,
    26: 200,
    27: 200,
    28: 200,
    29: 200,
    30: 200,
    31: 200,
    33: 200,
    34: 200,
    35: 200,
    36: 200,
    37: 200,
    38: 200,
    39: 200,
    40: 200,
    41: 200,
    42: 200,
    44: 200
  }
};

// Default weight limit for machines not explicitly configured
const DEFAULT_MAX_WEIGHT_PER_TRAY = 400; // kg

/**
 * Get max weight per tray for a specific machine
 * @param {string} machineId - Machine identifier
 * @returns {number} Max weight in kg
 */
function getMaxWeightPerTray(machineId) {
  return MACHINE_WEIGHT_LIMITS[machineId] || DEFAULT_MAX_WEIGHT_PER_TRAY;
}

/**
 * Get max weight for a specific tray on a specific machine
 * Checks light tray configuration first, falls back to machine default
 * @param {string} machineId - Machine identifier
 * @param {number} trayNumber - Tray number
 * @returns {number} Max weight in kg for this specific tray
 */
function getTrayWeightLimit(machineId, trayNumber) {
  // Check if this machine has light tray configurations
  if (LIGHT_TRAY_LIMITS[machineId] && LIGHT_TRAY_LIMITS[machineId][trayNumber] !== undefined) {
    return LIGHT_TRAY_LIMITS[machineId][trayNumber];
  }
  // Fall back to machine default
  return getMaxWeightPerTray(machineId);
}

/**
 * Calculate total load capacity for a machine, considering light tray overrides.
 * Uses memoization for efficiency.
 * @param {string} machineId
 * @param {number} totalTrays
 * @returns {number}
 */
function getTotalLoadCapacity(machineId, totalTrays) {
  if (!Number.isFinite(totalTrays) || totalTrays <= 0) {
    return 0;
  }

  const normalizedTrayCount = Math.floor(totalTrays);
  const cacheKey = `${machineId}:${normalizedTrayCount}`;

  if (totalLoadCapacityCache.has(cacheKey)) {
    return totalLoadCapacityCache.get(cacheKey);
  }

  const defaultLimit = getMaxWeightPerTray(machineId);
  const lightConfig = LIGHT_TRAY_LIMITS[machineId] || {};

  let overridesApplied = 0;
  let totalCapacity = 0;

  for (const [trayNumberStr, weightLimit] of Object.entries(lightConfig)) {
    const trayNumber = parseInt(trayNumberStr, 10);
    if (!Number.isFinite(trayNumber) || trayNumber < 1 || trayNumber > normalizedTrayCount) {
      continue;
    }

    totalCapacity += weightLimit;
    overridesApplied++;
  }

  const remainingTrays = Math.max(0, normalizedTrayCount - overridesApplied);
  totalCapacity += remainingTrays * defaultLimit;

  totalLoadCapacityCache.set(cacheKey, totalCapacity);
  return totalCapacity;
}

/**
 * Get all machine weight limits
 * @returns {Object} Object with machineId as key and weight as value
 */
function getAllWeightLimits() {
  return { ...MACHINE_WEIGHT_LIMITS };
}

/**
 * Get light tray configuration for a specific machine
 * @param {string} machineId - Machine identifier
 * @returns {Object|null} Object with tray numbers as keys and weight limits as values, or null
 */
function getLightTrays(machineId) {
  return LIGHT_TRAY_LIMITS[machineId] || null;
}

module.exports = {
  MACHINE_WEIGHT_LIMITS,
  LIGHT_TRAY_LIMITS,
  DEFAULT_MAX_WEIGHT_PER_TRAY,
  getMaxWeightPerTray,
  getTrayWeightLimit,
  getTotalLoadCapacity,
  getAllWeightLimits,
  getLightTrays
};
