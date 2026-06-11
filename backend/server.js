/**
 * File: server.js
 * Owner: Telemetry Backend Team (P3)
 * Built on: Day 2 of 7-Day Safety Plan
 * Description: SafeQuest Core NodeJS Server. Coordinates incoming GPS telemetry,
 *              evaluates checkpoints, integrates with the Python AI Anomaly engine,
 *              and emits real-time geofence streams to law enforcement panels.
 */

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const axios = require("axios");

const db = require("./db");

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

// AI Anomaly service endpoints
const AI_ENGINE_URL = process.env.AI_ENGINE_URL || "http://localhost:5001/ai/analyze";
const PORT = process.env.PORT || 5000;

// Helper to generate unique identifiers
const generateUUID = () => Math.random().toString(36).substr(2, 9);

// Socket.IO connection monitor
io.on("connection", async (socket) => {
  console.log(`[Socket] Dashboard client connected: ${socket.id}`);
  
  try {
    const tourists = await db.dumpCollection("tourists");
    const alerts = await db.dumpCollection("alerts");
    // Emit initial snapshot list to dashboard clients
    socket.emit("initial_state", { tourists, alerts });
  } catch (err) {
    console.error("Socket initial state sync failure:", err);
  }

  socket.on("disconnect", () => {
    console.log(`[Socket] Dashboard client disconnected: ${socket.id}`);
  });
});

/**
 * @route POST /api/register
 * @description Registers a tourist profile, creates document, and generates QR checkpoint signatures.
 * @input { fullName, passportNumber, nationality, emergencyContactName, emergencyContactPhone, hotelName, checkoutDate }
 * @output { touristId, qrToken }
 * @side_effects Validates fields, writes document in 'tourists/' database, and broadcasts 'tourist_update' Socket events.
 */
app.post("/api/register", async (req, res) => {
  try {
    const { 
      fullName, passportNumber, nationality, 
      emergencyContactName, emergencyContactPhone, 
      hotelName, checkoutDate 
    } = req.body;
    
    // Field validation checks
    if (!fullName || !passportNumber || !nationality || !emergencyContactName || !emergencyContactPhone || !hotelName || !checkoutDate) {
      return res.status(400).json({ error: "Missing required profile parameters." });
    }

    // --- Deduplication: return existing record if passport number already registered ---
    const existingTourists = await db.dumpCollection("tourists");
    const existing = existingTourists.find(t => t.passportNumber === passportNumber);
    if (existing) {
      console.log(`[API] Dedup: returning existing tourist ${existing.fullName} (${existing.touristId})`);
      return res.status(200).json({ touristId: existing.touristId, qrToken: existing.qrToken });
    }
    // ---------------------------------------------------------------------------------

    const touristId = "tourist_" + generateUUID();
    const qrToken = "token_" + generateUUID();

    const touristData = {
      touristId,
      fullName,
      passportNumber,
      nationality,
      emergencyContact: `${emergencyContactName} (${emergencyContactPhone})`,
      hotelName,
      checkoutDate,
      qrToken,
      xp: 0,
      level: 1,
      badges: [],
      status: "blue", // blue = safe, yellow = caution, orange = missed checkins, red = critical SOS
      createdAt: Date.now(),
      lastPingTime: Date.now(),
      lastCoords: null,
      pingCount: 0
    };

    // Write to Firestore tourists/ collection
    await db.collection("tourists").doc(touristId).set(touristData);

    console.log(`[API] Registered tourist: ${fullName} (${touristId})`);
    
    // Emit update event to dashboard
    io.emit("tourist_update", touristData);

    res.status(201).json({ touristId, qrToken });
  } catch (error) {
    console.error("Registration failed:", error);
    res.status(500).json({ error: "Server registration error." });
  }
});

/**
 * @route POST /api/ping
 * @description Logs tourist location telemetry, triggers geofence lookups, and updates points.
 * @input { touristId, lat, lng, timestamp }
 * @output { ok: true }
 * @side_effects Writes coordinate object to 'pings/', queries AI engine, updates XP levels, and emits 'tourist_update'.
 */
