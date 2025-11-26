# Tray Visit Tracking - Complete Implementation ✅

## Overview

Your system now automatically tracks **tray arrivals and departures** for both **C2000** and **C3000** machines, providing valuable operational analytics.

---

## Features Implemented

### ✅ **Automatic Tray Detection**
- Detects when a tray enters the access opening
- Detects when a tray leaves the access opening
- Detects when one tray is replaced by another
- Works for **both C2000 and C3000** machines

### ✅ **Database Persistence**
- All tray visits stored in PostgreSQL
- Historical data retained indefinitely
- Indexed for fast queries

### ✅ **Visit Statistics**
- **Today's visits** - How many times today
- **All-time visits** - Total visit count
- **Last visit time** - When last seen
- **Average duration** - How long trays typically stay

### ✅ **Real-time Logging**
- Console logs show tray arrivals/departures
- Visit counts displayed in real-time
- Emoji indicators for easy identification

---

## Database Schema

### **tray_visits Table**

```sql
CREATE TABLE tray_visits (
  id SERIAL PRIMARY KEY,
  machine_id VARCHAR(50) NOT NULL,
  tray_number BIGINT NOT NULL,
  arrival_time TIMESTAMP WITH TIME ZONE NOT NULL,
  departure_time TIMESTAMP WITH TIME ZONE,
  duration_seconds INTEGER,
  tray_height BIGINT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
```

**Indexes:**
- `idx_tray_visits_machine_id` - Fast lookup by machine
- `idx_tray_visits_tray_number` - Fast lookup by tray
- `idx_tray_visits_arrival` - Fast time-based queries
- `idx_tray_visits_machine_tray` - Combined lookup

---

## How It Works

### **State Tracking**
The system maintains a state map for each machine:
```javascript
trayStates = {
  'Store Shuttle XP 002': { trayNumber: 125, lastSeen: '2025-11-05T12:45:00Z' },
  'Store Shuttle XP 004': { trayNumber: 0, lastSeen: '2025-11-05T12:44:30Z' }
}
```

### **Detection Logic**

| Previous State | Current State | Action |
|----------------|---------------|--------|
| No tray (0) | Tray present (125) | 📥 **ARRIVAL** - Record new visit |
| Tray present (125) | No tray (0) | 📤 **DEPARTURE** - Update duration |
| Tray A (125) | Tray B (87) | 🔄 **CHANGE** - Departure A, Arrival B |
| Tray (125) | Same tray (125) | ⏱️ **CONTINUE** - Update last seen |
| No tray (0) | No tray (0) | ⏸️ **IDLE** - No action |

---

## Console Output Examples

### **Tray Arrival**
```
2025-11-05 12:45:23 [info]: 📥 Tray ARRIVAL detected: Machine=Store Shuttle XP 002, Tray #125, Height=15
2025-11-05 12:45:23 [info]:    └─ Visit stats: Today=3, All-time=47
```

### **Tray Departure**
```
2025-11-05 12:47:15 [info]: 📤 Tray DEPARTURE detected: Machine=Store Shuttle XP 002, Tray #125
2025-11-05 12:47:15 [debug]: Tray departure recorded: Machine=Store Shuttle XP 002, Tray=125, Duration=112s
```

### **Tray Change**
```
2025-11-05 12:48:30 [info]: 🔄 Tray CHANGE detected: Machine=Store Shuttle XP 004, Old=#87, New=#125
2025-11-05 12:48:30 [info]:    └─ New tray stats: Today=5, All-time=123
```

---

## API Functions

### **Database Functions** (`database.js`)

#### 1. **recordTrayArrival(machineId, trayNumber, trayHeight)**
Records when a tray enters the access opening.

```javascript
await recordTrayArrival('Store Shuttle XP 002', 125, 15);
// Returns: visit ID
```

#### 2. **recordTrayDeparture(machineId, trayNumber)**
Records when a tray leaves and calculates duration.

```javascript
await recordTrayDeparture('Store Shuttle XP 002', 125);
// Returns: { id, duration_seconds }
```

#### 3. **getTrayVisitCount(machineId, trayNumber, timeRange)**
Get total visit count for a specific tray.

```javascript
// All-time count
const count = await getTrayVisitCount('Store Shuttle XP 002', 125);

// Today's count
const today = new Date();
today.setHours(0, 0, 0, 0);
const todayCount = await getTrayVisitCount('Store Shuttle XP 002', 125, today);
```

#### 4. **getTrayVisitStats(machineId, trayNumber)**
Get comprehensive statistics for a tray.

```javascript
const stats = await getTrayVisitStats('Store Shuttle XP 002', 125);
// Returns:
// {
//   all_time_visits: 47,
//   today_visits: 3,
//   last_visit: '2025-11-05T12:45:23Z',
//   avg_duration_seconds: 95.5
// }
```

