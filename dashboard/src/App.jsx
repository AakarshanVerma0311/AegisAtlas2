/**
 * SafeQuest Law Enforcement Command Center Dashboard
 * 
 * An optimized real-time SPA built using React 18, Mapbox GL, and Tailwind CSS.
 * Provides live location visualizations, safety heatmap clustering, geofence border alerts,
 * and immediate incident response dispatches (E-FIR drafting).
 */

import React, { useState, useEffect, useRef } from "react";
import { io } from "socket.io-client";
import axios from "axios";
import { 
  Shield, 
  AlertTriangle, 
  MapPin, 
  Users, 
  FileBadge,
  User, 
  Phone, 
  Home, 
  Calendar, 
  Volume2, 
  VolumeX, 
  Compass, 
  CheckCircle,
  FileDown,
  Navigation,
  Activity,
  LogOut,
  Sparkles,
  Wifi,
  WifiOff,
  Trash2
} from "lucide-react";

// Load static GeoJSON coordinates and landmarks from shared modules
import zonesData from "../../shared/zones.geojson";
import constants from "../../shared/constants.json";
const { LANDMARKS } = constants;

const BACKEND_URL = "http://localhost:5000";

// Patiala map bounding box for fallback SVG coordinate projections
const MIN_LNG = 76.340;
const MAX_LNG = 76.410;
const MIN_LAT = 30.320;
const MAX_LAT = 30.370;