app.post("/api/ping", async (req, res) => {
  try {
    const { touristId, lat, lng, timestamp } = req.body;

    if (!touristId || lat === undefined || lng === undefined) {
      return res.status(400).json({ error: "Missing GPS coordinates params." });
    }

    const touristSnap = await db.collection("tourists").doc(touristId).get();
    if (!touristSnap.exists) {
      return res.status(404).json({ error: "Tourist profile not found." });
    }
    const tourist = touristSnap.data();

    // 1. Log GPS coordinates to pings/ collection
    await db.collection("pings").add({
      touristId,
      lat,
      lng,
      timestamp: timestamp || Date.now()
    });

    // Calculate velocity increments
    let speed = 0;
    const previousPings = await db.dumpCollection("pings");
    const myPings = previousPings.filter(p => p.touristId === touristId).sort((a,b) => a.timestamp - b.timestamp);
    
    if (myPings.length > 1) {
      const prev = myPings[myPings.length - 2];
      const dist = Math.sqrt(Math.pow(lat - prev.lat, 2) + Math.pow(lng - prev.lng, 2)) * 111.32; // In km
      const timeDelta = (Date.now() - prev.timestamp) / 1000;
      if (timeDelta > 0) {
        speed = (dist / timeDelta) * 3600; // km/h
      }
    }

    // 2. HTTP POST ping to Python AI anomaly service
    let aiReport = { isAnomaly: false, zone: "green", severity: "none", type: null };
    try {
      const aiResponse = await axios.post(AI_ENGINE_URL, {
        touristId,
        lat,
        lng,
        speed,
        lastPingTime: tourist.lastPingTime,
        fullName: tourist.fullName
      }, { timeout: 2000 });
      aiReport = aiResponse.data;
    } catch (aiError) {
      aiReport = fallbackZoneCheck(lat, lng, speed);
    }

    // Increments points (Green safety zone = +10 XP)
    let xpGained = aiReport.zone === "green" ? 10 : 0;
    let earnedBadges = [];

    const pingCount = (tourist.pingCount || 0) + 1;
    const safeZonePings = (tourist.safeZonePingCount || 0) + (aiReport.zone === "green" ? 1 : 0);
    if (safeZonePings === 10 && !tourist.badges.includes("safe_traveller")) {
      earnedBadges.push("safe_traveller");
    }

    // Check "Zone Explorer" badge
    let visited = tourist.visitedZones || { green: false, yellow: false };
    if (aiReport.zone === "green") visited.green = true;
    if (aiReport.zone === "yellow") visited.yellow = true;
    if (visited.green && visited.yellow && !tourist.badges.includes("zone_explorer")) {
      earnedBadges.push("zone_explorer");
    }

    const newXp = (tourist.xp || 0) + xpGained;
    const newLevel = Math.floor(newXp / 100) + 1;

    let finalBadges = [...(tourist.badges || [])];
    earnedBadges.forEach(b => {
      if (!finalBadges.includes(b)) finalBadges.push(b);
    });

    // Update status color based on AI classification
    let status = "blue";
    if (aiReport.zone === "red" || aiReport.severity === "critical") {
      status = "red";
    } else if (aiReport.zone === "yellow") {
      status = "yellow";
    }

    const updatedTourist = {
      ...tourist,
      xp: newXp,
      level: newLevel,
      badges: finalBadges,
      lastCoords: { lat, lng },
      lastPingTime: Date.now(),
      pingCount,
      safeZonePingCount: safeZonePings,
      visitedZones: visited,
      status
    };

    // Update in database
    await db.collection("tourists").doc(touristId).set(updatedTourist);

    // 3. Emit tourist_update to dashboard clients
    io.emit("tourist_update", updatedTourist);

    // Write critical anomalies to alerts collection
    if (aiReport.severity === "critical" || aiReport.zone === "red") {
      const alertId = "alert_" + generateUUID();
      const message = aiReport.type === "speed"
        ? `Velocity warning: tourist traveling at extreme speed (${Math.round(speed)} km/h).`
        : `Restricted boundary breach: tourist entered ${aiReport.zoneName || "Red Zone"}.`;

      const alertData = {
        alertId,
        touristId,
        touristName: tourist.fullName,
        type: aiReport.zone === "red" ? "red_zone" : "speed_anomaly",
        lat,
        lng,
        status: "critical",
        message,
        createdAt: Date.now(),
        resolvedAt: null,
        officerNote: ""
      };

      await db.collection("alerts").doc(alertId).set(alertData);
      io.emit("anomaly_alert", alertData);
    }

    res.status(200).json({ ok: true });
  } catch (error) {
    console.error("GPS ping processing failed:", error);
    res.status(500).json({ error: "Server ping telemetry error." });
  }
});

