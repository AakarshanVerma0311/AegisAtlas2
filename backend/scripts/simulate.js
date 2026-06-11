/**
 * SafeQuest Live Demo Day Simulator
 * 
 * Spawns 20 virtual tourists and simulates their GPS movements over a 10-minute lifecycle.
 * Telemetry is submitted via HTTP POST pings to the Express server (port 5000) every 30s.
 * 
 * DEMO DAY SIMULATION RATIONALE
 * 
 * Why do we run a simulation script instead of using actual devices on demo day?
 * 1. Physical Location Constraints: Standard GPS chips cannot resolve changing coordinates
 *    inside a conference hall or office. Tourists would remain static dots.
 * 2. Incident Verification: Testing geofence crossings, velocity alarms, silence detectors,
 *    and SOS modals requires physical travel into cautions forests or restricted industrial parks.
 * 3. Scalability: Spawning 20 automated threads provides a rich, populated live dashboard
 *    heatmap immediately, allowing presenters to demonstrate municipal oversight tools instantly.
 */

const http = require("http");

const BACKEND_URL = "http://localhost:5000";
const PING_INTERVAL_MS = 30000; // 30 seconds as specified by telemetry rules

// Fake nationalities and names to generate realistic logs
const NATIONALITIES = ["Canadian", "German", "Japanese", "British", "French", "Australian", "Italian", "Brazilian"];
const FIRST_NAMES = ["Liam", "Olivia", "Noah", "Emma", "Oliver", "Ava", "Elijah", "Charlotte", "William", "Sophia", "James", "Amelia", "Benjamin", "Isabella", "Lucas", "Mia", "Henry", "Evelyn", "Alexander", "Harper"];
const LAST_NAMES = ["Smith", "Johnson", "Williams", "Brown", "Jones", "Miller", "Davis", "Garcia", "Rodriguez", "Wilson", "Martinez", "Anderson", "Taylor", "Thomas", "Hernandez", "Moore", "Martin", "Jackson", "Thompson", "White"];

const touristsList = [];

// Helper to make HTTP POST requests
function post(path, payload) {
  return new Promise((resolve) => {
    const dataString = JSON.stringify(payload);
    const options = {
      hostname: "localhost",
      port: 5000,
      path: path,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(dataString)
      }
    };

    const req = http.request(options, (res) => {
      let body = "";
      res.on("data", (chunk) => body += chunk);
      res.on("end", () => {
        try {
          resolve(JSON.parse(body));
        } catch {
          resolve(body);
        }
      });
    });

    req.on("error", (e) => {
      // Suppress connection errors if server is booting
      resolve(null);
    });

    req.write(dataString);
    req.end();
  });
}

// Initialize 4 fake tourists
async function setupTourists() {
  console.log("\n[Simulator] Initializing 4 virtual tourist profiles...");
  for (let i = 0; i < 4; i++) {
    const fullName = `${FIRST_NAMES[i]} ${LAST_NAMES[(i + 5) % 20]}`;
    const passportNumber = "PAS-" + Math.floor(10000000 + Math.random() * 90000000);
    const nationality = NATIONALITIES[i % NATIONALITIES.length];
    const hotelName = `${FIRST_NAMES[(i + 12) % 20]} Plaza Resort`;
    
    const profile = {
      fullName,
      passportNumber,
      nationality,
      emergencyContactName: `Emergency Contact for ${FIRST_NAMES[i]}`,
      emergencyContactPhone: `+1-555-01${10 + i}`,
      hotelName,
      checkoutDate: "2026-06-15"
    };

    const res = await post("/api/register", profile);
    if (res && res.touristId) {
      touristsList.push({
        id: res.touristId,
        fullName,
        // Start in Green Zone (Civic Center SF)
        lat: 37.778 + (Math.random() - 0.5) * 0.006,
        lng: -122.418 + (Math.random() - 0.5) * 0.006,
        pingCount: 0,
        active: true
      });
      console.log(`   [Registered] ${fullName} -> ID: ${res.touristId}`);
    }
  }
  console.log(`[Simulator] Setup complete. ${touristsList.length} tourists registered.\n`);
}

async function runSimulation() {
  await setupTourists();

  let elapsedMinutes = 0;
  let elapsedSeconds = 0;

  console.log("==================================================");
  console.log("⚙️  SAFEQUEST LIVE DEMO DAY SIMULATOR BOOTED");
  console.log("==================================================\n");

  const intervalId = setInterval(async () => {
    elapsedSeconds += PING_INTERVAL_MS / 1000;
    elapsedMinutes = elapsedSeconds / 60;

    console.log(`\n⏰ [TIME ELAPSED: ${elapsedMinutes.toFixed(1)} mins / ${elapsedSeconds} seconds]`);

    for (let index = 0; index < touristsList.length; index++) {
      const tourist = touristsList[index];
      
      // Skip pinging if tourist is inactive (goes silent)
      if (!tourist.active) continue;

      tourist.pingCount += 1;
      
      // 1. ANOMALY TIMING: Tourist #1 goes silent after 3 minutes (180s)
      if (index === 0 && elapsedSeconds >= 180) {
        tourist.active = false;
        console.log(`⚠️  [SIMULATOR TRIGGER] Tourist #1 (${tourist.fullName}) has stopped sending telemetry. Device going silent to test background triggers.`);
        continue; // Stops pinging entirely
      }

      // 2. ANOMALY TIMING: Tourist #2 enters Red Zone after 5 minutes (300s)
      if (index === 1 && elapsedSeconds >= 300) {
        // Force coordinates directly inside Restricted Crimson Canyon red zone
        tourist.lat = 37.7580;
        tourist.lng = -122.4120;
        console.log(`🚨 [SIMULATOR TRIGGER] Tourist #2 (${tourist.fullName}) redirected to enter Restricted Red Zone (Crimson Canyon).`);
      } 
      // 3. ANOMALY TIMING: Tourist #3 triggers SOS Panic after 7 minutes (420s)
      else if (index === 2 && elapsedSeconds >= 420 && elapsedSeconds < 450) {
        console.log(`🔥 [SIMULATOR TRIGGER] Tourist #3 (${tourist.fullName}) presses Floating SOS Panic Button!`);
        await post("/api/panic", {
          touristId: tourist.id,
          lat: tourist.lat,
          lng: tourist.lng
        });
        continue;
      }
      // General movement walker logic (Small random walk step)
      else {
        tourist.lat += (Math.random() - 0.5) * 0.0006;
        tourist.lng += (Math.random() - 0.5) * 0.0006;
      }

      // Send telemetry ping
      const pingRes = await post("/api/ping", {
        touristId: tourist.id,
        lat: tourist.lat,
        lng: tourist.lng,
        timestamp: Date.now()
      });

      if (pingRes && pingRes.ok) {
        console.log(`   [Telemetry Ping] ${tourist.fullName} (${tourist.id.substr(-6)}): ${tourist.lat.toFixed(5)}, ${tourist.lng.toFixed(5)}`);
      } else {
        console.warn(`   [Ping Failed] ${tourist.fullName} -> connection timeout.`);
      }
    }

    if (elapsedSeconds >= 480) {
      console.log("\n==================================================");
      console.log("🏁  SIMULATION CYCLE COMPLETED SUCCESSFULLY");
      console.log("==================================================\n");
      clearInterval(intervalId);
    }

  }, PING_INTERVAL_MS);
}

runSimulation();
