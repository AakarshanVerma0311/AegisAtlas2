/**
 * SafeQuest Background GPS Tracking Service
 * 
 * Sets up headless coordinate telemetry using Expo Location and TaskManager APIs.
 * This runs continuously in the background, keeping the police command center updated
 * even if the tourist locks their device or leaves the app.
 */

import * as TaskManager from "expo-task-manager";
import * as Location from "expo-location";
import AsyncStorage from "@react-native-async-storage/async-storage";

const BACKEND_URL = "http://localhost:5000";
const BACKGROUND_LOCATION_TASK = "BACKGROUND-GPS-TELEMETRY";

// Register the task globally in the headless JS context
TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    console.error("[GPS-Service-Error] Headless task runtime error:", error);
    return;
  }

  if (data) {
    const { locations } = data;
    if (locations && locations.length > 0) {
      const location = locations[0];
      const { latitude, longitude } = location.coords;

      try {
        // Query storage to fetch registered credentials
        const touristId = await AsyncStorage.getItem("touristId");
        
        if (touristId) {
          console.log(`[GPS-Service-Background] Telemetry ping: ${latitude}, ${longitude}`);
          
          await fetch(`${BACKEND_URL}/api/ping`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              touristId,
              lat: latitude,
              lng: longitude,
              timestamp: location.timestamp || Date.now()
            })
          });
        }
      } catch (err) {
        console.warn("[GPS-Service-Background] Core server unreachable for telemetry updates.");
      }
    }
  }
});

/**
 * Starts background location tracking with configured intervals.
 * 
 * BATTERY VS RESOLUTION OPTIMIZATION EXPLANATION
 * 
 * Why is 30 seconds the chosen interval instead of continuous or longer times?
 * 
 * 1. Battery Longevity: Running GPS sensors continuously consumes excessive current (~80-150mA),
 *    draining a typical smartphone battery in 3-5 hours. A tourist with a dead phone faces extreme danger.
 *    Pinging every 30 seconds lets the mobile OS sleep the GPS chip between readings, extending battery to 18+ hours.
 * 2. Rescue Accuracy: If a tourist enters a Red Zone or presses the SOS panic button, we need recent coordinates.
 *    A 5-minute interval is too coarse (a tourist can walk 400 meters in 5 minutes). 30 seconds ensures the
 *    police dashboard shows their location within a maximum 40-meter radius, optimizing dispatch latency.
 */
export async function startBackgroundTracking() {
  try {
    const { status: foregroundStatus } = await Location.requestForegroundPermissionsAsync();
    if (foregroundStatus !== "granted") {
      console.warn("Foreground location permission denied.");
      return false;
    }

    const { status: backgroundStatus } = await Location.requestBackgroundPermissionsAsync();
    if (backgroundStatus !== "granted") {
      console.warn("Background location permission denied.");
      return false;
    }

    const isTaskRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_LOCATION_TASK);
    if (!isTaskRegistered) {
      await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: 30000,          // 30 Seconds interval
        distanceInterval: 10,         // Ping if they walk more than 10 meters
        foregroundService: {
          notificationTitle: "SafeQuest Safety Shield Active",
          notificationBody: "Transmitting coordinates to emergency services in real time.",
          notificationColor: "#3b82f6"
        }
      });
      console.log("[GPS-Service] Background location service activated successfully.");
    }
    return true;
  } catch (err) {
    console.error("[GPS-Service] Failed to start background tracking:", err);
    return false;
  }
}

export async function stopBackgroundTracking() {
  try {
    const isTaskRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_LOCATION_TASK);
    if (isTaskRegistered) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
      console.log("[GPS-Service] Background location service stopped.");
    }
  } catch (err) {
    console.error("[GPS-Service] Failed to stop background tracking:", err);
  }
}