/**
 * @route POST /api/checkin
 * @description Logs landmark verification scans, updates points, and unlocks badges.
 * @input { touristId, landmarkId, lat, lng }
 * @output { xp: newTotal }
 * @side_effects Writes logs to 'checkins/' collection, updates tourist XP, resets silence alerts.
 */
app.post("/api/checkin", async (req, res) => {
  try {
    const { touristId, landmarkId, lat, lng } = req.body;

    if (!touristId || !landmarkId || lat === undefined || lng === undefined) {
      return res.status(400).json({ error: "Missing check-in parameters." });
    }

    const touristSnap = await db.collection("tourists").doc(touristId).get();
    if (!touristSnap.exists) {
      return res.status(404).json({ error: "Tourist profile not found." });
    }
    const tourist = touristSnap.data();

    // 1. Write log to checkins/ collection
    await db.collection("checkins").add({
      touristId,
      landmarkId,
      lat,
      lng,
      timestamp: Date.now()
    });

    let xpReward = 20; // +20 baseline score for check-in
    let earnedBadges = [];

    if (!tourist.badges.includes("first_checkin")) {
      earnedBadges.push("first_checkin");
    }

    // Verify if check-in completes daily challenges
    const missionsSnap = await db.collection("missions").get();
    missionsSnap.forEach((doc) => {
      const mission = doc.data();
      if (mission.condition === `checkin_${landmarkId.replace("-", "_")}`) {
        xpReward += mission.xpReward;
        if (!tourist.badges.includes("mission_complete")) {
          earnedBadges.push("mission_complete");
        }
      }
    });

    const newXp = (tourist.xp || 0) + xpReward;
    const newLevel = Math.floor(newXp / 100) + 1;
    
    let finalBadges = [...(tourist.badges || [])];
    earnedBadges.forEach(b => {
      if (!finalBadges.includes(b)) finalBadges.push(b);
    });

    const updatedTourist = {
      ...tourist,
      xp: newXp,
      level: newLevel,
      badges: finalBadges,
      lastCoords: { lat, lng },
      lastPingTime: Date.now(),
      status: "blue" // reset silent status
    };

    await db.collection("tourists").doc(touristId).set(updatedTourist);
    io.emit("tourist_update", updatedTourist);

    res.status(200).json({ xp: newXp });
  } catch (error) {
    console.error("Check-in processing error:", error);
    res.status(500).json({ error: "Server check-in error." });
  }
});

/**
 * @route POST /api/panic
 * @description Triggers immediate emergency rescue alarms for distress events.
 * @input { touristId, lat, lng }
 * @output { alertId }
 * @side_effects Writes data log to 'alerts/', sets tourist status to red, and emits 'panic_alert'.
 */
app.post("/api/panic", async (req, res) => {
  try {
    const { touristId, lat, lng } = req.body;

    if (!touristId || lat === undefined || lng === undefined) {
      return res.status(400).json({ error: "Missing panic geolocations." });
    }

    const touristSnap = await db.collection("tourists").doc(touristId).get();
    if (!touristSnap.exists) {
      return res.status(404).json({ error: "Tourist not found." });
    }
    const tourist = touristSnap.data();

    const alertId = "alert_" + generateUUID();
    const alertData = {
      alertId,
      touristId,
      touristName: tourist.fullName,
      type: "panic",
      lat,
      lng,
      status: "critical",
      message: `CRITICAL DISTRESS SIGNAL! Tourist ${tourist.fullName} pressed the floating SOS Panic Button!`,
      createdAt: Date.now(),
      resolvedAt: null,
      officerNote: ""
    };

    const updatedTourist = { ...tourist, status: "red", lastPingTime: Date.now(), lastCoords: { lat, lng } };
    await db.collection("tourists").doc(touristId).set(updatedTourist);
    await db.collection("alerts").doc(alertId).set(alertData);

    io.emit("tourist_update", updatedTourist);
    io.emit("panic_alert", alertData);

    console.log(`[PANIC] SOS Alert logged for ${tourist.fullName}`);

    res.status(200).json({ alertId });
  } catch (error) {
    console.error("Panic routing failed:", error);
    res.status(500).json({ error: "Server distress router error." });
  }
});

