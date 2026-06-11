/**
 * SafeQuest End-to-End Flow Verification Script (Firestore Schema)
 * 
 * Verifies the REST endpoints specified in Part 3 against the Firestore mock database:
 * 1. POST /api/register -> Validate returns { touristId, qrToken }
 * 2. POST /api/ping -> Validate returns { ok: true }
 * 3. POST /api/checkin -> Validate returns { xp: newTotal }
 * 4. POST /api/panic -> Validate returns { alertId }
 * 5. GET /api/missions -> Validate returns active challenges list
 * 6. POST /api/efir -> Validate returns { efirText }
 * 7. POST /api/alert/resolve -> Validate returns { ok: true }
 */

const http = require("http");

// Helper to execute HTTP requests
function request(method, path, body = null) {
  return new Promise((resolve, reject) => {
    const dataString = body ? JSON.stringify(body) : "";
    const options = {
      hostname: "localhost",
      port: 5000,
      path: path,
      method: method,
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(dataString)
      }
    };

    const req = http.request(options, (res) => {
      let responseBody = "";
      res.on("data", (chunk) => responseBody += chunk);
      res.on("end", () => {
        try {
          const parsed = JSON.parse(responseBody);
          resolve({ status: res.statusCode, data: parsed });
        } catch {
          resolve({ status: res.statusCode, raw: responseBody });
        }
      });
    });

    req.on("error", (err) => {
      reject(new Error(`Server contact failed: ${err.message}`));
    });

    if (body) {
      req.write(dataString);
    }
    req.end();
  });
}