#### 5. **getMostActiveTrays(machineId, limit)**
Get the most frequently visited trays.

```javascript
const topTrays = await getMostActiveTrays('Store Shuttle XP 002', 10);
// Returns:
// [
//   { tray_number: 125, visit_count: 47, last_visit: '...', avg_duration_seconds: 95.5 },
//   { tray_number: 87, visit_count: 42, last_visit: '...', avg_duration_seconds: 102.3 },
//   ...
// ]
```

---

## SQL Query Examples

### **Get today's tray activity**
```sql
SELECT 
  tray_number,
  COUNT(*) as visits,
  AVG(duration_seconds) as avg_duration
FROM tray_visits
WHERE machine_id = 'Store Shuttle XP 002'
  AND arrival_time >= CURRENT_DATE
GROUP BY tray_number
ORDER BY visits DESC;
```

### **Get tray visit history**
```sql
SELECT 
  tray_number,
  arrival_time,
  departure_time,
  duration_seconds,
  tray_height
FROM tray_visits
WHERE machine_id = 'Store Shuttle XP 002'
  AND tray_number = 125
ORDER BY arrival_time DESC
LIMIT 20;
```

### **Get hourly tray throughput**
```sql
SELECT 
  DATE_TRUNC('hour', arrival_time) as hour,
  COUNT(*) as tray_arrivals
FROM tray_visits
WHERE machine_id = 'Store Shuttle XP 002'
  AND arrival_time >= CURRENT_DATE
GROUP BY hour
ORDER BY hour;
```

### **Get average dwell time by tray**
```sql
SELECT 
  tray_number,
  COUNT(*) as visits,
  AVG(duration_seconds) as avg_dwell_seconds,
  MIN(duration_seconds) as min_dwell_seconds,
  MAX(duration_seconds) as max_dwell_seconds
FROM tray_visits
WHERE machine_id = 'Store Shuttle XP 002'
  AND duration_seconds IS NOT NULL
GROUP BY tray_number
HAVING COUNT(*) >= 5
ORDER BY avg_dwell_seconds DESC;
```

---

## Dashboard Integration

You can now display tray statistics in your dashboard:

### **Current Tray Info**
```javascript
// In your dashboard API endpoint
const currentTray = machineStatus.current_tray;
if (currentTray > 0) {
  const stats = await getTrayVisitStats(machineId, currentTray);
  
  return {
    trayNumber: currentTray,
    height: machineStatus.tray_height,
    todayVisits: stats.today_visits,
    allTimeVisits: stats.all_time_visits,
    lastVisit: stats.last_visit,
    avgDuration: Math.round(stats.avg_duration_seconds)
  };
}
```

### **Top Trays Widget**
```javascript
// Get most active trays for dashboard
const topTrays = await getMostActiveTrays(machineId, 5);

// Display in dashboard:
// 1. Tray #125 - 47 visits
// 2. Tray #87 - 42 visits
// 3. Tray #203 - 38 visits
// ...
```

---

## Performance Considerations

### **Fire-and-Forget Pattern**
Tray tracking uses async fire-and-forget to avoid slowing down polling:

```javascript
// Non-blocking - doesn't wait for database
this.trackTrayStateChange(machineId, clientData)
  .catch(error => logger.error(`Failed to track tray state: ${error}`));
```

### **Indexed Queries**
All common queries are indexed for fast performance:
- Machine ID lookups
- Tray number lookups
- Time-based queries
- Combined machine+tray queries

### **Minimal Overhead**
- Only writes on state changes (not every poll)
- No blocking operations
- Efficient state comparison

---

## Benefits

### **Operational Insights**
- ✅ Which trays are most active
- ✅ Peak usage times
- ✅ Average processing times
- ✅ Throughput metrics

### **Maintenance Planning**
- ✅ Identify high-wear trays
- ✅ Track tray lifecycle
- ✅ Predict maintenance needs

### **Performance Metrics**
- ✅ Tray dwell time
- ✅ Hourly/daily throughput
- ✅ Machine utilization

### **Historical Analysis**
- ✅ Trend analysis
- ✅ Pattern recognition
- ✅ Capacity planning

---

## Summary

| Feature | C2000 | C3000 | Status |
|---------|-------|-------|--------|
| Tray arrival detection | ✅ | ✅ | Implemented |
| Tray departure detection | ✅ | ✅ | Implemented |
| Visit counting | ✅ | ✅ | Implemented |
| Duration tracking | ✅ | ✅ | Implemented |
| Height tracking | ✅ | ✅ | Implemented |
| Database persistence | ✅ | ✅ | Implemented |
| Real-time logging | ✅ | ✅ | Implemented |
| Statistics API | ✅ | ✅ | Implemented |

**All tray tracking features are now fully operational for both machine types!** 🎉