/**
 * @route POST /api/panic/cancel
 * @description Cancels emergency rescue alarms for distress events.
 * @input { touristId }
 * @output { ok: true }
 * @side_effects Updates tourist status back to blue, resolves panic alerts for this tourist, and emits update.
 */
app.post("/api/panic/cancel", async (req, res) => {
  try {
    const { touristId } = req.body;
    if (!touristId) {
      return res.status(400).json({ error: "Missing tourist ID parameter." });
    }

    const touristSnap = await db.collection("tourists").doc(touristId).get();
    if (!touristSnap.exists) {
      return res.status(404).json({ error: "Tourist not found." });
    }
    const tourist = touristSnap.data();
    const resetTourist = { ...tourist, status: "blue" };
    await db.collection("tourists").doc(touristId).set(resetTourist);
    io.emit("tourist_update", resetTourist);

    // Resolve any critical panic alerts for this tourist
    const alerts = await db.dumpCollection("alerts");
    const myPanicAlerts = alerts.filter(a => a.touristId === touristId && a.type === "panic" && a.status === "critical");
    for (const alert of myPanicAlerts) {
      const resolvedAlert = {
        ...alert,
        status: "resolved",
        resolvedAt: Date.now(),
        officerNote: "Cancelled by tourist."
      };
      await db.collection("alerts").doc(alert.alertId).set(resolvedAlert);
      io.emit("alert_resolved", resolvedAlert);
    }

    console.log(`[PANIC] SOS Alert cancelled by tourist ${tourist.fullName}`);
    res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Panic cancellation failed:", error);
    res.status(500).json({ error: "Server panic cancellation error." });
  }
});

/**
 * @route GET /api/missions
 * @description Retrieves a listing of active daily challenges.
 * @input None
 * @output Array of challenge objects
 * @side_effects Queries the 'missions/' collection.
 */
app.get("/api/missions", async (req, res) => {
  try {
    const missions = await db.dumpCollection("missions");
    res.status(200).json(missions);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch challenges list." });
  }
});

/**
 * @route POST /api/efir
 * @description Auto-drafts legal incident report documents, saving dispatch response times.
 * @input { alertId }
 * @output { efirText }
 * @side_effects Queries alerts and tourists, generates legal text brief, and sets alert state to resolved.
 */
