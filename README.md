<!--
ENVIRONMENT VARIABLES REQUIRED:
- Backend:
  - PORT (default: 5000) - Express server listening port
  - AI_ENGINE_URL (default: http://localhost:5001/ai/analyze) - FastAPI engine endpoint
- AI Engine:
  - PORT (default: 5001) - FastAPI server listening port
- Dashboard:
  - Map tiles: OpenStreetMap / CartoDB — no API key required
- Mobile App:
  - BACKEND_URL (configured in RegisterScreen.js / MapScreen.js, default: http://localhost:5000)
-->

# 🛡️ SafeQuest — Gamified Tourist Safety Platform

SafeQuest is a real-time, gamified tourist safety and tracking platform designed to protect travelers while offering them incentives like XP and safety badges. The platform runs a silent background GPS stream sending location coordinates to municipal security panels. An AI anomaly engine monitors telemetry grids, flagging static positions (no-movement anomalies), restricted zones entries (geofence breaches), and missed check-ins. If things turn critical, law enforcement can draft and dispatch a legal E-FIR incident record in one click.

This repository is structured as a single monorepo comprising four main folders:
1. `/app` - React Native (Expo) mobile tourist app.
2. `/dashboard` - React 18 + Mapbox GL JS municipal command center dashboard.
3. `/backend` - Node.js 20 Express server with Socket.IO telemetry streaming.
4. `/ai-engine` - Python 3.11 FastAPI server with Shapely geofence checks.

---

## 🛠️ Monorepo Setup & Installation

Follow these steps to set up all four parts of the SafeQuest platform on your local workstation.

### Prerequisites
- **Node.js** v20.x or newer
- **Python** 3.11 or newer (with `pip`)
- **Expo CLI** (for mobile simulation)

---

### Part 1: Telemetry Backend (`/backend`)
The backend is built with Node.js and Express. It connects to Google Cloud Firestore collections. If you do not have Firebase credentials, it automatically boots a local **Mock Firestore Adapter** to keep the platform fully functional.

1. Navigate to the backend directory:
   ```bash
   cd backend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Boot the server:
   ```bash
   npm start
   ```
   *The server runs on `http://localhost:5000`.*

---

### Part 2: AI Anomaly Engine (`/ai-engine`)
The FastAPI AI engine evaluates coordinate polygons using Shapely point-in-polygon checks and calculates static radius holds.

1. Navigate to the AI engine directory:
   ```bash
   cd ai-engine
   ```
2. Set up a virtual environment and activate it:
   ```bash
   python -m venv venv
   # On Windows:
   .\venv\Scripts\activate
   # On macOS/Linux:
   source venv/bin/activate
   ```
3. Install required packages:
   ```bash
   pip install -r requirements.txt
   ```
4. Boot the FastAPI server:
   ```bash
   python app.py
   ```
   *The FastAPI server runs on `http://localhost:5001`.*

---

### Part 3: Municipal Dashboard (`/dashboard`)
The dashboard is a dark-themed single-page application mapping active tourists, heatmaps, and security alerts.

1. Navigate to the dashboard directory:
   ```bash
   cd dashboard
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the Vite development server:
   ```bash
   npm run dev
   ```
   *Open `http://localhost:3000` in your web browser. If you don't have a Mapbox access token, you can enter it in the top bar or use the built-in SVG vector fallback map.*

---

### Part 4: Tourist Mobile App (`/app`)
The React Native mobile client handles registration, clearance QR codes, vector maps, and XP achievements.

1. Navigate to the app directory:
   ```bash
   cd app
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the Expo development server:
   ```bash
   npm run web
   ```
   *Or use `npm run android` / `npm run ios` if you are simulating on phone emulators.*

---

## ⚙️ Running the Demo Day Simulation

Demo day presentations require stable coordinate changes, geofence breaches, and distress triggers that are impossible to simulate by sitting in a presentation room. SafeQuest includes an automated **Live Simulator** that spawns **20 virtual tourists** performing randomized coordinates walks.

### How to Run the Simulator
1. Ensure the Node Express server (`/backend`) is running on port `5000`.
2. Ensure the FastAPI AI Engine (`/ai-engine`) is running on port `5001`.
3. Open a separate terminal and run:
   ```bash
   cd backend
   node scripts/simulate.js
   ```
This script immediately registers 20 fake tourists and begins submitting GPS pings every 30 seconds.

---

## 🏆 Presentation Script: Recreating the Wow Moment

To wow the judges, guide them through this exact sequence of events during your presentation:

### Phase 1: Registration and Live Heatmaps (Time: 0 - 2 Minutes)
1. Show the **Command Center Dashboard** (`http://localhost:3000`). It starts blank.
2. Launch the **20-Tourist Simulator** (`node scripts/simulate.js`).
3. **The Wow**: Instantly, the dashboard populates with 20 moving blue dots centered around San Francisco. Within a minute, watch the translucent Mapbox/SVG **Heatmap Layer** dynamically glow and change shape, indicating real-time pedestrian density hubs.
4. Click on any blue dot. The **TouristPopup** panel slides open displaying name, passport number, emergency contacts, hotel bases, and their gamification rank (Level and XP).

### Phase 2: AI Inactivity Warning (Time: 3 Minutes)
1. **The Trigger**: At the 3-minute mark, the simulator causes **Tourist #7** (e.g. "Emma Jones") to go silent (stops transmitting GPS telemetry).
2. **The Wow**: The background Express loop notices no pings have arrived for over 45 seconds. It triggers a **Yellow Warning** state. The right-hand alert panel slides open with a notification chime. The dot on the map shifts to a yellow pulse.
3. Show that Emma's app screen would receive a multilingual push notification nudge (e.g. in French or Hindi based on her nationality) asking her to ping to verify safety status.

### Phase 3: Restricted Zone Breach (Time: 5 Minutes)
1. **The Trigger**: At the 5-minute mark, the simulator redirects **Tourist #12** (e.g. "Lucas Miller") to enter the restricted red boundary of "Crimson Canyon".
2. **The Wow**: The FastAPI AI engine checks the coordinates using Shapely and instantly flags a geofence breach. It pushes a critical alert to the dashboard. The siren sounds. Lucas's marker shifts from blue to a vibrant flashing **RED pulse**.

### Phase 4: Distress Panic & E-FIR Dispatch (Time: 7 Minutes)
1. **The Trigger**: At the 7-minute mark, **Tourist #3** (e.g. "Noah Brown") presses the floating red **SOS Panic Button** on his simulated mobile device.
2. **The Wow**: The dashboard triggers a high-pitched siren loop. A flashing distress card occupies the top alert panel.
3. **The Climax**: The presenter clicks the red **"Generate E-FIR"** button on Noah's alert card. In milliseconds, a modal opens displaying a pre-filled, official **Civil Incident Record (E-FIR)**. It displays passport details, hotel logs, emergency contact information, and coordinates. Click **"Download as .txt"** to demonstrate search-and-rescue readiness. Noah's status is officially dispatched, and the incident is securely closed.
