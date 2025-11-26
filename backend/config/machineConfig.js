/**
 * Centralized Machine Configuration
 * Single source of truth for machine-specific settings
 */

// Machine-specific weight limits (kg per tray)
// Used for load capacity calculations across the application
const MACHINE_WEIGHT_LIMITS = {
  'AFM Shuttle XP 007': 490,
  'Store Shuttle XP 002': 470,
  'Store Shuttle XP 004': 490,
  'Store Shuttle XP 005': 490,
  'Store Shuttle XP 006': 490,
  'TRD Shuttle XP 001': 490,
  // Add more C3000 machines as needed
};

// Custom tray weight configurations (trays with non-standard weight capacity)
// Light trays: 230kg, Medium trays: 334kg, Strong trays: 490kg (default)
// Format: { 'machineId': { trayNumber: weightLimit } }
const LIGHT_TRAY_LIMITS = {
  'AFM Shuttle XP 007': {
    7: 230,
    8: 230,
    9: 230,
    10: 230,
    12: 230,
    13: 230,
    14: 230,
    15: 230,
    16: 230,
    18: 230,
    19: 230,
    20: 230,
    21: 230,
    22: 230,
    23: 230,
    25: 230,
    26: 230,
    27: 230,
    28: 230,
    29: 230,
    30: 230,
    31: 230,
    32: 230,
    33: 230,
    34: 230,
    36: 230,
    37: 230,
    38: 230,
    39: 230
  },
  'TRD Shuttle XP 001': {
    1: 230,
    11: 230,
    12: 230,
    13: 230,
    14: 230,
    15: 230,
    16: 230,
    17: 230,
    18: 230,
    19: 230,
    20: 230,
    21: 230,
    22: 230,
    23: 230,
    24: 230,
    26: 230,
    27: 230,
    28: 230,
    29: 230,
    32: 230,
    33: 230,
    35: 230,
    37: 230,
    38: 230,
    39: 230,
    41: 230,
    42: 230,
    43: 230,
    44: 230
  },
  'Store Shuttle XP 004': {
    11: 230,
    13: 230,
    16: 230,
    18: 334,  // Medium tray
    21: 230,
    25: 230,
    26: 230,
    28: 230,
    29: 230,
    30: 230,
    37: 230,
    41: 230,
    42: 230,
    44: 230
  },
  'Store Shuttle XP 005': {
    12: 230,
    14: 230,
    15: 230,
    16: 230,
    19: 230,
    20: 230,
    21: 230,
    24: 230,
    25: 230,
    26: 230,
    27: 230,
    28: 334,  // Medium tray
    29: 230,
    30: 334,  // Medium tray
    31: 230,
    32: 334,  // Medium tray
    33: 230,
    34: 230,
    35: 230,
    37: 230,
    38: 230,
    42: 230,
    43: 230
  },
  'Store Shuttle XP 006': {
    11: 230,
    12: 230,
    13: 230,
    14: 230,
    15: 230,
    16: 230,
    17: 230,
    18: 230,
    19: 230,
    20: 230,
    24: 230,
    25: 230,
    26: 230,
    27: 230,
    28: 230,
    29: 230,
    30: 230,
    31: 230,
    33: 230,
    34: 230,
    35: 230,
    36: 230,
    37: 230,
    38: 230,
    39: 230,
    40: 230,
    41: 230,
    42: 230,
    44: 230
  }
};

// Default weight limit for machines not explicitly configured
const DEFAULT_MAX_WEIGHT_PER_TRAY = 490; // kg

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
  getAllWeightLimits,
  getLightTrays
};