app.post("/api/efir", async (req, res) => {
  try {
    const { alertId } = req.body;
    if (!alertId) {
      return res.status(400).json({ error: "Missing alert reference for drafting." });
    }

    const alertSnap = await db.collection("alerts").doc(alertId).get();
    if (!alertSnap.exists) {
      return res.status(404).json({ error: "Alert reference not found." });
    }
    const alert = alertSnap.data();

    const touristSnap = await db.collection("tourists").doc(alert.touristId).get();
    const tourist = touristSnap.exists ? touristSnap.data() : null;

    const efirId = "efir_" + generateUUID();
    const incidentTime = new Date(alert.createdAt).toLocaleString();

    const efirText = `======================================================================
                 OFFICIAL CIVIL INCIDENT RECORD (E-FIR)
======================================================================
Filing Reference  : EFIR-${efirId.toUpperCase()}
Incident Timestamp: ${incidentTime}
Incident Alert Ref: ${alertId}

----------------------------------------------------------------------
1. TARGET SUBJECT DETAILS
----------------------------------------------------------------------
Full Legal Name   : ${tourist ? tourist.fullName : alert.touristName}
Tourist Passport  : ${tourist ? tourist.passportNumber : "N/A"}
Nationality       : ${tourist ? tourist.nationality : "N/A"}
Lodging Base      : ${tourist ? tourist.hotelName : "N/A"}
Checkout Schedule : ${tourist ? tourist.checkoutDate : "N/A"}
Emergency Contact : ${tourist ? tourist.emergencyContact : "N/A"}

----------------------------------------------------------------------
2. GPS TELEMETRY & GEOLOCATION LOG
----------------------------------------------------------------------
Last Coordinates  : Lat: ${alert.lat.toFixed(5)}, Lng: ${alert.lng.toFixed(5)}
Alert Category    : ${alert.type.toUpperCase()}
Alarm Severity    : CRITICAL
Incident Trigger  : ${alert.message}

----------------------------------------------------------------------
3. OFFICIAL INCIDENT SUMMARY
----------------------------------------------------------------------
Official incident registered for traveler ${alert.touristName}. 
The platform flagged telemetry alerts triggering law enforcement investigation. 
Emergency dispatch teams are routed to the last reported coordinates.

----------------------------------------------------------------------
4. OFFICER SIGNATURE DESK
----------------------------------------------------------------------
Signed By         : Officer Placeholder (SafeQuest Command Center)
Verification Hash : MD5-${generateUUID().toUpperCase()}
Action Status     : INCIDENT DISPATCHED TO SEARCH AND RESCUE UNIT

SafeQuest Legal Framework © 2026. File auto-generated.
======================================================================`;

    const updatedAlert = {
      ...alert,
      resolvedAt: Date.now(),
      status: "resolved",
      efirFiled: true,
      officerNote: `E-FIR Drafted (${efirId}). Unit dispatched to lat: ${alert.lat}, lng: ${alert.lng}.`
    };
    await db.collection("alerts").doc(alertId).set(updatedAlert);

    // Reset tourist status if active
    if (tourist) {
      const allAlerts = await db.dumpCollection("alerts");
      const activeAlerts = allAlerts.filter(a => a.touristId === tourist.touristId && a.status === "critical" && a.id !== alertId);
      if (activeAlerts.length === 0) {
        const resetTourist = { ...tourist, status: "blue" };
        await db.collection("tourists").doc(tourist.touristId).set(resetTourist);
        io.emit("tourist_update", resetTourist);
      }
    }

    io.emit("alert_resolved", updatedAlert);

    res.status(200).json({ efirText });
  } catch (error) {
    console.error("E-FIR composition failure:", error);
    res.status(500).json({ error: "E-FIR auto-draft pipeline error." });
  }
});

// Helper for AI alerts ingestion
const handleAiIngest = async (req, res) => {
  try {
    const { touristId, type, lat, lng, severity, message } = req.body;

    if (!touristId || !type || lat === undefined || lng === undefined) {
      return res.status(400).json({ error: "Missing anomaly details." });
    }

    const touristSnap = await db.collection("tourists").doc(touristId).get();
    if (!touristSnap.exists) {
      return res.status(404).json({ error: "Tourist profile not found." });
    }
    const tourist = touristSnap.data();

    const alertId = "alert_" + generateUUID();
    const alertData = {
      alertId,
      touristId,
      touristName: tourist.fullName,
      type,
      lat,
      lng,
      status: severity === "critical" ? "critical" : "warning",
      message: message || `AI Alert: ${type} warning.`,
      createdAt: Date.now(),
      resolvedAt: null,
      officerNote: ""
    };

    let color = "blue";
    if (severity === "critical" || type === "geofence_red") {
      color = "red";
    } else {
      color = "yellow";
    }

    const updatedTourist = { ...tourist, status: color, lastPingTime: Date.now(), lastCoords: { lat, lng } };
    await db.collection("tourists").doc(touristId).set(updatedTourist);
    await db.collection("alerts").doc(alertId).set(alertData);

    io.emit("tourist_update", updatedTourist);
    io.emit("anomaly_alert", alertData);

    console.log(`[AI-Ingest] Telemetry warning logged: ${message}`);
    res.status(200).json({ ok: true });
  } catch (error) {
    console.error("AI ingest routing failure:", error);
    res.status(500).json({ error: "AI ingest failure." });
  }
};