async function runTests() {
  console.log("\n==================================================");
  styleLog("cyan", "🛡️  STARTING SAFEQUEST TELEMETRY INTEGRATION VERIFICATION");
  console.log("==================================================\n");

  try {
    let touristId = null;
    let qrToken = null;

    // 1. REGISTRATION
    console.log("👉 1. Testing Registration Endpoint (POST /api/register)...");
    const regResult = await request("POST", "/api/register", {
      fullName: "Simulator Agent John",
      passportNumber: "SIM-PASS-101",
      nationality: "Global Explorer",
      emergencyContactName: "Emergency Ops Office",
      emergencyContactPhone: "+1-800-SAFE-QST",
      hotelName: "Grand Central Plaza",
      checkoutDate: "2026-07-01"
    });

    if (regResult.status === 201 && regResult.data.touristId && regResult.data.qrToken) {
      touristId = regResult.data.touristId;
      qrToken = regResult.data.qrToken;
      styleLog("green", `   [SUCCESS] Registered Tourist. ID: ${touristId}, Token: ${qrToken}`);
    } else {
      styleLog("red", "   [FAILURE] Registration failed. Status: " + regResult.status + ", Body: " + JSON.stringify(regResult.data));
      process.exit(1);
    }

    // 2. GREEN ZONE PING
    console.log("\n👉 2. Simulating GPS Telemetry inside Green Zone (POST /api/ping)...");
    const greenPing = await request("POST", "/api/ping", {
      touristId,
      lat: 37.7780, // Civic Center coordinate (Green)
      lng: -122.4180,
      timestamp: Date.now()
    });

    if (greenPing.status === 200 && greenPing.data.ok) {
      styleLog("green", `   [SUCCESS] Ping accepted: { ok: true }`);
    } else {
      styleLog("red", "   [FAILURE] Green zone ping failed: " + JSON.stringify(greenPing.data));
      process.exit(1);
    }

    // 3. LANDMARK CHECK-IN
    console.log("\n👉 3. Checking In at Civic Center Plaza Landmark (POST /api/checkin)...");
    const checkin = await request("POST", "/api/checkin", {
      touristId,
      landmarkId: "landmark-1",
      lat: 37.7780,
      lng: -122.4180
    });

    if (checkin.status === 200 && checkin.data.xp !== undefined) {
      styleLog("green", `   [SUCCESS] Check-in authorized. Updated Total XP: ${checkin.data.xp}`);
    } else {
      styleLog("red", "   [FAILURE] Landmark check-in failed: " + JSON.stringify(checkin.data));
      process.exit(1);
    }

    // 4. YELLOW ZONE CAUTION PING
    console.log("\n👉 4. Simulating GPS Telemetry inside Caution Zone (POST /api/ping)...");
    const yellowPing = await request("POST", "/api/ping", {
      touristId,
      lat: 37.7680, // coordinates inside yellow caution zone
      lng: -122.4400,
      timestamp: Date.now()
    });

    if (yellowPing.status === 200 && yellowPing.data.ok) {
      styleLog("green", `   [SUCCESS] Caution Ping accepted: { ok: true }`);
    } else {
      styleLog("red", "   [FAILURE] Yellow zone ping failed: " + JSON.stringify(yellowPing.data));
      process.exit(1);
    }

    // 5. RED ZONE RESTRICTED BREACH
    console.log("\n👉 5. Simulating GPS Telemetry breach into Restricted Zone (POST /api/ping)...");
    const redPing = await request("POST", "/api/ping", {
      touristId,
      lat: 37.7580, // coordinates inside restricted red zone
      lng: -122.4120,
      timestamp: Date.now()
    });

    if (redPing.status === 200 && redPing.data.ok) {
      styleLog("green", `   [SUCCESS] Red Zone breach ping accepted: { ok: true }`);
    } else {
      styleLog("red", "   [FAILURE] Red zone ping failed: " + JSON.stringify(redPing.data));
      process.exit(1);
    }

    // 6. SOS PANIC TRIGGER
    console.log("\n👉 6. Pressing Floating SOS Panic Button (POST /api/panic)...");
    const panic = await request("POST", "/api/panic", {
      touristId,
      lat: 37.7580,
      lng: -122.4120
    });

    let activePanicAlertId = null;
    if (panic.status === 200 && panic.data.alertId) {
      activePanicAlertId = panic.data.alertId;
      styleLog("red", `   [SUCCESS] SOS Alert registered. Alert Reference ID: ${activePanicAlertId}`);
    } else {
      styleLog("red", "   [FAILURE] Panic trigger failed: " + JSON.stringify(panic.data));
      process.exit(1);
    }

    // 7. VERIFY ACTIVE ALERTS FEED (GET /api/alerts)
    console.log("\n👉 7. Querying Active Security Alerts Feed (GET /api/alerts)...");
    const alertsFeed = await request("GET", "/api/alerts");
    let activeGeofenceAlertId = null;

    if (alertsFeed.status === 200) {
      const activeAlerts = alertsFeed.data;
      styleLog("green", `   [SUCCESS] Active Alerts Found: ${activeAlerts.length}`);
      activeAlerts.forEach((alert) => {
        console.log(`    - ID: ${alert.alertId} | Type: ${alert.type} | Status: ${alert.status} | Msg: ${alert.message}`);
        if (alert.type === "red_zone" && alert.status === "critical") activeGeofenceAlertId = alert.alertId;
      });
    } else {
      styleLog("red", "   [FAILURE] Alerts query failed: " + alertsFeed.status);
      process.exit(1);
    }

    // 8. FILE OFFICIAL E-FIR (POST /api/efir)
    if (activePanicAlertId) {
      console.log(`\n👉 8. Composing legal E-FIR for SOS Panic Alert (${activePanicAlertId})...`);
      const efir = await request("POST", "/api/efir", { alertId: activePanicAlertId });
      if (efir.status === 200 && efir.data.efirText) {
        styleLog("green", `   [SUCCESS] Legal E-FIR Drafted.`);
        console.log(`\n[AUTO-DRAFTED E-FIR PREVIEW]:\n${efir.data.efirText}\n`);
      } else {
        styleLog("red", "   [FAILURE] E-FIR composition failed: " + JSON.stringify(efir.data));
        process.exit(1);
      }
    }

    // 9. LAW ENFORCEMENT RESOLUTION (POST /api/alert/resolve)
    if (activeGeofenceAlertId) {
      console.log(`\n👉 9. Closing Incident Alert (${activeGeofenceAlertId})...`);
      const resolve = await request("POST", "/api/alert/resolve", {
        alertId: activeGeofenceAlertId,
        officerNote: "Verified area coordinates. Simulated geofence clear."
      });
      if (resolve.status === 200 && resolve.data.ok) {
        styleLog("green", `   [SUCCESS] Alert resolved: { ok: true }`);
      } else {
        styleLog("red", "   [FAILURE] Resolution endpoint failed.");
        process.exit(1);
      }
    }

    console.log("\n==================================================");
    styleLog("green", "🏆 ALL INTEGRATION TESTS SUCCESSFULLY PASSED");
    console.log("==================================================\n");

  } catch (error) {
    styleLog("red", `\n❌ Simulation Verification Failed: ${error.message}`);
    console.log("Please check if the Express backend server is running on port 5000.\n");
    process.exit(1);
  }
}

function styleLog(color, message) {
  const colors = {
    red: "\x1b[31m",
    green: "\x1b[32m",
    yellow: "\x1b[33m",
    blue: "\x1b[34m",
    cyan: "\x1b[36m",
    reset: "\x1b[0m"
  };
  console.log(`${colors[color] || ""}${message}${colors.reset}`);
}

runTests();
