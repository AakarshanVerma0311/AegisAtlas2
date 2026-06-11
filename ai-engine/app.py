"""
File: app.py
Owner: AI Anomaly Engine Team (P4)
Built on: Day 3 of 7-Day Safety Plan
Description: SafeQuest AI Anomaly Detection service built on FastAPI.
             Utilizes Shapely geometry for point-in-polygon calculations,
             implements Haversine distance heuristics for no-movement tracking,
             and handles multi-state tourist safety escalations.
"""

import os
import json
import math
import time
import requests
from typing import Dict, List, Optional
from fastapi import FastAPI, HTTPException, BackgroundTasks
from pydantic import BaseModel
from shapely.geometry import Point, Polygon

app = FastAPI(
    title="SafeQuest AI Anomaly Engine",
    description="FastAPI predictive security engine monitoring tourist telemetry grids."
)

# Shared assets configurations
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ZONES_PATH = os.path.join(BASE_DIR, "..", "shared", "zones.geojson")
BACKEND_URL = "http://localhost:5000"

# ----------------------------------------------------------------------
# STATE MACHINE & COGNITIVE MODEL CONFIGURATIONS
# ----------------------------------------------------------------------

# State Machine labels: NORMAL -> NUDGED -> FAMILY_ALERTED -> POLICE_ALERT -> RESOLVED
# Stored locally in memory to prevent repeated alert fires (prevents duplicate logs)
# Key: touristId -> Value: { state: str, nudge_time: float, alert_count: int }
TOURIST_STATES: Dict[str, dict] = {}

# Expected itinerary check-in window (4 hours default)
CHECKIN_WINDOW_SECONDS = 4 * 60 * 60 

# Multi-lingual nudge warnings mapped to nationalities
LANGUAGES = {
    "English": "Please confirm your safety status by pinging the app.",
    "Hindi": "कृपया ऐप पर पिंग करके अपनी सुरक्षा स्थिति की पुष्टि करें।",
    "French": "Veuillez confirmer votre statut de sécurité en pingant l'application.",
    "Spanish": "Confirme su estado de seguridad haciendo ping en la aplicación.",
    "Mandarin": "请通过向应用程序发送即时消息来确认您的安全状态。",
    "Arabic": "يرجى تأكيد حالة سلامتك عن طريق إرسال إشارة على التطبيق."
}

class TelemetryPayload(BaseModel):
    touristId: str
    lat: float
    lng: float
    timestamp: Optional[float] = None
    speed: Optional[float] = 0.0
    lastPingTime: Optional[float] = None
    fullName: Optional[str] = "Simulated Tourist"

# ----------------------------------------------------------------------
# MATHEMATICAL & GEOMETRICAL HELPERS
# ----------------------------------------------------------------------

def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """
    Computes great-circle distance in meters between two coordinates.
    Used for local radius calculations without installing native binary dependencies.
    """
    R = 6371000.0  # Earth's radius in meters
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)
    
    a = math.sin(delta_phi/2)**2 + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda/2)**2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return R * c

def load_geofences() -> dict:
    """Loads static safety zones from the shared GeoJSON workspace database."""
    try:
        with open(ZONES_PATH, "r") as f:
            return json.load(f)
    except Exception as e:
        print(f"[AI-Error] Could not parse zones.geojson: {e}")
        return {"type": "FeatureCollection", "features": []}

def get_nudge_text(nationality: Optional[str]) -> str:
    """
    Selects translated warning nudges based on tourist's country of origin.
    """
    if not nationality:
        return LANGUAGES["English"]
    
    nat = nationality.lower()
    if "india" in nat or "hindi" in nat:
        return LANGUAGES["Hindi"]
    elif "french" in nat or "france" in nat:
        return LANGUAGES["French"]
    elif "span" in nat or "mexic" in nat:
        return LANGUAGES["Spanish"]
    elif "chin" in nat or "mandarin" in nat:
        return LANGUAGES["Mandarin"]
    elif "arab" in nat or "egypt" in nat:
        return LANGUAGES["Arabic"]
    
    return LANGUAGES["English"]

# ----------------------------------------------------------------------
# AI ANOMALY RULE ENGINES
# ----------------------------------------------------------------------