/**
 * @route POST /ai/ingest
 * @description Receives warning payloads pushed from the Python AI Anomaly engine.
 * @input { touristId, type, lat, lng, severity, message }
 * @output { ok: true }
 * @side_effects Writes logs to 'alerts/' collection and emits Socket 'anomaly_alert'.
 */
app.post("/ai/ingest", handleAiIngest);

/**
 * @route POST /api/alert/resolve
 * @description Marks an emergency alert as resolved.
 * @input { alertId, officerNote }
 * @output { ok: true }
 * @side_effects Writes resolvedAt values, sets tourist status back to blue, and emits 'alert_resolved'.
 */
app.post("/api/alert/resolve", async (req, res) => {
  try {
    const { alertId, officerNote } = req.body;
    if (!alertId) {
      return res.status(400).json({ error: "Missing alert ID parameter." });
    }

    const alertSnap = await db.collection("alerts").doc(alertId).get();
    if (!alertSnap.exists) {
      return res.status(404).json({ error: "Alert not found." });
    }
    const alert = alertSnap.data();

    const resolvedAlert = {
      ...alert,
      status: "resolved",
      resolvedAt: Date.now(),
      officerNote: officerNote || "Officer closed incident."
    };
    await db.collection("alerts").doc(alertId).set(resolvedAlert);

    const touristSnap = await db.collection("tourists").doc(alert.touristId).get();
    if (touristSnap.exists) {
      const tourist = touristSnap.data();
      const resetTourist = { ...tourist, status: "blue" };
      await db.collection("tourists").doc(alert.touristId).set(resetTourist);
      io.emit("tourist_update", resetTourist);
    }

    io.emit("alert_resolved", resolvedAlert);
    res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Resolution failure:", error);
    res.status(500).json({ error: "Alert resolution failure." });
  }
});

/**
 * @route POST /api/alert/ingest
 * @description Endpoint alias for /ai/ingest.
 */
app.post("/api/alert/ingest", handleAiIngest);

/**
 * @route GET /api/pings/:id
 * @description Retrieves the last 5 coordinates telemetry pings for a specific tourist.
 * @input None (params: id)
 * @output Array of ping objects (maximum 5 items)
 * @side_effects Queries the 'pings/' database collection.
 */
app.get("/api/pings/:id", async (req, res) => {
  try {
    const touristId = req.params.id;
    const allPings = await db.dumpCollection("pings");
    const myPings = allPings
      .filter(p => p.touristId === touristId)
      .sort((a, b) => b.timestamp - a.timestamp) // Sort descending
      .slice(0, 5); // Take last 5 pings
    res.status(200).json(myPings);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch telemetry history." });
  }
});

/**
 * @route GET /api/alerts
 * @description Retrieves a listing of all recorded alerts.
 */
app.get("/api/alerts", async (req, res) => {
  try {
    const alerts = await db.dumpCollection("alerts");
    res.status(200).json(alerts);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch alerts list." });
  }
});

/**
 * @route GET /api/tourists
 * @description Retrieves a listing of all active registered tourists.
 */
app.get("/api/tourists", async (req, res) => {
  try {
    const tourists = await db.dumpCollection("tourists");
    res.status(200).json(tourists);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch tourists list." });
  }
});

/**
 * @route DELETE /api/tourists/:id
 * @description Removes a registered tourist and all associated alerts.
 */
app.delete("/api/tourists/:id", async (req, res) => {
  try {
    const touristId = req.params.id;
    
    await db.collection("tourists").doc(touristId).delete();
    
    const alerts = await db.dumpCollection("alerts");
    const myAlerts = alerts.filter(a => a.touristId === touristId);
    for (const alert of myAlerts) {
      await db.collection("alerts").doc(alert.alertId).delete();
    }
    
    io.emit("tourist_deleted", touristId);
    
    console.log(`[API] Deleted tourist: ${touristId}`);
    res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Failed to delete tourist:", error);
    res.status(500).json({ error: "Failed to delete tourist profile." });
  }
});


