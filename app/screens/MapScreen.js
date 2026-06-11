/**
 * SafeQuest Map & Telemetry Screen
 * 
 * Main screen of the tourist safety application.
 * Features:
 * 1. Interactive Vector Map of safety zones (loaded from zones.geojson)
 * 2. Visual indicator of the tourist's current location (pulsing blue dot)
 * 3. Daily mission cards at the bottom (fetched from /api/missions)
 * 4. Floating Emergency Panic SOS button
 * 5. Landmark Check-in panel to claim location bonuses
 * 6. GPS simulation buttons (to test geofence alert states inside simulators/browsers)
 */

import React, { useState, useEffect } from "react";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  Modal,
  Alert,
  Dimensions,
  ActivityIndicator
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

import MapView, { UrlTile, Marker } from 'react-native-maps';
import ZoneOverlay from '../components/ZoneOverlay';
import PlayerCharacter from '../components/PlayerCharacter';
import LandmarkMarker from '../components/LandmarkMarker';

import turfDistance from '@turf/distance';
import turfBooleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { point, polygon } from '@turf/helpers';

import zonesData from "../../shared/zones.geojson";
import constants from "../../shared/constants.json";
const { LANDMARKS } = constants;

const BACKEND_URL = "http://localhost:5000";

// Coordinate boundaries for SF vector rendering
const MIN_LNG = -122.455;
const MAX_LNG = -122.400;
const MIN_LAT = 37.745;
const MAX_LAT = 37.790;

