/**
 * Centralized Machine Configuration
 * Reads from weightConfig.json - no hardcoded values
 */

const fs = require('fs');
const path = require('path');

// Path to the JSON config file
const CONFIG_FILE_PATH = path.join(__dirname, 'weightConfig.json');

// Default weight limit (used when machine not in config)
const DEFAULT_MAX_WEIGHT_PER_TRAY = 400; // kg

// Active configuration (loaded from JSON)
let MACHINE_WEIGHT_LIMITS = {};
let LIGHT_TRAY_LIMITS = {};
let THRESHOLDS = { light: 200, medium: 280, strong: 400 };

// Cache for total load capacity
const totalLoadCapacityCache = new Map();

/**
 * Load configuration from JSON file
 * @returns {boolean} True if loaded successfully
 */
function loadConfig() {
    try {
        if (fs.existsSync(CONFIG_FILE_PATH)) {
            const rawData = fs.readFileSync(CONFIG_FILE_PATH, 'utf8');
            const config = JSON.parse(rawData);

            // Load machine weight limits
            if (config.machines) {
                MACHINE_WEIGHT_LIMITS = { ...config.machines };
            }

            // Load light tray configurations (convert string keys to integers)
            if (config.lightTrays) {
                LIGHT_TRAY_LIMITS = {};
                for (const [machineId, trays] of Object.entries(config.lightTrays)) {
                    LIGHT_TRAY_LIMITS[machineId] = {};
                    for (const [trayNum, weight] of Object.entries(trays)) {
                        LIGHT_TRAY_LIMITS[machineId][parseInt(trayNum, 10)] = weight;
                    }
                }
            }

            // Load thresholds for tray type classification
            if (config.thresholds) {
                THRESHOLDS = { light: 200, medium: 280, strong: 400, ...config.thresholds };
            }

            // Clear cache when config reloads
            totalLoadCapacityCache.clear();

            console.log(`[Config] ✅ Loaded from ${CONFIG_FILE_PATH}`);
            console.log(`[Config] Machines: ${Object.keys(MACHINE_WEIGHT_LIMITS).length}, Light trays: ${Object.keys(LIGHT_TRAY_LIMITS).length}`);
            return true;
        } else {
            console.warn(`[Config] ⚠️ ${CONFIG_FILE_PATH} not found - using defaults (all machines = ${DEFAULT_MAX_WEIGHT_PER_TRAY}kg)`);
            return false;
        }
    } catch (error) {
        console.error(`[Config] ❌ Error loading config: ${error.message}`);
        return false;
    }
}

/**
 * Reload configuration from JSON file
 * @returns {boolean} True if reloaded successfully
 */
function reloadConfig() {
    console.log('[Config] Reloading...');
    return loadConfig();
}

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
 * @param {string} machineId - Machine identifier
 * @param {number} trayNumber - Tray number
 * @returns {number} Max weight in kg for this specific tray
 */
function getTrayWeightLimit(machineId, trayNumber) {
    if (LIGHT_TRAY_LIMITS[machineId] && LIGHT_TRAY_LIMITS[machineId][trayNumber] !== undefined) {
        return LIGHT_TRAY_LIMITS[machineId][trayNumber];
    }
    return getMaxWeightPerTray(machineId);
}

/**
 * Calculate total load capacity for a machine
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
 * @returns {Object}
 */
function getAllWeightLimits() {
    return { ...MACHINE_WEIGHT_LIMITS };
}

/**
 * Get light tray configuration for a machine
 * @param {string} machineId
 * @returns {Object|null}
 */
function getLightTrays(machineId) {
    return LIGHT_TRAY_LIMITS[machineId] || null;
}

/**
 * Get thresholds for tray type classification
 * @returns {Object} { light, medium, strong }
 */
function getThresholds() {
    return { ...THRESHOLDS };
}

// Load configuration on startup
loadConfig();

module.exports = {
    DEFAULT_MAX_WEIGHT_PER_TRAY,
    getMaxWeightPerTray,
    getTrayWeightLimit,
    getTotalLoadCapacity,
    getAllWeightLimits,
    getLightTrays,
    getThresholds,
    loadConfig,
    reloadConfig
};
