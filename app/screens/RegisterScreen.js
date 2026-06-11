/**
 * SafeQuest Tourist Registration Screen
 * 
 * This screen displays a registration form for incoming tourists.
 * Upon submitting, it:
 * 1. POSTs profile information to the SafeQuest backend API (/api/register)
 * 2. Saves the returned unique 'touristId' and 'qrToken' into device non-volatile memory
 * 3. Navigates the tourist into the main application dashboard
 */

import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

// In React Native mobile environments, localhost refers to the emulator loopback.
// To support both simulators and physical devices, configure your server IP here.
const BACKEND_URL = "http://localhost:5000";

export default function RegisterScreen({ onRegisterSuccess }) {
  const [fullName, setFullName] = useState("");
  const [passportNumber, setPassportNumber] = useState("");
  const [nationality, setNationality] = useState("");
  const [emergencyContactName, setEmergencyContactName] = useState("");
  const [emergencyContactPhone, setEmergencyContactPhone] = useState("");
  const [hotelName, setHotelName] = useState("");
  const [checkoutDate, setCheckoutDate] = useState("");
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    // Basic Form validation
    if (
      !fullName ||
      !passportNumber ||
      !nationality ||
      !emergencyContactName ||
      !emergencyContactPhone ||
      !hotelName ||
      !checkoutDate
    ) {
      Alert.alert("Registration Failed", "Please fill in all profile details.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(`${BACKEND_URL}/api/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          passportNumber,
          nationality,
          emergencyContactName,
          emergencyContactPhone,
          hotelName,
          checkoutDate
        })
      });

      const data = await response.json();

      if (response.ok && data.success) {
        /**
         * PERSISTENCE EXPLANATION: AsyncStorage vs Component State
         * 
         * Why store in AsyncStorage instead of React Component State?
         * 1. React Component State is stored in RAM (volatile memory) tied to the mount lifecycle.
         *    If the user locks their phone, locks/kills the app, or the OS frees memory, RAM state is erased.
         *    Force-requiring tourists to fill this detailed form on every launch defeats safety app practicality.
         * 2. AsyncStorage writes to non-volatile device storage (SQLite/App sandbox storage).
         *    It persists indefinitely across reboots, device closures, and updates.
         * 3. Background Services (like our GPS Ping Service) run in headless tasks independent of the
         *    React navigation lifecycle. They cannot read UI State, but they CAN query AsyncStorage to
         *    retrieve the touristId needed for telemetry packets.
         */
        await AsyncStorage.setItem("touristId", data.touristId);
        await AsyncStorage.setItem("qrToken", data.qrToken);
        await AsyncStorage.setItem("fullName", fullName);
        await AsyncStorage.setItem("emergencyContactName", emergencyContactName);
        await AsyncStorage.setItem("emergencyContactPhone", emergencyContactPhone);
        await AsyncStorage.setItem("hotelName", hotelName);

        Alert.alert("Success", "Welcome to SafeQuest! Telemetry tracking is active.");
        onRegisterSuccess(data.touristId);
      } else {
        Alert.alert("Error", data.error || "Failed to register profile.");
      }
    } catch (error) {
      console.error(error);
      Alert.alert("Connection Error", "Could not connect to SafeQuest core server. Check your network.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Welcome to SafeQuest</Text>
      <Text style={styles.subtitle}>Register your tourist profile to activate safety tracking and earn rewards.</Text>

      <View style={styles.form}>
        <Text style={styles.label}>Full Name (as in Passport)</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. John Doe"
          placeholderTextColor="#64748b"
          value={fullName}
          onChangeText={setFullName}
        />

        <Text style={styles.label}>Passport Number</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Z1234567"
          placeholderTextColor="#64748b"
          value={passportNumber}
          onChangeText={setPassportNumber}
          autoCapitalize="characters"
        />

        <Text style={styles.label}>Nationality</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Canadian"
          placeholderTextColor="#64748b"
          value={nationality}
          onChangeText={setNationality}
        />

        <View style={styles.divider} />

        <Text style={styles.label}>Emergency Contact Name</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Jane Doe (Spouse)"
          placeholderTextColor="#64748b"
          value={emergencyContactName}
          onChangeText={setEmergencyContactName}
        />

        <Text style={styles.label}>Emergency Phone Number</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. +1 555-0199"
          placeholderTextColor="#64748b"
          keyboardType="phone-pad"
          value={emergencyContactPhone}
          onChangeText={setEmergencyContactPhone}
        />

        <View style={styles.divider} />

        <Text style={styles.label}>Hotel Name / Accommodation</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Hilton Downtown"
          placeholderTextColor="#64748b"
          value={hotelName}
          onChangeText={setHotelName}
        />

        <Text style={styles.label}>Expected Check-out Date</Text>
        <TextInput
          style={styles.input}
          placeholder="YYYY-MM-DD"
          placeholderTextColor="#64748b"
          value={checkoutDate}
          onChangeText={setCheckoutDate}
        />

        <TouchableOpacity style={styles.button} onPress={handleRegister} disabled={loading}>
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>Register & Activate Tracking</Text>
          )}
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 24,
    backgroundColor: "#080b11",
    flexGrow: 1,
    justifyContent: "center"
  },
  title: {
    fontSize: 28,
    fontWeight: "bold",
    color: "#fff",
    textAlign: "center",
    marginBottom: 8,
    fontFamily: "System"
  },
  subtitle: {
    fontSize: 14,
    color: "#94a3b8",
    textAlign: "center",
    marginBottom: 24,
    lineHeight: 20
  },
  form: {
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
    padding: 16
  },
  label: {
    fontSize: 12,
    fontWeight: "600",
    color: "#cbd5e1",
    marginBottom: 6,
    textTransform: "uppercase"
  },
  input: {
    backgroundColor: "rgba(0,0,0,0.3)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    borderRadius: 6,
    padding: 12,
    color: "#fff",
    fontSize: 15,
    marginBottom: 16
  },
  divider: {
    height: 1,
    backgroundColor: "rgba(255,255,255,0.08)",
    marginVertical: 12
  },
  button: {
    backgroundColor: "#3b82f6",
    borderRadius: 6,
    padding: 16,
    alignItems: "center",
    marginTop: 12
  },
  buttonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "bold"
  }
});
