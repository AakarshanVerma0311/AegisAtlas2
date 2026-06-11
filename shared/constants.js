/**
 * SafeQuest Platform Shared Constants (NodeJS)
 * Owner: Shared Library Team (P3/P4 Core)
 * Built on: Day 1 of 7-Day Plan
 * 
 * Defines centralized variables representing client ping intervals, 
 * geofence bounds, AI heuristics thresholds, and tourist rewards.
 */

const PING_INTERVAL_MS = 30000;              // GPS tracking resolution interval (battery vs search precision trade-off)
const NO_MOVEMENT_THRESHOLD_MINUTES = 120;   // Time in minutes a tourist must remain static to trigger a no-movement warning
const NO_MOVEMENT_RADIUS_METRES = 20;        // Radius threshold in meters to identify static location hold
const ZONE_DENSITY_ALERT_PER_KM2 = 50;       // Max tourists per km² in caution zone before scaling risk triggers
const XP_PER_PING = 10;                      // Gamified score awarded per green zone GPS ping
const XP_PER_CHECKIN = 20;                   // Score awarded per physical landmark check-in
const XP_PER_MISSION = 50;                   // Bonus awarded for completing challenge Challenges

module.exports = {
  PING_INTERVAL_MS,
  NO_MOVEMENT_THRESHOLD_MINUTES,
  NO_MOVEMENT_RADIUS_METRES,
  ZONE_DENSITY_ALERT_PER_KM2,
  XP_PER_PING,
  XP_PER_CHECKIN,
  XP_PER_MISSION
};