export default function App() {
  const [tourists, setTourists] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [socketConnected, setSocketConnected] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  
  // UI states
  const [selectedTouristId, setSelectedTouristId] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [efirModalOpen, setEfirModalOpen] = useState(false);
  const [currentEfirText, setCurrentEfirText] = useState("");
  const [currentEfirId, setCurrentEfirId] = useState("");
  const [useMapbox, setUseMapbox] = useState(true);
  const [reconnecting, setReconnecting] = useState(false);

  const mapContainer = useRef(null);
  const mapInstance = useRef(null);
  const markersRef = useRef({});
  const socketRef = useRef(null);

  // Play synthesized retro safety alerts using standard Web Audio oscillators
  const playSiren = (severity) => {
    if (!soundEnabled) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      
      osc.connect(gain);
      gain.connect(ctx.destination);

      const now = ctx.currentTime;
      if (severity === "critical") {
        // High-pitched pulsing police warning chime
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(587.33, now); // D5
        osc.frequency.linearRampToValueAtTime(880.00, now + 0.15); // A5
        osc.frequency.linearRampToValueAtTime(587.33, now + 0.3);
        
        gain.gain.setValueAtTime(0.0, now);
        gain.gain.linearRampToValueAtTime(0.1, now + 0.05);
        gain.gain.linearRampToValueAtTime(0.0, now + 0.3);
        
        osc.start(now);
        osc.stop(now + 0.3);
      } else {
        // Soft dual sonar beep for warnings
        osc.type = "sine";
        osc.frequency.setValueAtTime(659.25, now); // E5
        osc.frequency.exponentialRampToValueAtTime(440, now + 0.2);
        
        gain.gain.setValueAtTime(0.0, now);
        gain.gain.linearRampToValueAtTime(0.06, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        
        osc.start(now);
        osc.stop(now + 0.2);
      }
    } catch (e) {
      console.warn("Browser Audio Context not started.", e);
    }
  };

  /**
   * 5. SOCKET.IO TELEMETRY STREAMS
   * 
   * Establishes real-time listener hooks.
   * Event Names Mapped:
   * - tourist_update: Triggers on GPS ping, check-in, or status change. Moves map marker & updates heatmap.
   * - panic_alert: Critical SOS message. Opens AlertSidebar, locks focus, plays siren chime.
   * - anomaly_alert: AI Engine warning (speed/geofence breach). Opens Sidebar, plays warning chime.
   * - alert_resolved: Collapses incident and grays out target card.
   * 
   * Reconnection Logic:
   * Socket.IO uses automatic exponential backoff reconnection. If connection drops, we show a Warning header
   * state. Upon reconnecting, we pull baseline arrays via REST APIs, merging offline telemetry seamlessly.
   */
  useEffect(() => {
    const socket = io(BACKEND_URL, {
      reconnectionAttempts: 10,
      reconnectionDelay: 2000
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      setSocketConnected(true);
      setReconnecting(false);
      console.log("[Socket] SafeQuest Core Channel Connected");
      
      // Pull fresh DB snap to sync any telemetry missed during offline gaps
      fetchDatabaseSnapshot();
    });

    socket.on("connect_error", () => {
      setReconnecting(true);
      setSocketConnected(false);
    });

    socket.on("disconnect", () => {
      setSocketConnected(false);
    });

    // Populate initial system snapshot
    socket.on("initial_state", (data) => {
      setTourists(data.tourists || []);
      setAlerts(data.alerts || []);
    });

    // Handle tourist GPS telemetry updates
    socket.on("tourist_update", (updatedTourist) => {
      setTourists((prev) => {
        const index = prev.findIndex((t) => t.touristId === updatedTourist.touristId);
        if (index === -1) return [...prev, updatedTourist];
        return prev.map((t) => (t.touristId === updatedTourist.touristId ? updatedTourist : t));
      });

      // Focus map coordinates if tourist is selected
      if (updatedTourist.touristId === selectedTouristId && updatedTourist.lastCoords && mapInstance.current && useMapbox) {
        mapInstance.current.easeTo({
          center: [updatedTourist.lastCoords.lng, updatedTourist.lastCoords.lat]
        });
      }

      // Update Mapbox DOM markers
      if (useMapbox && mapInstance.current && updatedTourist.lastCoords) {
        renderMapboxMarker(updatedTourist);
        updateMapboxHeatmapData();
      }
    });

    // Handle panic SOS signals
    socket.on("panic_alert", (newAlert) => {
      setAlerts((prev) => [newAlert, ...prev]);
      setSidebarOpen(true);
      playSiren("critical");
    });

    // Handle AI geofence or speed alerts
    socket.on("anomaly_alert", (newAlert) => {
      setAlerts((prev) => [newAlert, ...prev]);
      setSidebarOpen(true);
      playSiren(newAlert.severity);
    });

    // Handle law enforcement resolutions
    socket.on("alert_resolved", (resolvedAlert) => {
      setAlerts((prev) => prev.map((a) => a.alertId === resolvedAlert.alertId ? resolvedAlert : a));
    });

    // Handle tourist account deletion
    socket.on("tourist_deleted", (deletedTouristId) => {
      setTourists((prev) => prev.filter((t) => t.touristId !== deletedTouristId));
      if (selectedTouristId === deletedTouristId) {
        setSelectedTouristId(null);
      }
      if (markersRef.current[deletedTouristId]) {
        markersRef.current[deletedTouristId].remove();
        delete markersRef.current[deletedTouristId];
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [useMapbox, selectedTouristId]);

  // Pull database snapshots via REST
  const fetchDatabaseSnapshot = () => {
    axios.get(`${BACKEND_URL}/api/tourists`)
      .then((res) => setTourists(res.data))
      .catch((err) => console.error("REST sync failed:", err));

    axios.get(`${BACKEND_URL}/api/alerts`)
      .then((res) => setAlerts(res.data))
      .catch((err) => console.error("REST alerts failed:", err));
  };

  // Trigger Mapbox baseline data fetching on mount
  useEffect(() => {
    fetchDatabaseSnapshot();
  }, []);





  // MapLibre GL Canvas Initialization
  useEffect(() => {
    if (!useMapbox || !mapContainer.current) return;

    import("maplibre-gl").then((maplibregl) => {
      const MapLibreMap = maplibregl.Map || maplibregl.default.Map;
      
      const map = new MapLibreMap({
        container: mapContainer.current,
        style: "https://tiles.openfreemap.org/styles/dark",
        center: [76.3647, 30.3564], // Centered around Thapar Institute, Patiala
        zoom: 12.5,
        pitch: 35
      });
      
      mapInstance.current = map;

      map.on("load", () => {
        /**
         * MAPBOX LAYER ORDERING COMMENT
         * 
         * Stacking sequence is crucial for interaction layout:
         * 1. Zones Polygons (bottom): Fills and boundaries are loaded first. Opacity set at 30% so other map features remain visible.
         * 2. Heatmap layer (middle): Plotted on top of boundary fills. Clusters telemetry pings visually.
         * 3. Tourist markers (top): DOM overlay element panels. Placed at the absolute top of the map layer stack so
         *    they are always visible, hoverable, and clickable by dispatch officers without canvas interference.
         */

        // 1. Add static zone polygons source
        map.addSource("safety-zones-src", {
          type: "geojson",
          data: zonesData
        });

        // Layer: static fills
        map.addLayer({
          id: "zones-fill-layer",
          type: "fill",
          source: "safety-zones-src",
          paint: {
            "fill-color": ["get", "fillColor"],
            "fill-opacity": 0.30 // 30% Opacity as requested
          }
        });

        // Layer: boundaries
        map.addLayer({
          id: "zones-outline-layer",
          type: "line",
          source: "safety-zones-src",
          paint: {
            "line-color": ["get", "fillColor"],
            "line-width": 1.5,
          }
        });

        // 2. Add Heatmap source mapping tourist pings
        map.addSource("tourist-heatmap-src", {
          type: "geojson",
          data: generateHeatmapGeoJSON(tourists)
        });

        // Heatmap layer overlay definition
        map.addLayer({
          id: "tourist-heatmap-layer",
          type: "heatmap",
          source: "tourist-heatmap-src",
          maxzoom: 16,
          paint: {
            // Increase weight as count increases
            "heatmap-weight": ["interpolate", ["linear"], ["get", "pingCount"], 0, 0.5, 10, 2],
            // Color ramp for heatmap representation
            "heatmap-color": [
              "interpolate",
              ["linear"],
              ["heatmap-density"],
              0, "rgba(59,130,246,0)",
              0.2, "rgba(59,130,246,0.3)",
              0.5, "rgba(16,185,129,0.5)",
              0.8, "rgba(245,158,11,0.6)",
              1.0, "rgba(239,68,68,0.8)"
            ],
            // Adjust radius by zoom level
            "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 10, 15, 15, 35],
            "heatmap-opacity": 0.65
          }
        }, "zones-outline-layer"); // Insert below boundary borders but above fill

        // 3. Render Tourist markers
        tourists.forEach(renderMapboxMarker);
      });

      return () => {
        map.remove();
        mapInstance.current = null;
        markersRef.current = {};
      };
    });
  }, [useMapbox]);

  // Construct GeoJSON from current tourist coordinates for heatmap
  const generateHeatmapGeoJSON = (touristArray) => {
    return {
      type: "FeatureCollection",
      features: touristArray
        .filter((t) => t.lastCoords)
        .map((t) => ({
          type: "Feature",
          properties: { pingCount: t.pingCount || 1 },
          geometry: {
            type: "Point",
            coordinates: [t.lastCoords.lng, t.lastCoords.lat]
          }
        }))
    };
  };

  // Sync heatmap points
  const updateMapboxHeatmapData = () => {
    if (!mapInstance.current) return;
    const source = mapInstance.current.getSource("tourist-heatmap-src");
    if (source) {
      source.setData(generateHeatmapGeoJSON(tourists));
    }
  };

  // Render HTML DOM MapLibre Marker representing different tourist states
  const renderMapboxMarker = (tourist) => {
    if (!mapInstance.current || !tourist.lastCoords) return;
    import("maplibre-gl").then((maplibregl) => {
      const MapLibreMarker = maplibregl.Marker || maplibregl.default.Marker;
      const { lat, lng } = tourist.lastCoords;

      if (markersRef.current[tourist.touristId]) {
        markersRef.current[tourist.touristId].setLngLat([lng, lat]);
        const el = markersRef.current[tourist.touristId].getElement();
        // Set state class
        el.className = `mapbox-marker-tourist ${tourist.status}`;
      } else {
        const el = document.createElement("div");
        el.className = `mapbox-marker-tourist ${tourist.status}`;
        
        el.addEventListener("click", () => {
          setSelectedTouristId(tourist.touristId);
        });

        const marker = new MapLibreMarker(el)
          .setLngLat([lng, lat])
          .addTo(mapInstance.current);

        markersRef.current[tourist.touristId] = marker;
      }
    });
  };

  // Convert lat/lng to SVG canvas
  const project = (lng, lat, w = 600, h = 400) => {
    const x = ((lng - MIN_LNG) / (MAX_LNG - MIN_LNG)) * w;
    const y = h - ((lat - MIN_LAT) / (MAX_LAT - MIN_LAT)) * h;
    return { x, y };
  };

  const handleDeleteTourist = async (touristId) => {
    if (!window.confirm("Are you sure you want to permanently delete this tourist account? This action cannot be undone.")) return;
    try {
      await axios.delete(`${BACKEND_URL}/api/tourists/${touristId}`);
      setTourists((prev) => prev.filter((t) => t.touristId !== touristId));
      setSelectedTouristId(null);
      if (markersRef.current[touristId]) {
        markersRef.current[touristId].remove();
        delete markersRef.current[touristId];
      }
    } catch (err) {
      console.error("Delete endpoint failure:", err);
      window.alert("Failed to delete tourist account.");
    }
  };

  // Post incident resolution
  const handleResolveAlert = async (alertId) => {
    try {
      await axios.post(`${BACKEND_URL}/api/alert/resolve`, { alertId });
      setAlerts((prev) => 
        prev.map((a) => a.alertId === alertId ? { ...a, status: "resolved" } : a)
      );
    } catch (err) {
      console.error("Resolve endpoint failure:", err);
    }
  };

  // Dispatch mock rescue squad
  const handleDispatchUnit = (alert) => {
    window.alert(`Emergency dispatch sent to ${alert.touristName}'s coordinates: ${alert.message}`);
  };

  // Browser Geolocation tracker to find user's physical GPS coordinates
  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      window.alert("Geolocation is not supported by your browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        if (mapInstance.current) {
          mapInstance.current.easeTo({
            center: [longitude, latitude],
            zoom: 14
          });
        } else {
          window.alert(`Your coordinates are: Lat ${latitude.toFixed(5)}, Lng ${longitude.toFixed(5)}. Activate Live Map to center.`);
        }
      },
      (error) => {
        window.alert(`Unable to retrieve location: ${error.message}`);
      }
    );
  };

  /**
   * 4. E-FIR GENERATOR
   * 
   * Pre-fills a detailed PDF-like legal report instantly and hosts download access.
   * Auto-drafting Commentary:
   * Auto-drafting E-FIRs compiles telemetry logs, geofence variables, hotel records, and
   * passport identifiers into a unified legal brief. This saves 15-20 minutes of manual compilation
   * per incident, letting law enforcement initiate search dispatches immediately.
   */
  const handleGenerateEfir = async (alertId) => {
    try {
      const res = await axios.post(`${BACKEND_URL}/api/efir`, { alertId });
      const efirText = res.data.efirText;

      setCurrentEfirText(efirText);
      setCurrentEfirId(alertId);
      setEfirModalOpen(true);
      
      // Update local state list
      setAlerts((prev) => prev.map((a) => a.alertId === alertId ? { ...a, efirFiled: true, status: "resolved" } : a));
    } catch (err) {
      console.error("E-FIR generation failed:", err);
    }
  };

  // Download prefilled E-FIR as text file
  const downloadEfirText = () => {
    const element = document.createElement("a");
    const file = new Blob([currentEfirText], {type: "text/plain"});
    element.href = URL.createObjectURL(file);
    element.download = `E-FIR_${currentEfirId}.txt`;
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  /**
   * 3. STATS BAR COUNTS DERIVATION
   * 
   * Why do counts compile from socket events vs REST?
   * On mount, REST APIs establish the baseline snapshot arrays.
   * During active operations, incoming WebSocket emissions (tourist_update, panic_alert, alert_resolved)
   * dynamically increment or decrement the active counts, giving dispatchers a lag-free overview
   * of the municipal safety grid without overloading databases.
   */
  const totalTourists = tourists.length;
  const activeAlertsCount = alerts.filter((a) => a.status === "critical" || a.status === "warning").length;
  const resolvedAlertsCount = alerts.filter((a) => a.status === "resolved").length;
  // Geofence breaches count red zones entries
  const geofenceBreaches = alerts.filter((a) => a.type === "red_zone" || a.type === "speed_anomaly").length;

  const selectedTourist = tourists.find((t) => t.touristId === selectedTouristId);
  const unresolvedAlerts = alerts.filter((a) => a.status === "critical" || a.status === "warning");

  return (
    <div className="h-screen w-screen bg-safequest-bg text-gray-100 flex flex-col font-sans overflow-hidden">
      
      {/* 3. TOP STATS BAR */}
      <div className="h-16 bg-slate-900 border-b border-safequest-border px-6 flex items-center justify-between z-10">
        <div className="flex items-center gap-3">
          <Shield className="text-blue-500 w-8 h-8 filter drop-shadow-blue-glow" />
          <h1 className="font-display text-xl font-bold tracking-tight">
            SafeQuest <span className="text-gray-400 font-light">Command Control</span>
          </h1>
        </div>

        {/* Counter cards updating on socket triggers */}
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-4 bg-slate-950/50 px-4 py-1.5 rounded-lg border border-safequest-border">
            <div className="flex flex-col">
              <span className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">Active Tourists</span>
              <span className="text-sm font-bold text-blue-400 flex items-center gap-1.5">
                <Users size={14} /> {totalTourists}
              </span>
            </div>
            <div className="h-6 w-px bg-safequest-border" />
            <div className="flex flex-col">
              <span className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">Active Warnings</span>
              <span className="text-sm font-bold text-red-400 flex items-center gap-1.5">
                <AlertTriangle size={14} /> {activeAlertsCount}
              </span>
            </div>
            <div className="h-6 w-px bg-safequest-border" />
            <div className="flex flex-col">
              <span className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">Resolved Cases</span>
              <span className="text-sm font-bold text-emerald-400 flex items-center gap-1.5">
                <CheckCircle size={14} /> {resolvedAlertsCount}
              </span>
            </div>
            <div className="h-6 w-px bg-safequest-border" />
            <div className="flex flex-col">
              <span className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">Geofence Breaches</span>
              <span className="text-sm font-bold text-orange-400 flex items-center gap-1.5">
                <Navigation size={14} /> {geofenceBreaches}
              </span>
            </div>
          </div>

          {/* Connection state HUD */}
          <div className="flex items-center gap-2">
            {socketConnected ? (
              <span className="flex items-center gap-1 text-xs text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded">
                <Wifi size={12} /> Live telemetry feed
              </span>
            ) : reconnecting ? (
              <span className="flex items-center gap-1 text-xs text-amber-400 bg-amber-500/10 px-2 py-1 rounded animate-pulse">
                <WifiOff size={12} /> Telemetry reconnecting...
              </span>
            ) : (
              <span className="flex items-center gap-1 text-xs text-red-400 bg-red-500/10 px-2 py-1 rounded">
                <WifiOff size={12} /> Server disconnected
              </span>
            )}

            <button 
              onClick={() => setSoundEnabled(!soundEnabled)} 
              className="p-2 hover:bg-slate-800 rounded-lg text-gray-400 hover:text-white transition"
              title={soundEnabled ? "Mute alarms" : "Unmute alarms"}
            >
              {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>
          </div>
        </div>
      </div>

      {/* DASHBOARD SPLIT VIEW CONTAINER */}
      <div className="flex-1 flex relative overflow-hidden">
        
        {/* LEFT PROFILE LISTING */}
        <aside className="w-80 bg-slate-950/80 border-r border-safequest-border p-4 flex flex-col gap-4 overflow-y-auto">
          <div className="flex justify-between items-center">
            <h2 className="font-display text-sm font-bold text-gray-300 flex items-center gap-2">
              <Activity size={16} className="text-blue-500" /> Active Tracking Feeds
            </h2>
            <button 
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="text-xs text-blue-400 hover:underline flex items-center gap-1"
            >
              Feed ({unresolvedAlerts.length})
            </button>
          </div>

          <div className="flex flex-col gap-2">
            {tourists.length === 0 ? (
              <div className="text-center text-xs text-gray-500 py-12">
                Waiting for incoming GPS telemetry logs...
              </div>
            ) : (
              tourists.map((t) => (
                <div 
                  key={t.touristId} 
                  onClick={() => setSelectedTouristId(t.touristId)}
                  className={`p-3 rounded-lg border cursor-pointer transition flex flex-col gap-1.5 ${
                    selectedTouristId === t.touristId 
                      ? "bg-slate-900 border-blue-500/40" 
                      : "bg-slate-900/30 border-white/[0.04] hover:border-white/[0.08]"
                  }`}
                >
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-bold text-white">{t.fullName}</span>
                    <span className={`text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded ${
                      t.status === "red" ? "bg-red-500/10 text-red-400" :
                      t.status === "orange" ? "bg-orange-500/10 text-orange-400" :
                      t.status === "yellow" ? "bg-amber-500/10 text-amber-400" : "bg-blue-500/10 text-blue-400"
                    }`}>
                      {t.status === "red" ? "SOS PANIC" :
                       t.status === "orange" ? "SILENT X3" :
                       t.status === "yellow" ? "ANOMALY" : "ALL CLEAR"}
                    </span>
                  </div>

                  <div className="flex justify-between text-[10px] text-gray-500">
                    <span>Passport: {t.passportNumber}</span>
                    <span>Lvl {t.level} ({t.xp} XP)</span>
                  </div>

                  {t.lastCoords && (
                    <div className="flex items-center gap-1 text-[9px] text-gray-400 font-mono mt-1">
                      <MapPin size={10} className="text-gray-500" /> {t.lastCoords.lat.toFixed(5)}, {t.lastCoords.lng.toFixed(5)}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </aside>

        {/* 1. CENTER LIVE MAP WITH Heatmap/Marker stacking */}
        <div className="flex-1 flex flex-col relative bg-slate-950">
          
            {/* MapLibre Canvas Wrapper */}

            {/* Canvas Wrapper */}
            <div className="flex-1 w-full h-full relative">


            {useMapbox ? (
              <div ref={mapContainer} className="w-full h-full" />
            ) : (
              /* Vector SVG projection canvas falling back */
              <div className="w-full h-full bg-[#0a0d16] relative">
                {/* SVG grid dots */}
                <div className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.03)_1px,transparent_0)] bg-[size:16px_16px]" />

                <svg viewBox="0 0 600 400" className="w-full h-full z-1 relative">
                  
                  {/* SVG: Zones Polygons */}
                  {zonesData.features.map((feature, idx) => {
                    const coords = feature.geometry.coordinates[0];
                    const points = coords.map((c) => {
                      const proj = project(c[0], c[1]);
                      return `${proj.x},${proj.y}`;
                    }).join(" ");

                    return (
                      <polygon 
                        key={idx}
                        points={points}
                        fill={feature.properties.fillColor}
                        fillOpacity={0.20}
                        stroke={feature.properties.fillColor}
                        strokeWidth="1.5"
                        strokeDasharray={feature.properties.type === "yellow" ? "3,3" : "none"}
                      />
                    );
                  })}

                  {/* SVG: Landmarks */}
                  {LANDMARKS.map((l) => {
                    const proj = project(l.coords.lng, l.coords.lat);
                    return (
                      <g key={l.id}>
                        <circle cx={proj.x} cy={proj.y} r="4.5" fill="#f8fafc" opacity="0.8" />
                        <circle cx={proj.x} cy={proj.y} r="8" fill="none" stroke="#cbd5e1" strokeWidth="0.5" opacity="0.4" />
                        <text x={proj.x + 8} y={proj.y + 3.5} fill="#64748b" fontSize="8" fontWeight="bold">
                          {l.name}
                        </text>
                      </g>
                    );
                  })}

                  {/* SVG: Heatmap cluster representations */}
                  {tourists.filter(t => t.lastCoords).map((t, idx) => {
                    const proj = project(t.lastCoords.lng, t.lastCoords.lat);
                    return (
                      <circle 
                        key={`heat-${idx}`}
                        cx={proj.x} 
                        cy={proj.y} 
                        r="32" 
                        fill="rgba(59, 130, 246, 0.05)" 
                        stroke="rgba(59, 130, 246, 0.15)"
                        strokeWidth="1"
                      />
                    );
                  })}

                  {/* SVG: Active Targets */}
                  {tourists.map((t) => {
                    if (!t.lastCoords) return null;
                    const proj = project(t.lastCoords.lng, t.lastCoords.lat);
                    
                    let markerColor = "#3b82f6";
                    if (t.status === "red") markerColor = "#ef4444";
                    else if (t.status === "orange") markerColor = "#ea580c";
                    else if (t.status === "yellow") markerColor = "#f59e0b";

                    const isPulsing = t.status === "red" || t.status === "orange";

                    return (
                      <g 
                        key={t.touristId} 
                        onClick={() => setSelectedTouristId(t.touristId)}
                        className="cursor-pointer"
                      >
                        {isPulsing && (
                          <circle cx={proj.x} cy={proj.y} r="15" fill="none" stroke={markerColor} strokeWidth="1.5">
                            <animate attributeName="r" values="5;16;5" dur="1.2s" repeatCount="indefinite" />
                            <animate attributeName="opacity" values="0.8;0;0.8" dur="1.2s" repeatCount="indefinite" />
                          </circle>
                        )}
                        <circle cx={proj.x} cy={proj.y} r="6" fill={markerColor} stroke="#fff" strokeWidth="1.5" />
                        <text x={proj.x + 8} y={proj.y - 8} fill="#f8fafc" fontSize="9" fontWeight="800">
                          {t.fullName}
                        </text>
                      </g>
                    );
                  })}
                </svg>

                {/* Compass HUD */}
                <div className="absolute bottom-6 right-6 text-slate-800">
                  <Compass size={48} className="animate-spin" style={{ animationDuration: "35s" }} />
                </div>
              </div>
            )}

            {/* TouristPopup Panel on map */}
            {selectedTourist && (
              <div className="absolute bottom-6 left-6 z-30 w-80 bg-slate-900/95 border border-blue-500/20 rounded-xl p-4 shadow-2xl backdrop-blur-md">
                <div className="flex justify-between items-start border-b border-safequest-border pb-2.5 mb-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-white">{selectedTourist.fullName}</h3>
                    <p className="text-[10px] text-gray-500">Subject Telemetry ID: {selectedTourist.touristId}</p>
                  </div>
                  <button 
                    onClick={() => setSelectedTouristId(null)} 
                    className="text-gray-500 hover:text-white text-base font-bold"
                  >
                    ×
                  </button>
                </div>

                <div className="flex flex-col gap-2 text-xs">
                  <div className="flex items-center gap-2.5 text-gray-300">
                    <User size={13} className="text-gray-500" />
                    <span>Passport: {selectedTourist.passportNumber} ({selectedTourist.nationality})</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-gray-300">
                    <Phone size={13} className="text-gray-500" />
                    <span>Contact: {selectedTourist.emergencyContactName} ({selectedTourist.emergencyContactPhone})</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-gray-300">
                    <Home size={13} className="text-gray-500" />
                    <span>Hotel Base: {selectedTourist.hotelName}</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-gray-300">
                    <Calendar size={13} className="text-gray-500" />
                    <span>Checkout: {selectedTourist.checkoutDate}</span>
                  </div>
                  
                  <div className="border-t border-safequest-border pt-2.5 mt-2 flex flex-col gap-1.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-gray-500">Gamification Status</span>
                      <span className="text-blue-400 font-semibold">Lvl {selectedTourist.level} ({selectedTourist.xp} XP)</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {selectedTourist.badges.map(b => (
                        <span key={b} className="text-[8px] bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded px-1.5 py-0.5 capitalize font-medium">
                          🏅 {b.replace("_", " ")}
                        </span>
                      ))}
                      {selectedTourist.badges.length === 0 && (
                        <span className="text-[10px] text-gray-500 italic">No credentials unlocked</span>
                      )}
                    </div>
                  </div>

                  <div className="border-t border-slate-800 pt-3 mt-3 flex justify-end">
                    <button
                      onClick={() => handleDeleteTourist(selectedTourist.touristId)}
                      className="px-3 py-1.5 rounded bg-red-650 hover:bg-red-600 text-white text-[11px] font-bold flex items-center gap-1.5 transition-colors border border-red-500/20"
                    >
                      <Trash2 size={12} />
                      Remove Account
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 2. RIGHT ALERT SIDEBAR */}
        <aside className={`absolute top-0 right-0 h-full w-96 bg-slate-900/95 border-l border-safequest-border p-4 shadow-2xl backdrop-blur flex flex-col gap-4 z-20 transform transition-transform duration-350 ease-out ${
          sidebarOpen && unresolvedAlerts.length > 0 ? "translate-x-0" : "translate-x-full"
        }`}>
          <div className="flex justify-between items-center border-b border-safequest-border pb-3">
            <h2 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <AlertTriangle className="text-red-500" size={16} /> Emergency Alarms ({unresolvedAlerts.length})
            </h2>
            <button 
              onClick={() => setSidebarOpen(false)}
              className="text-gray-500 hover:text-white text-lg font-bold"
            >
              ×
            </button>
          </div>

          <div className="flex-1 overflow-y-auto flex flex-col gap-3">
            {alerts.map((alert) => (
              <div 
                key={alert.alertId}
                className={`p-3 rounded-lg border transition-all duration-300 flex flex-col gap-2.5 ${
                  alert.status === "resolved" 
                    ? "bg-slate-950/20 border-white/[0.04] opacity-50 select-none grayscale" 
                    : alert.status === "critical"
                      ? "bg-slate-950/70 border-red-500/35 shadow-[0_0_12px_rgba(239,68,68,0.15)] pulse-critical"
                      : "bg-slate-950/70 border-amber-500/30 shadow-[0_0_10px_rgba(245,158,11,0.1)] pulse-warning"
                }`}
              >
                {/* Header info */}
                <div className="flex justify-between items-center">
                  <span className={`text-[8px] font-extrabold uppercase px-1.5 py-0.5 rounded ${
                    alert.status === "critical" ? "bg-red-500/10 text-red-400" : "bg-amber-500/10 text-amber-400"
                  }`}>
                    {alert.type.replace("_", " ")} Alert
                  </span>
                  <span className="text-[9px] text-gray-500 font-mono">
                    {new Date(alert.createdAt).toLocaleTimeString()}
                  </span>
                </div>

                {/* Profile placeholder and Name */}
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-slate-800 border border-white/5 flex items-center justify-center text-xs font-bold text-gray-400">
                    {alert.touristName.charAt(0)}
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-white">{alert.touristName}</h4>
                    <p className="text-[10px] text-gray-500 font-mono">ID: {alert.touristId}</p>
                  </div>
                </div>

                {/* Details */}
                <p className="text-xs text-gray-300 leading-normal bg-slate-950/60 p-2 rounded border border-white/[0.02]">
                  {alert.message}
                </p>

                {/* Actions */}
                {alert.status !== "resolved" && (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex gap-2">
                      <button 
                        onClick={() => handleDispatchUnit(alert)}
                        className="flex-1 bg-blue-600/10 hover:bg-blue-600/20 border border-blue-500/30 text-blue-400 text-[10px] font-bold py-1.5 rounded transition"
                      >
                        Dispatch Unit
                      </button>
                      {alert.status === "critical" && (
                        <button 
                          onClick={() => handleGenerateEfir(alert.alertId)}
                          className="flex-1 bg-red-600 text-white text-[10px] font-bold py-1.5 rounded hover:bg-red-700 transition"
                        >
                          Generate E-FIR
                        </button>
                      )}
                    </div>
                    <button 
                      onClick={() => handleResolveAlert(alert.alertId)}
                      className="w-full bg-emerald-600/10 hover:bg-emerald-600/20 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold py-1.5 rounded transition"
                    >
                      Mark Resolved
                    </button>
                  </div>
                )}

                {alert.status === "resolved" && (
                  <div className="flex items-center gap-1.5 text-[10px] text-emerald-400 font-medium">
                    <CheckCircle size={12} /> Closed {alert.efirFiled && " (E-FIR Filed)"}
                  </div>
                )}
              </div>
            ))}
          </div>
        </aside>

      </div>

      {/* 4. E-FIR RECORD PRE-VIEW MODAL */}
      {efirModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="bg-slate-900 border border-red-500/20 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-4 bg-slate-950 border-b border-safequest-border flex justify-between items-center">
              <h3 className="font-display text-sm font-bold text-red-500 flex items-center gap-2">
                <FileBadge /> Legal E-FIR Record Drafted
              </h3>
              <button 
                onClick={() => setEfirModalOpen(false)}
                className="text-gray-500 hover:text-white text-lg font-bold"
              >
                ×
              </button>
            </div>

            <div className="flex-1 p-6 overflow-y-auto bg-black/40 font-mono text-xs text-gray-300 leading-relaxed whitespace-pre-wrap select-all">
              {currentEfirText}
            </div>

            <div className="p-4 bg-slate-950 border-t border-safequest-border flex justify-end gap-3">
              <button 
                onClick={() => setEfirModalOpen(false)}
                className="bg-slate-800 hover:bg-slate-700 text-xs font-bold px-4 py-2 rounded-lg transition"
              >
                Dismiss
              </button>
              <button 
                onClick={downloadEfirText}
                className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold px-4 py-2 rounded-lg transition flex items-center gap-2"
              >
                <FileDown size={14} /> Download as .txt
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