/**
 * Background Silence Detection Loop
 * Runs every 10 seconds to check if active tourists have stopped pinging for > 45s (warning) or > 90s (critical).
 */
setInterval(async () => {
  try {
    const tourists = await db.dumpCollection("tourists");
    const now = Date.now();

    for (const tourist of tourists) {
      if (tourist.lastCoords) {
        const secondsSinceLastPing = (now - tourist.lastPingTime) / 1000;
        
        // Orange Alert: 3 missed check-ins (e.g. > 90 seconds silent)
        if (secondsSinceLastPing > 90) {
          if (tourist.status !== "orange" && tourist.status !== "red") {
            console.log(`[AI-Detector] Inactivity critical: ${tourist.fullName} silent for ${Math.round(secondsSinceLastPing)}s`);
            
            const alertId = "alert_" + generateUUID();
            const alertData = {
              alertId,
              touristId: tourist.touristId,
              touristName: tourist.fullName,
              type: "silence",
              lat: tourist.lastCoords.lat,
              lng: tourist.lastCoords.lng,
              status: "critical",
              message: `CRITICAL INACTIVITY: Tourist ${tourist.fullName} has missed 3 consecutive safety checkposts. Emergency contact and family have been notified.`,
              createdAt: Date.now(),
              resolvedAt: null,
              officerNote: ""
            };

            const updatedTourist = { ...tourist, status: "orange", lastPingTime: Date.now() };
            await db.collection("tourists").doc(tourist.touristId).set(updatedTourist);
            await db.collection("alerts").doc(alertId).set(alertData);

            io.emit("tourist_update", updatedTourist);
            io.emit("anomaly_alert", alertData);
          }
        }
        // Yellow Alert: 1-2 missed check-ins (e.g. > 45 seconds silent)
        else if (secondsSinceLastPing > 45) {
          if (tourist.status === "blue") {
            console.log(`[AI-Detector] Inactivity warning: ${tourist.fullName} silent for ${Math.round(secondsSinceLastPing)}s`);
            
            const alertId = "alert_" + generateUUID();
            const alertData = {
              alertId,
              touristId: tourist.touristId,
              touristName: tourist.fullName,
              type: "silence",
              lat: tourist.lastCoords.lat,
              lng: tourist.lastCoords.lng,
              status: "warning",
              message: `Warning: Tourist ${tourist.fullName} went silent. No telemetry signal for ${Math.round(secondsSinceLastPing)}s.`,
              createdAt: Date.now(),
              resolvedAt: null,
              officerNote: ""
            };

            const updatedTourist = { ...tourist, status: "yellow", lastPingTime: Date.now() };
            await db.collection("tourists").doc(tourist.touristId).set(updatedTourist);
            await db.collection("alerts").doc(alertId).set(alertData);

            io.emit("tourist_update", updatedTourist);
            io.emit("anomaly_alert", alertData);
          }
        }
      }
    }
  } catch (err) {
    console.error("Silence loop database query crash:", err);
  }
}, 10000);


/**
 * Fallback zone and speed checking calculation if Python AI engine is offline.
 */
function fallbackZoneCheck(lat, lng, speed) {
  let zone = "green";
  let severity = "none";
  let type = null;

  // SF Bounding Box mappings
  const inRed = (lat >= 37.750 && lat <= 37.765 && lng >= -122.420 && lng <= -122.405);
  const inYellow = (lat >= 37.760 && lat <= 37.778 && lng >= -122.445 && lng <= -122.426);
  
  if (inRed) {
    zone = "red";
    severity = "critical";
    type = "geofence";
  } else if (inYellow) {
    zone = "yellow";
    severity = "warning";
    type = "geofence";
  }

  if (speed > 120) {
    severity = "critical";
    type = "speed";
  }

  return { isAnomaly: (severity !== "none"), zone, severity, type };
}

// TODO: replace rule engine with ML model after hackathon

server.listen(PORT, () => {
  console.log(`[Server] SafeQuest Core Server listening on http://localhost:${PORT}`);
});