def evaluate_no_movement_anomaly(tourist_id: str, current_lat: float, current_lng: float) -> bool:
    """
    Rule 1 — No Movement Heuristic
    Checks if all 5 historical pings lie within a 20m radius spanning > 2 hours.
    Threshold rationale: 2 hours is selected as the baseline because shorter holds (e.g. 30m)
    could represent standard restaurant visits or bathroom breaks. A 2-hour static hold
    warrants proactive safety nudges.
    """
    try:
      response = requests.get(f"{BACKEND_URL}/api/pings/{tourist_id}", timeout=1.5)
      if response.status_code != 200:
          return False
      pings = response.json()
      
      # We need at least 5 pings to run radius evaluation
      if len(pings) < 5:
          return False

      # Assert time span > 120 minutes (7200 seconds)
      times = [p["timestamp"] for p in pings]
      time_span = (max(times) - min(times)) / 1000  # seconds
      if time_span < 120 * 60:
          return False

      # Verify if all pings lie within a 20m radius of the newest coordinate
      center = pings[0]
      for p in pings[1:]:
          dist = haversine_distance(center["lat"], center["lng"], p["lat"], p["lng"])
          if dist > 20.0: // Exceeds 20m radius
              return False
              
      return True
    except Exception as e:
      print(f"[AI-Rule-Error] No movement query failed: {e}")
      return False

def check_geofence_breach(lng: float, lat: float, zones: dict) -> Optional[dict]:
    """
    Rule 2 — Geo-fence Breach Geometry
    Uses Shapely contains checks to verify if coordinates violate boundaries.
    Tool Choice: Shapely's C-bindings (GEOS) compile complex spatial checks
    orders of magnitude faster than iterating coordinate polygon arrays in JS (Turf).
    """
    point = Point(lng, lat)  # GeoJSON coordinate maps (x=lng, y=lat)
    
    for feature in zones.get("features", []):
        props = feature.get("properties", {})
        geom = feature.get("geometry", {})
        
        if geom.get("type") == "Polygon":
            # Outer boundary ring
            poly_coords = geom["coordinates"][0]
            polygon = Polygon(poly_coords)
            
            if polygon.contains(point):
                return {
                    "id": props.get("id"),
                    "name": props.get("name"),
                    "riskLevel": props.get("riskLevel", "safe")
                }
    return None

def check_missed_checkins(last_checkin_time: float) -> str:
    """
    Rule 3 — Missed Check-in Windows
    Default checkin window is defined as every 4 hours.
    Miss 1 -> nudge. Miss 2 -> family. Miss 3 -> police alert escalation.
    """
    elapsed = time.time() - (last_checkin_time / 1000)
    if elapsed > 3 * CHECKIN_WINDOW_SECONDS:
        return "police"
    elif elapsed > 2 * CHECKIN_WINDOW_SECONDS:
        return "family"
    elif elapsed > 1 * CHECKIN_WINDOW_SECONDS:
        return "nudge"
    return "none"

def evaluate_zone_density_scoring(zones: dict) -> None:
    """
    Rule 4 — Dynamic Zone Risk Scoring
    Checks tourist counts per polygon. If density > 50 tourists/km² in a caution (yellow)
    zone, we temporarily upgrade risk classification to red, updating dashboards.
    """
    try:
        t_resp = requests.get(f"{BACKEND_URL}/api/tourists", timeout=1.5)
        if t_resp.status_code != 200:
            return
        tourists = t_resp.json()
        
        for feature in zones.get("features", []):
            props = feature.get("properties", {})
            geom = feature.get("geometry", {})
            
            if props.get("riskLevel") == "caution" and geom.get("type") == "Polygon":
                poly_coords = geom["coordinates"][0]
                polygon = Polygon(poly_coords)
                
                # Approximate area of SF polygon in km² using rough coordinate scale
                # Area = (delta lat * 111.3) * (delta lng * 80.0)
                bounds = polygon.bounds
                area_km2 = (abs(bounds[2] - bounds[0]) * 80.0) * (abs(bounds[3] - bounds[1]) * 111.3)
                
                if area_km2 <= 0:
                    continue
                
                # Count current tourists inside boundary
                count = 0
                for t in tourists:
                    if t.get("lastCoords"):
                        pt = Point(t["lastCoords"]["lng"], t["lastCoords"]["lat"])
                        if polygon.contains(pt):
                            count += 1
                
                density = count / area_km2
                if density > 50:
                    print(f"[AI-Rule-Warning] Caution zone upgraded to RED due to density: {round(density, 2)}/km²")
                    # TODO: Trigger REST endpoint POST /api/zone/upgrade to temporarily scale risk colors
    except Exception as e:
        print(f"[AI-Rule-Error] Density scoring check failed: {e}")

# ----------------------------------------------------------------------
# FASTAPI CONTROLLER ENDPOINT
# ----------------------------------------------------------------------

