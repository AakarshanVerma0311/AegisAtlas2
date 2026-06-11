/**
 * SafeQuest Tourist App Root Entry
 * 
 * Sets up the mobile application shell:
 * 1. Checks AsyncStorage for pre-registered credentials. If missing, routes to RegisterScreen.
 * 2. Initializes the background location task manager (gpsService.js) on successful entry.
 * 3. Mounts a custom glassmorphic tab-navigator routing between the Map, QR scan, and XP/Badges screens.
 * 4. Manages the shared state for XP, Level, and Badge unlocks to reactively update the UI.
 */

import React, { useState, useEffect } from "react";
import { StyleSheet, View, SafeAreaView, Text, TouchableOpacity, StatusBar } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { startBackgroundTracking } from "./services/gpsService";

// Screen Components
import RegisterScreen from "./screens/RegisterScreen";
import MapScreen from "./screens/MapScreen";
import QRScreen from "./screens/QRScreen";
import XPBadgesScreen from "./screens/XPBadgesScreen";

export default function App() {
  const [touristId, setTouristId] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [currentTab, setCurrentTab] = useState("map"); // map, qr, xp
  
  // Gamification metrics synchronized from API pings
  const [xp, setXp] = useState(0);
  const [level, setLevel] = useState(1);
  const [unlockedBadges, setUnlockedBadges] = useState([]);

  useEffect(() => {
    const checkRegistration = async () => {
      try {
        const id = await AsyncStorage.getItem("touristId");
        if (id) {
          setTouristId(id);
          // Auto-start background GPS telemetry on load
          startBackgroundTracking();
        }
      } catch (err) {
        console.error("Auth check failed:", err);
      } finally {
        setCheckingAuth(false);
      }
    };
    checkRegistration();
  }, []);

  const handleRegisterSuccess = (id) => {
    setTouristId(id);
    startBackgroundTracking(); // Start background tracking immediately
  };

  // Sync state received from API telemetry responses
  const handleXpUpdate = (newXp, newLevel, newBadges) => {
    setXp(newXp);
    setLevel(newLevel);
    
    if (newBadges && newBadges.length > 0) {
      setUnlockedBadges((prev) => {
        const updated = [...prev];
        newBadges.forEach((b) => {
          if (!updated.includes(b)) updated.push(b);
        });
        return updated;
      });
    }
  };

  if (checkingAuth) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingText}>Initializing SafeQuest Shield...</Text>
      </View>
    );
  }

  // Route to registration form if tourist has no saved session credentials
  if (!touristId) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#080b11" }}>
        <StatusBar barStyle="light-content" />
        <RegisterScreen onRegisterSuccess={handleRegisterSuccess} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.appContainer}>
      <StatusBar barStyle="light-content" />
      
      {/* SCREEN CONTAINER PANEL */}
      <View style={styles.screenContainer}>
        {currentTab === "map" && <MapScreen onXpUpdate={handleXpUpdate} />}
        {currentTab === "qr" && <QRScreen />}
        {currentTab === "xp" && (
          <XPBadgesScreen xp={xp} level={level} unlockedBadges={unlockedBadges} />
        )}
      </View>

      {/* CUSTOM GLASSMORPHIC TAB BAR */}
      <View style={styles.tabBar}>
        <TouchableOpacity 
          style={[styles.tabButton, currentTab === "map" && styles.activeTab]}
          onPress={() => setCurrentTab("map")}
        >
          <Text style={[styles.tabIcon, currentTab === "map" && styles.activeTabIcon]}>🗺️</Text>
          <Text style={[styles.tabLabel, currentTab === "map" && styles.activeTabLabel]}>Map</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.tabButton, currentTab === "qr" && styles.activeTab]}
          onPress={() => setCurrentTab("qr")}
        >
          <Text style={[styles.tabIcon, currentTab === "qr" && styles.activeTabIcon]}>🛡️</Text>
          <Text style={[styles.tabLabel, currentTab === "qr" && styles.activeTabLabel]}>Clearance</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.tabButton, currentTab === "xp" && styles.activeTab]}
          onPress={() => setCurrentTab("xp")}
        >
          <Text style={[styles.tabIcon, currentTab === "xp" && styles.activeTabIcon]}>🏅</Text>
          <Text style={[styles.tabLabel, currentTab === "xp" && styles.activeTabLabel]}>Stats</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: "#080b11",
    alignItems: "center",
    justifyContent: "center"
  },
  loadingText: {
    color: "#3b82f6",
    fontWeight: "bold",
    fontSize: 16
  },
  appContainer: {
    flex: 1,
    backgroundColor: "#080b11"
  },
  screenContainer: {
    flex: 1
  },
  tabBar: {
    flexDirection: "row",
    height: 64,
    backgroundColor: "rgba(15, 23, 42, 0.95)",
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.08)",
    paddingBottom: 8,
    paddingTop: 8,
    justifyContent: "space-around"
  },
  tabButton: {
    alignItems: "center",
    justifyContent: "center",
    flex: 1,
    opacity: 0.5
  },
  activeTab: {
    opacity: 1
  },
  tabIcon: {
    fontSize: 18,
    marginBottom: 2
  },
  activeTabIcon: {
    transform: [{ scale: 1.1 }]
  },
  tabLabel: {
    fontSize: 10,
    color: "#94a3b8",
    fontWeight: "600"
  },
  activeTabLabel: {
    color: "#3b82f6",
    fontWeight: "bold"
  }
});