export default function MapScreen({ onXpUpdate }) {
  const [touristId, setTouristId] = useState("");
  // Start the tourist inside the Green Zone (Civic Center region)
  const [currentLat, setCurrentLat] = useState(37.778);
  const [currentLng, setCurrentLng] = useState(-122.418);
  
  const [missions, setMissions] = useState([]);
  const [loadingMissions, setLoadingMissions] = useState(true);
  const [sosModalVisible, setSosModalVisible] = useState(false);
  const [checkinMessage, setCheckinMessage] = useState("");
  const [currentZone, setCurrentZone] = useState("green");
  const [checkingIn, setCheckingIn] = useState(false);
  const [isPinging, setIsPinging] = useState(false);
  const [lastPingedAt, setLastPingedAt] = useState(null);

  useEffect(() => {
    const init = async () => {
      const id = await AsyncStorage.getItem("touristId");
      if (id) setTouristId(id);
      fetchMissions();
    };
    init();
  }, []);

  // Called every time a new GPS ping arrives
  const checkZones = (lat, lng) => {
    const playerPoint = point([lng, lat]);  // Turf uses [lng, lat] order

    let insideAnyZone = false;
    for (const feature of zonesData.features) {
      const coords = feature.geometry.coordinates[0];
      const zonePolygon = polygon([coords]);
      const inside = turfBooleanPointInPolygon(playerPoint, zonePolygon);

      if (inside) {
        insideAnyZone = true;
        const risk = feature.properties.riskLevel || 'safe';
        
        // Map riskLevel to UI keys (safe, caution, restricted)
        let zoneKey = 'green';
        if (risk === 'restricted') zoneKey = 'red';
        else if (risk === 'caution') zoneKey = 'yellow';
        
        setCurrentZone(zoneKey);
        break;
      }
    }
    if (!insideAnyZone) {
      setCurrentZone('green');
    }
  };

  useEffect(() => {
    if (touristId) {
      checkZones(currentLat, currentLng);
    }
  }, [currentLat, currentLng, touristId]);

  // Fetch active daily challanges
  const fetchMissions = async () => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/missions`);
      const data = await response.json();
      setMissions(data);
    } catch (err) {
      console.warn("Could not retrieve missions from server:", err.message);
    } finally {
      setLoadingMissions(false);
    }
  };



  // Handle GPS Pinging (Simulated step ping)
  const sendPing = async (lat, lng) => {
    if (!touristId) return;
    try {
      const response = await fetch(`${BACKEND_URL}/api/ping`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          touristId,
          lat,
          lng,
          timestamp: Date.now()
        })
      });
      const data = await response.json();
      if (response.ok && data.success) {
        setCurrentZone(data.currentZone);
        if (data.xpGained > 0) {
          onXpUpdate(data.currentXp, data.currentLevel, data.newBadges);
        }
      }
    } catch (err) {
      console.log("[Ping-Failed] Core server offline or coordinate telemetry unreached.");
    }
  };

  // Handle Manual Location Share
  const handleShareLocation = async () => {
    if (!touristId || isPinging) return;
    setIsPinging(true);
    await sendPing(currentLat, currentLng);
    setLastPingedAt(new Date());
    setIsPinging(false);
  };

  // Handle Manual GPS Simulation Movement (allows checking red/yellow zones)
  const moveGPS = (direction) => {
    const step = 0.003; // Latitude/Longitude degree change
    if (direction === "north") setCurrentLat((l) => l + step);
    if (direction === "south") setCurrentLat((l) => l - step);
    if (direction === "east") setCurrentLng((l) => l + step);
    if (direction === "west") setCurrentLng((l) => l - step);
  };

  // 6. SOS Panic Button Handler
  const handleSOSPanic = async () => {
    if (!touristId) return;
    try {
      const response = await fetch(`${BACKEND_URL}/api/panic`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          touristId,
          lat: currentLat,
          lng: currentLng
        })
      });
      if (response.ok) {
        setSosModalVisible(true);
      }
    } catch (err) {
      Alert.alert("SOS Dispatch Failed", "Network unavailable. Please dial emergency services directly.");
    }
  };

  // 7. Check-in Flow Handler
  const handleCheckin = async (landmark) => {
    if (!touristId) return;
    setCheckingIn(true);
    try {
      const response = await fetch(`${BACKEND_URL}/api/checkin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          touristId,
          landmarkId: landmark.id,
          lat: currentLat,
          lng: currentLng
        })
      });
      const data = await response.json();
      if (response.ok && data.success) {
        Alert.alert(
          "Check-in Complete!",
          `Successfully checked in at ${data.landmarkName}.\nEarned +${data.xpGained} XP!`
        );
        onXpUpdate(data.currentXp, data.currentLevel, data.newBadges);
      } else {
        Alert.alert("Check-in Error", data.error || "Cannot check in here.");
      }
    } catch (err) {
      Alert.alert("Network Error", "Could not submit check-in to server.");
    } finally {
      setCheckingIn(false);
    }
  };

  const mapWidth = Dimensions.get("window").width - 32;
  const mapHeight = 320;



  return (
    <View style={styles.container}>
      
      {/* HEADER SECTION */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Safety Navigation Map</Text>
        
        {/* Geofence Status pill */}
        <View style={[
          styles.zonePill,
          { backgroundColor: 
              currentZone === "red" ? "#ef4444" : 
              currentZone === "yellow" ? "#f59e0b" : "#10b981" 
          }
        ]}>
          <Text style={styles.zonePillText}>
            {currentZone === "red" ? "⚠️ RESTRICTED ZONE" :
             currentZone === "yellow" ? "🚧 CAUTION AREA" : "🛡️ SAFE ZONE"}
          </Text>
        </View>
      </View>

      {/* VECTOR MAP AREA */}
      <View style={styles.mapCard}>
        <MapView
          style={{ width: mapWidth, height: mapHeight }}
          initialRegion={{
            latitude: 37.778,
            longitude: -122.418,
            latitudeDelta: 0.05,
            longitudeDelta: 0.05,
          }}
          mapType="none"
          showsUserLocation={false}
        >
          {/* OSM Tile Server Option B - CartoDB Positron */}
          <UrlTile
            urlTemplate="https://cartodb-basemaps-a.global.ssl.fastly.net/light_all/{z}/{x}/{y}.png"
            maximumZ={19}
            flipY={false}
          />

          {/* Safety Zone Polygons */}
          <ZoneOverlay features={zonesData.features} />

          {/* Landmark markers */}
          {LANDMARKS.map(lm => (
            <Marker
              key={lm.id}
              coordinate={{ latitude: lm.coords.lat, longitude: lm.coords.lng }}
              anchor={{ x: 0.5, y: 1.0 }}
            >
              <LandmarkMarker name={lm.name} />
            </Marker>
          ))}

          {/* Player character */}
          <Marker
            coordinate={{ latitude: currentLat, longitude: currentLng }}
            anchor={{ x: 0.5, y: 0.5 }}
          >
            <PlayerCharacter status={currentZone} />
          </Marker>
        </MapView>

        {/* GPS Simulation Panel overlay */}
        <View style={styles.controllerPanel}>
          <Text style={styles.panelTitle}>GPS Sim Controller</Text>
          <View style={styles.arrowGrid}>
            <View style={{ width: 40 }} />
            <TouchableOpacity style={styles.arrowButton} onPress={() => moveGPS("north")}>
              <Text style={styles.arrowText}>▲</Text>
            </TouchableOpacity>
            <View style={{ width: 40 }} />

            <TouchableOpacity style={styles.arrowButton} onPress={() => moveGPS("west")}>
              <Text style={styles.arrowText}>◀</Text>
            </TouchableOpacity>
            <View style={styles.arrowButtonCenter}>
              <Text style={{ fontSize: 9, color: "#94a3b8", fontWeight: "bold" }}>SF</Text>
            </View>
            <TouchableOpacity style={styles.arrowButton} onPress={() => moveGPS("east")}>
              <Text style={styles.arrowText}>▶</Text>
            </TouchableOpacity>

            <View style={{ width: 40 }} />
            <TouchableOpacity style={styles.arrowButton} onPress={() => moveGPS("south")}>
              <Text style={styles.arrowText}>▼</Text>
            </TouchableOpacity>
            <View style={{ width: 40 }} />
          </View>
        </View>

        {/* SOS Panic Button */}
        <TouchableOpacity style={styles.sosButton} onPress={handleSOSPanic}>
          <Text style={styles.sosButtonText}>SOS</Text>
        </TouchableOpacity>
      </View>

      {/* Manual Location Share Button */}
      <View style={styles.shareLocationBar}>
        <TouchableOpacity
          style={[styles.shareButton, isPinging && styles.shareButtonDisabled]}
          onPress={handleShareLocation}
          disabled={isPinging || !touristId}
        >
          <Text style={styles.shareButtonText}>
            {isPinging ? "📡  Sending..." : "📍  Share My Location"}
          </Text>
        </TouchableOpacity>
        {lastPingedAt && !isPinging && (
          <Text style={styles.lastSentText}>
            Last sent: {lastPingedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
          </Text>
        )}
      </View>

      {/* QUICK CHECK-IN TRIGGERS */}
      <View style={styles.checkinSection}>
        <Text style={styles.sectionTitle}>Nearest Landmark Check-In</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {LANDMARKS.map((l) => (
            <TouchableOpacity 
              key={l.id} 
              style={styles.landmarkCard} 
              onPress={() => handleCheckin(l)}
              disabled={checkingIn}
            >
              <Text style={styles.landmarkName}>{l.name}</Text>
              <Text style={styles.landmarkZone}>{l.zone.toUpperCase()} ZONE</Text>
              <Text style={styles.checkinAction}>TAP TO SECURE (+20 XP)</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* DAILY CHALLENGES / MISSION LIST */}
      <View style={styles.missionSection}>
        <Text style={styles.sectionTitle}>Daily Safety Missions</Text>
        {loadingMissions ? (
          <ActivityIndicator color="#3b82f6" />
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
            {missions.map((m) => (
              <View key={m.id} style={styles.missionCard}>
                <Text style={styles.missionTitle}>Challenge: {m.title}</Text>
                <Text style={styles.missionDesc}>{m.desc}</Text>
                <View style={styles.rewardPill}>
                  <Text style={styles.rewardText}>🏅 +{m.xpReward} XP challenged</Text>
                </View>
              </View>
            ))}
          </ScrollView>
        )}
      </View>

      {/* 6. SOS Confirmation Modal */}
      {/**
       * ESCALATION CHAIN AND AI EXPLANATION
       * 
       * When SOS is pressed:
       * 1. App sends POST to /api/panic with coordinates.
       * 2. Backend instantly flags status as 'panic' and registers critical security alarm.
       * 3. Socket broadcast signals authority dashboard, pulsing the tourist's marker.
       * 4. Police dispatch rescue responders. If contact fails, authorities file E-FIR to initiate search protocol.
       * 5. Check-ins are crucial: if a tourist misses sequential check-ins, the AI engine raises inactivity flags.
       */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={sosModalVisible}
        onRequestClose={() => setSosModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>🚨 SOS Alert Dispatch</Text>
            <Text style={styles.modalDesc}>
              Emergency signal sent to Law Enforcement Command. GPS tracking locked at {currentLat.toFixed(5)}, {currentLng.toFixed(5)}.
            </Text>
            <Text style={styles.modalInstruction}>Help is on the way. Remain in a visible, populated area if safe.</Text>
            
            <TouchableOpacity 
              style={styles.modalButton} 
              onPress={() => setSosModalVisible(false)}
            >
              <Text style={styles.modalButtonText}>Acknowledge</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#080b11",
    padding: 16
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
    marginTop: 8
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#fff"
  },
  zonePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12
  },
  zonePillText: {
    color: "#fff",
    fontSize: 9,
    fontWeight: "800"
  },
  mapCard: {
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
    position: "relative",
    overflow: "hidden"
  },
  svg: {
    backgroundColor: "#0b0f19"
  },
  controllerPanel: {
    position: "absolute",
    bottom: 8,
    left: 8,
    backgroundColor: "rgba(8,11,17,0.9)",
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)"
  },
  panelTitle: {
    color: "#94a3b8",
    fontSize: 8,
    fontWeight: "700",
    textTransform: "uppercase",
    textAlign: "center",
    marginBottom: 4
  },
  arrowGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    width: 120,
    justifyContent: "center"
  },
  arrowButton: {
    width: 34,
    height: 28,
    backgroundColor: "rgba(255,255,255,0.06)",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 4,
    margin: 2
  },
  arrowButtonCenter: {
    width: 34,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    margin: 2
  },
  arrowText: {
    color: "#3b82f6",
    fontSize: 12,
    fontWeight: "bold"
  },
  sosButton: {
    position: "absolute",
    bottom: 12,
    right: 12,
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#ef4444",
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowColor: "#ef4444",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    borderWidth: 2,
    borderColor: "#f8fafc"
  },
  sosButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 14
  },
  checkinSection: {
    marginTop: 14
  },
  sectionTitle: {
    color: "#94a3b8",
    fontSize: 11,
    fontWeight: "bold",
    textTransform: "uppercase",
    marginBottom: 8,
    letterSpacing: 0.5
  },
  landmarkCard: {
    backgroundColor: "rgba(255, 255, 255, 0.03)",
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
    width: 150
  },
  landmarkName: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "bold"
  },
  landmarkZone: {
    color: "#94a3b8",
    fontSize: 8,
    marginVertical: 2
  },
  checkinAction: {
    color: "#10b981",
    fontSize: 9,
    fontWeight: "700"
  },
  missionSection: {
    marginTop: 14
  },
  missionCard: {
    backgroundColor: "rgba(59, 130, 246, 0.05)",
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(59,130,246,0.15)",
    width: 220
  },
  missionTitle: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "bold",
    marginBottom: 2
  },
  missionDesc: {
    color: "#cbd5e1",
    fontSize: 10,
    lineHeight: 13,
    marginBottom: 6
  },
  rewardPill: {
    backgroundColor: "rgba(245, 158, 11, 0.15)",
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4
  },
  rewardText: {
    color: "#f59e0b",
    fontSize: 8,
    fontWeight: "bold"
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(8,11,17,0.85)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24
  },
  modalContent: {
    backgroundColor: "#0f172a",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.3)",
    padding: 24,
    alignItems: "center",
    shadowColor: "#ef4444",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 24,
    width: "100%"
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#ef4444",
    marginBottom: 12
  },
  modalDesc: {
    color: "#fff",
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 8
  },
  modalInstruction: {
    color: "#94a3b8",
    fontSize: 12,
    textAlign: "center",
    marginBottom: 20
  },
  modalButton: {
    backgroundColor: "#ef4444",
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 6
  },
  modalButtonText: {
    color: "#fff",
    fontWeight: "bold",
    fontSize: 14
  },
  shareLocationBar: {
    marginTop: 12,
    alignItems: "center",
    gap: 6
  },
  shareButton: {
    width: "100%",
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: "#1d4ed8",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(96,165,250,0.3)",
    shadowColor: "#3b82f6",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4
  },
  shareButtonDisabled: {
    backgroundColor: "rgba(29,78,216,0.4)",
    borderColor: "rgba(96,165,250,0.1)"
  },
  shareButtonText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 14,
    letterSpacing: 0.3
  },
  lastSentText: {
    color: "#475569",
    fontSize: 10,
    marginTop: 2
  }
});