@app.post("/ai/analyze")
async def analyze_telemetry(payload: TelemetryPayload, background_tasks: BackgroundTasks):
    """
    Analyzes traveler coordinates in real-time.
    Runs spatial audits, checks speed thresholds, and processes state machine transitions.
    """
    try:
        tourist_id = payload.touristId
        lat = payload.lat
        lng = payload.lng
        speed = payload.speed or 0.0

        # Load boundary polygons
        zones = load_geofences()
        
        # Evaluate geofence breach (Rule 2)
        breached_zone = check_geofence_breach(lng, lat, zones)
        
        # Default report parameters
        is_anomaly = False
        severity = "none"
        anomaly_type = None
        current_zone = "green"
        zone_name = "Downtown Haven"

        if breached_zone:
            current_zone = breached_zone["riskLevel"]
            zone_name = breached_zone["name"]
            
            if current_zone == "restricted":
                is_anomaly = True
                severity = "critical"
                anomaly_type = "geofence_red"
            elif current_zone == "caution":
                is_anomaly = True
                severity = "warning"
                anomaly_type = "geofence_yellow"

        # Check velocity warning (> 120 km/h)
        if speed > 120.0:
            is_anomaly = True
            severity = "critical"
            anomaly_type = "speed_anomaly"

        # Check static no-movement holding in background (Rule 1)
        no_movement = evaluate_no_movement_anomaly(tourist_id, lat, lng)
        if no_movement:
            is_anomaly = True
            anomaly_type = "no_movement"
            
            # State Machine escalation handling
            state_info = TOURIST_STATES.get(tourist_id, {"state": "NORMAL", "nudge_time": 0.0})
            current_state = state_info["state"]
            
            if current_state == "NORMAL":
                state_info["state"] = "NUDGED"
                state_info["nudge_time"] = time.time()
                severity = "warning"
                # Emit nudge alert to backend ingest
                requests.post(f"{BACKEND_URL}/ai/ingest", json={
                    "touristId": tourist_id,
                    "type": "no_movement",
                    "lat": lat,
                    "lng": lng,
                    "severity": "warning",
                    "message": "Nudge warning: tourist static for over 2 hours. Safety ping requested."
                }, timeout=1.0)
            
            elif current_state == "NUDGED":
                elapsed = time.time() - state_info["nudge_time"]
                # 30 Minutes window (escalate to family)
                if elapsed > 30 * 60:
                    state_info["state"] = "FAMILY_ALERTED"
                    severity = "critical"
                    requests.post(f"{BACKEND_URL}/ai/ingest", json={
                        "touristId": tourist_id,
                        "type": "no_movement",
                        "lat": lat,
                        "lng": lng,
                        "severity": "critical",
                        "message": "Critical silence warning: tourist unresponsive for 30 min. Family contact notified."
                    }, timeout=1.0)
            
            elif current_state == "FAMILY_ALERTED":
                elapsed = time.time() - state_info["nudge_time"]
                # 60 Minutes window (escalate to police alert)
                if elapsed > 60 * 60:
                    state_info["state"] = "POLICE_ALERT"
                    severity = "critical"
                    requests.post(f"{BACKEND_URL}/ai/ingest", json={
                        "touristId": tourist_id,
                        "type": "no_movement",
                        "lat": lat,
                        "lng": lng,
                        "severity": "critical",
                        "message": "Emergency escalations: tourist static > 3 hours (unresponsive > 60 min). Search unit advised."
                    }, timeout=1.0)
            
            TOURIST_STATES[tourist_id] = state_info

        # Trigger background zone density checking (Rule 4)
        background_tasks.add_task(evaluate_zone_density_scoring, zones)

        # Retrieve translated nudge alerts
        nationality = "English"  # Default fallback
        try:
            t_resp = requests.get(f"{BACKEND_URL}/api/tourists", timeout=1.0)
            if t_resp.status_code == 200:
                tourists = t_resp.json()
                t_profile = next((t for t in tourists if t["touristId"] == tourist_id), None)
                if t_profile:
                    nationality = t_profile.get("nationality", "English")
        except:
            pass
            
        nudge_message = get_nudge_text(nationality)

        return {
            "touristId": tourist_id,
            "isAnomaly": is_anomaly,
            "zone": current_zone,
            "zoneName": zone_name,
            "severity": severity,
            "type": anomaly_type,
            "speedChecked": speed,
            "nudgeMessage": nudge_message
        }

    except Exception as e:
        print(f"[AI-Error] Telemetry analysis failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 5001))
    print(f"[AI-Engine] Starting FastAPI server on port {port}")
    uvicorn.run(app, host="0.0.0.0", port=port)
