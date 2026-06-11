/**
 * SafeQuest Tourist Web App
 * Mobile-first tourist safety companion.
 * Connects to the same backend as the law enforcement dashboard.
 */

import React, { useState, useEffect, useRef } from "react";
import axios from "axios";
import { io } from "socket.io-client";
import zonesData from "../../shared/zones.geojson";
import chibiTouristImg from "./assets/chibi_tourist.png";

// Auto-detect backend: if running on a phone via LAN, use the server's LAN IP
// Vite exposes import.meta.env.VITE_BACKEND_URL for overrides, else falls back to same host:5000
const BACKEND_URL = import.meta.env.VITE_BACKEND_URL ||
  `${window.location.protocol}//${window.location.hostname}:5000`;

const ZONES_META = {
  safe:       { label: "🛡️ Safe Zone",       color: "#10b981", bg: "rgba(16,185,129,0.12)", border: "rgba(16,185,129,0.3)" },
  caution:    { label: "⚠️ Caution Area",    color: "#f59e0b", bg: "rgba(245,158,11,0.12)", border: "rgba(245,158,11,0.3)" },
  restricted: { label: "🚫 Restricted Zone", color: "#ef4444", bg: "rgba(239,68,68,0.15)",  border: "rgba(239,68,68,0.35)" },
  unknown:    { label: "📡 Locating...",      color: "#6b7280", bg: "rgba(107,114,128,0.1)", border: "rgba(107,114,128,0.2)" },
};

// Simple haversine distance (km)
function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Screens
const SCREEN = { REGISTER: "register", HOME: "home" };

export default function App() {
  const [screen, setScreen] = useState(SCREEN.REGISTER);
  const [tourist, setTourist] = useState(null);
  const [zoneKey, setZoneKey] = useState("unknown");
  const [isTracking, setIsTracking] = useState(false);
  const [isPinging, setIsPinging] = useState(false);
  const [lastPingedAt, setLastPingedAt] = useState(null);
  const [coords, setCoords] = useState(null);
  const [xp, setXp] = useState(0);
  const [level, setLevel] = useState(1);
  const [badges, setBadges] = useState([]);
  const [sosActive, setSosActive] = useState(false);
  const [sosConfirm, setSosConfirm] = useState(false);
  const [tab, setTab] = useState("map"); // map | status | sos
  const [sosLoading, setSosLoading] = useState(false);
  const [mapReady, setMapReady] = useState(false);

  const mapContainer = useRef(null);
  const mapInstance = useRef(null);
  const myMarker = useRef(null);
  const watchIdRef = useRef(null);
  const socketRef = useRef(null);

  // Load saved session
  useEffect(() => {
    const saved = localStorage.getItem("sq_tourist");
    if (saved) {
      const t = JSON.parse(saved);
      setTourist(t);
      setXp(t.xp || 0);
      setLevel(t.level || 1);
      setBadges(t.badges || []);
      setScreen(SCREEN.HOME);
    }
  }, []);

  // Socket for real-time feedback from backend
  useEffect(() => {
    if (!tourist) return;
    const socket = io(BACKEND_URL, { reconnectionAttempts: 5 });
    socketRef.current = socket;
    socket.on("tourist_update", (data) => {
      if (data.touristId !== tourist.touristId) return;
      setXp(data.xp);
      setLevel(data.level);
      setBadges(data.badges || []);
      // Derive zone from status
      if (data.status === "red" || data.status === "orange") setZoneKey("restricted");
      else if (data.status === "yellow") setZoneKey("caution");
      else if (data.status === "blue") setZoneKey("safe");
      // Persist
      const updated = { ...tourist, xp: data.xp, level: data.level, badges: data.badges };
      localStorage.setItem("sq_tourist", JSON.stringify(updated));
    });
    socket.on("tourist_deleted", (deletedTouristId) => {
      if (deletedTouristId === tourist.touristId) {
        localStorage.removeItem("sq_tourist");
        window.alert("Your registration has been removed by the command center.");
        window.location.reload();
      }
    });
    return () => socket.disconnect();
  }, [tourist]);

  // Init Leaflet Map — runs on mount and when screen changes to ensure container ref exists
  useEffect(() => {
    if (!mapContainer.current || mapInstance.current) return;
    import("leaflet").then((mod) => {
      const L = mod.default || mod;
      
      // Import Leaflet CSS dynamically
      import("leaflet/dist/leaflet.css");

      const map = L.map(mapContainer.current, {
        center: [30.3564, 76.3647],
        zoom: 13,
        zoomControl: false
      });
      mapInstance.current = map;

      // OSM Tile Server Option B - CartoDB Positron
      L.tileLayer("https://cartodb-basemaps-a.global.ssl.fastly.net/light_all/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://carto.com/">CartoDB</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      }).addTo(map);

      // Add safety zones from GeoJSON
      L.geoJSON(zonesData, {
        style: (feature) => ({
          fillColor: feature.properties.fillColor,
          fillOpacity: 0.2,
          color: feature.properties.fillColor,
          weight: 2,
          opacity: 0.8
        })
      }).addTo(map);

      setMapReady(true);
    });
  }, [screen]);

  // Handle resizing map when switching back to the map tab
  useEffect(() => {
    if (tab === "map" && mapInstance.current) {
      setTimeout(() => {
        mapInstance.current.invalidateSize();
      }, 50);
    }
  }, [tab]);

  // Update my marker whenever coords change
  useEffect(() => {
    if (!mapReady || !coords || !mapInstance.current) return;
    import("leaflet").then((mod) => {
      const L = mod.default || mod;
      const pos = [coords.lat, coords.lng];
      
      const color = ZONES_META[zoneKey]?.color || "#3b82f6";
      const icon = L.divIcon({
        className: 'custom-tourist-icon',
        html: `<div style="
          width:38px; height:38px; border-radius:50%;
          border: 2px solid ${color};
          background:#0f172a;
          box-shadow: 0 0 6px ${color};
          display: flex; align-items: center; justify-content: center;
          overflow: hidden;
        ">
          <img src="${chibiTouristImg}" style="width:34px; height:34px; border-radius:50%; object-fit: contain;" />
        </div>`,
        iconSize: [38, 38],
        iconAnchor: [19, 19]
      });

      if (myMarker.current) {
        myMarker.current.setLatLng(pos);
        myMarker.current.setIcon(icon);
      } else {
        myMarker.current = L.marker(pos, { icon }).addTo(mapInstance.current);
      }
      mapInstance.current.setView(pos, 15);
    });
  }, [coords, mapReady, zoneKey]);

  // Ping backend with coords
  const pingCoords = async (lat, lng) => {
    if (!tourist) return;
    try {
      await axios.post(`${BACKEND_URL}/api/ping`, {
        touristId: tourist.touristId,
        lat, lng,
        timestamp: Date.now(),
      });
      setLastPingedAt(new Date());
      setCoords({ lat, lng });
    } catch (e) {
      console.warn("Ping failed:", e.message);
    }
  };

  // Toggle live tracking
  const toggleTracking = () => {
    if (isTracking) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
      setIsTracking(false);
    } else {
      if (!navigator.geolocation) return;
      setIsTracking(true);
      setIsPinging(true);
      watchIdRef.current = navigator.geolocation.watchPosition(
        async (pos) => {
          setIsPinging(false);
          await pingCoords(pos.coords.latitude, pos.coords.longitude);
        },
        (err) => { console.warn(err); setIsPinging(false); },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
      );
    }
  };

  // SOS — always works; fetches location on-demand if not already known
  const triggerSOS = async () => {
    if (!tourist) return;
    setSosConfirm(false);
    setSosLoading(true);

    const sendPanic = async (lat, lng) => {
      setSosLoading(false);
      setSosActive(true);
      if (lat && lng) setCoords({ lat, lng });
      try {
        await axios.post(`${BACKEND_URL}/api/panic`, {
          touristId: tourist.touristId,
          lat: lat ?? 30.3564,
          lng: lng ?? 76.3647,
        });
      } catch (e) {
        console.error("SOS dispatch failed:", e);
      }
    };

    if (coords) {
      await sendPanic(coords.lat, coords.lng);
    } else if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => sendPanic(pos.coords.latitude, pos.coords.longitude),
        async () => sendPanic(null, null), // send anyway with fallback coords
        { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 }
      );
    } else {
      await sendPanic(null, null);
    }
  };

  const cancelSOS = async () => {
    if (!tourist) return;
    setSosActive(false);
    try {
      await axios.post(`${BACKEND_URL}/api/panic/cancel`, {
        touristId: tourist.touristId
      });
    } catch (e) {
      console.error("Cancel SOS failed:", e);
    }
  };

  if (screen === SCREEN.REGISTER) {
    return <RegisterScreen onRegister={(t) => { setTourist(t); setScreen(SCREEN.HOME); }} />;
  }

  const zone = ZONES_META[zoneKey];

  return (
    <div style={styles.shell}>
      {/* HEADER */}
      <header style={styles.header}>
        <div style={styles.headerLeft}>
          <span style={styles.headerIcon}>🛡️</span>
          <div>
            <div style={styles.headerTitle}>SafeQuest</div>
            <div style={styles.headerSub}>Welcome, {tourist?.fullName?.split(" ")[0]}</div>
          </div>
        </div>
        <div style={{ ...styles.zonePill, background: zone.bg, border: `1px solid ${zone.border}`, color: zone.color }}>
          {zone.label}
        </div>
      </header>

      {/* BODY */}
      <main style={styles.body}>

        {/* MAP — always in DOM so MapLibre container ref is always valid */}
        <div style={{ ...styles.mapTab, display: tab === "map" ? "block" : "none" }}>
          <div ref={mapContainer} style={styles.map} />

          {/* Location Toggle Overlay */}
          <button
            onClick={toggleTracking}
            style={{
              ...styles.trackBtn,
              background: isTracking ? "rgba(16,185,129,0.85)" : "rgba(15,23,42,0.9)",
              border: isTracking ? "1px solid rgba(16,185,129,0.6)" : "1px solid rgba(255,255,255,0.1)",
              color: isTracking ? "#6ee7b7" : "#94a3b8",
            }}
          >
            <span style={{
              display: "inline-block", width: 8, height: 8, borderRadius: "50%",
              background: isTracking ? "#10b981" : "#4b5563",
              boxShadow: isTracking ? "0 0 0 3px rgba(16,185,129,0.3)" : "none",
              animation: isTracking && !isPinging ? "pulse 2s infinite" : "none",
              marginRight: 6,
            }} />
            {isTracking ? (isPinging ? "Acquiring GPS…" : "Live · Tap to stop") : "Share Location"}
          </button>

          {/* Last update chip */}
          {lastPingedAt && isTracking && (
            <div style={styles.lastPing}>
              📍 {lastPingedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </div>
          )}

          {/* Coords display */}
          {coords && (
            <div style={styles.coordsChip}>
              {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
            </div>
          )}
        </div>

        {/* STATUS TAB */}
        {tab === "status" && (
          <div style={styles.statusTab}>
            {/* XP Card */}
            <div style={styles.card}>
              <div style={styles.cardLabel}>Your Progress</div>
              <div style={styles.xpRow}>
                <div style={styles.levelBadge}>Lv {level}</div>
                <div style={{ flex: 1 }}>
                  <div style={styles.xpBar}>
                    <div style={{ ...styles.xpFill, width: `${(xp % 100)}%` }} />
                  </div>
                  <div style={styles.xpText}>{xp} XP · {100 - (xp % 100)} XP to next level</div>
                </div>
              </div>
            </div>

            {/* Zone card */}
            <div style={{ ...styles.card, background: zone.bg, border: `1px solid ${zone.border}` }}>
              <div style={{ ...styles.cardLabel, color: zone.color }}>Current Zone</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: zone.color, marginTop: 4 }}>{zone.label}</div>
              <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 6 }}>
                {zoneKey === "safe" && "You're in a monitored safe zone. XP is being accumulated."}
                {zoneKey === "caution" && "Proceed with care. Emergency services are aware of your position."}
                {zoneKey === "restricted" && "⚠️ You have entered a restricted area. Please move to a safe zone immediately."}
                {zoneKey === "unknown" && "Enable location sharing to determine your safety zone."}
              </div>
            </div>

            {/* Badges */}
            <div style={styles.card}>
              <div style={styles.cardLabel}>Badges Earned</div>
              {badges.length === 0 ? (
                <div style={styles.emptyBadges}>Share your location to start earning badges</div>
              ) : (
                <div style={styles.badgeGrid}>
                  {badges.map((b) => (
                    <div key={b} style={styles.badge}>
                      <div style={styles.badgeIcon}>
                        {b === "safe_traveller" ? "🛡️" : b === "zone_explorer" ? "🧭" : b === "first_checkin" ? "📍" : "🏅"}
                      </div>
                      <div style={styles.badgeName}>{b.replace(/_/g, " ")}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Profile */}
            <div style={styles.card}>
              <div style={styles.cardLabel}>Your Profile</div>
              <div style={styles.profileRow}><span style={styles.profileKey}>Name</span><span style={styles.profileVal}>{tourist?.fullName}</span></div>
              <div style={styles.profileRow}><span style={styles.profileKey}>Passport</span><span style={styles.profileVal}>{tourist?.passportNumber}</span></div>
              <div style={styles.profileRow}><span style={styles.profileKey}>Nationality</span><span style={styles.profileVal}>{tourist?.nationality}</span></div>
              <div style={styles.profileRow}><span style={styles.profileKey}>Hotel</span><span style={styles.profileVal}>{tourist?.hotelName}</span></div>
              <button
                style={styles.logoutBtn}
                onClick={() => { localStorage.removeItem("sq_tourist"); window.location.reload(); }}
              >
                Sign out
              </button>
            </div>
          </div>
        )}

        {/* SOS TAB */}
        {tab === "sos" && (
          <div style={styles.sosTab}>
            {sosActive ? (
              <div style={styles.sosActiveCard}>
                <div style={styles.sosPulse} />
                <div style={styles.sosActiveTitle}>🚨 SOS Sent</div>
                <div style={styles.sosActiveDesc}>
                  Emergency services have been notified of your location. Help is on the way.
                </div>
                <div style={styles.sosCoords}>
                  {coords ? `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}` : "Location unavailable"}
                </div>
                <button style={styles.sosCancelBtn} onClick={cancelSOS}>
                  Cancel Alert
                </button>
              </div>
            ) : (
              <>
                <div style={styles.sosWarning}>
                  <div style={styles.sosWarningTitle}>Emergency SOS</div>
                  <div style={styles.sosWarningDesc}>
                    Press the button below only in a genuine emergency. This will alert the law enforcement command center with your live coordinates.
                  </div>
                </div>

                {sosLoading ? (
                  <div style={{ textAlign: "center", color: "#f87171" }}>
                    <div style={{ fontSize: 32, marginBottom: 8 }}>📡</div>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>Getting your location…</div>
                    <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>Sending alert to command center</div>
                  </div>
                ) : !sosConfirm ? (
                  <button style={styles.sosBigBtn} onClick={() => setSosConfirm(true)}>
                    <span style={styles.sosBtnInner}>SOS</span>
                    <span style={styles.sosBtnSub}>Tap to confirm</span>
                  </button>
                ) : (
                  <div style={styles.confirmBox}>
                    <div style={styles.confirmText}>Are you sure? This will alert emergency services immediately.</div>
                    <div style={styles.confirmBtns}>
                      <button style={styles.confirmNo} onClick={() => setSosConfirm(false)}>Cancel</button>
                      <button style={styles.confirmYes} onClick={triggerSOS}>🚨 Send SOS Now</button>
                    </div>
                  </div>
                )}

                <div style={styles.emergencyNumbers}>
                  <div style={styles.numTitle}>Emergency Numbers</div>
                  <a href="tel:100" style={styles.numRow}><span>👮 Police</span><span style={styles.numBold}>100</span></a>
                  <a href="tel:108" style={styles.numRow}><span>🚑 Ambulance</span><span style={styles.numBold}>108</span></a>
                  <a href="tel:101" style={styles.numRow}><span>🚒 Fire</span><span style={styles.numBold}>101</span></a>
                </div>
              </>
            )}
          </div>
        )}
      </main>

      {/* BOTTOM NAV */}
      <nav style={styles.nav}>
        {[
          { id: "map",    icon: "🗺️", label: "Map" },
          { id: "status", icon: "📊", label: "Status" },
          { id: "sos",    icon: "🆘", label: "SOS" },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              ...styles.navBtn,
              color: tab === t.id ? "#3b82f6" : "#4b5563",
              borderTop: tab === t.id ? "2px solid #3b82f6" : "2px solid transparent",
            }}
          >
            <span style={styles.navIcon}>{t.icon}</span>
            <span style={styles.navLabel}>{t.label}</span>
          </button>
        ))}
      </nav>

      <style>{`
        @keyframes pulse {
          0%, 100% { box-shadow: 0 0 0 3px rgba(16,185,129,0.3); }
          50% { box-shadow: 0 0 0 7px rgba(16,185,129,0.1); }
        }
        @keyframes sosPulse {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.15); opacity: 0.7; }
        }
      `}</style>
    </div>
  );
}

/* ─── Registration Screen ─────────────────────────────────── */
function RegisterScreen({ onRegister }) {
  const [form, setForm] = useState({
    fullName: "", passportNumber: "", nationality: "",
    emergencyContactName: "", emergencyContactPhone: "",
    hotelName: "", checkoutDate: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true); setError("");
    try {
      const res = await axios.post(`${BACKEND_URL}/api/register`, form);
      const tourist = { ...form, touristId: res.data.touristId, qrToken: res.data.qrToken, xp: 0, level: 1, badges: [] };
      localStorage.setItem("sq_tourist", JSON.stringify(tourist));
      onRegister(tourist);
    } catch (err) {
      setError(err.response?.data?.error || "Registration failed. Is the server running?");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={reg.shell}>
      <div style={reg.top}>
        <div style={reg.logo}>🛡️</div>
        <div style={reg.title}>SafeQuest</div>
        <div style={reg.sub}>Tourist Safety Companion · Patiala</div>
      </div>
      <form style={reg.form} onSubmit={submit}>
        <div style={reg.sectionLabel}>Personal Details</div>
        {[
          ["fullName", "Full Name", "text", "Jane Doe"],
          ["passportNumber", "Passport Number", "text", "A1234567"],
          ["nationality", "Nationality", "text", "Indian"],
        ].map(([k, label, type, ph]) => (
          <div key={k} style={reg.field}>
            <label style={reg.label}>{label}</label>
            <input style={reg.input} type={type} placeholder={ph} value={form[k]} onChange={set(k)} required />
          </div>
        ))}

        <div style={{ ...reg.sectionLabel, marginTop: 16 }}>Emergency Contact</div>
        {[
          ["emergencyContactName", "Contact Name", "text", "John Doe"],
          ["emergencyContactPhone", "Contact Phone", "tel", "+91-98765-43210"],
        ].map(([k, label, type, ph]) => (
          <div key={k} style={reg.field}>
            <label style={reg.label}>{label}</label>
            <input style={reg.input} type={type} placeholder={ph} value={form[k]} onChange={set(k)} required />
          </div>
        ))}

        <div style={{ ...reg.sectionLabel, marginTop: 16 }}>Stay Details</div>
        {[
          ["hotelName", "Hotel / Accommodation", "text", "Hotel Patiala Regency"],
          ["checkoutDate", "Checkout Date", "date", ""],
        ].map(([k, label, type, ph]) => (
          <div key={k} style={reg.field}>
            <label style={reg.label}>{label}</label>
            <input style={reg.input} type={type} placeholder={ph} value={form[k]} onChange={set(k)} required />
          </div>
        ))}

        {error && <div style={reg.error}>{error}</div>}
        <button style={reg.submit} type="submit" disabled={loading}>
          {loading ? "Registering…" : "Register & Enter SafeQuest →"}
        </button>
        <div style={reg.disclaimer}>
          Your data is shared with Patiala law enforcement for your safety only.
        </div>
      </form>
    </div>
  );
}

/* ─── Styles ─────────────────────────────────────────────── */
const styles = {
  shell: { display: "flex", flexDirection: "column", height: "100%", background: "#080c15" },
  header: {
    display: "flex", alignItems: "center", justifyContent: "space-between",
    padding: "12px 16px", background: "#0d1220",
    borderBottom: "1px solid rgba(255,255,255,0.06)", flexShrink: 0,
  },
  headerLeft: { display: "flex", alignItems: "center", gap: 10 },
  headerIcon: { fontSize: 24 },
  headerTitle: { fontSize: 16, fontWeight: 700, fontFamily: "'Outfit', sans-serif", color: "#f1f5f9" },
  headerSub: { fontSize: 11, color: "#64748b" },
  zonePill: { fontSize: 10, fontWeight: 700, padding: "4px 10px", borderRadius: 20 },
  body: { flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" },

  /* Map */
  mapTab: { flex: 1, position: "relative", overflow: "hidden" },
  map: { width: "100%", height: "100%" },
  trackBtn: {
    position: "absolute", top: 12, left: 12, zIndex: 10,
    padding: "8px 14px", borderRadius: 10, fontSize: 12, fontWeight: 600,
    display: "flex", alignItems: "center", cursor: "pointer",
    backdropFilter: "blur(8px)", transition: "all 0.2s",
  },
  lastPing: {
    position: "absolute", top: 12, right: 12, zIndex: 10,
    background: "rgba(13,18,32,0.85)", border: "1px solid rgba(16,185,129,0.2)",
    color: "#10b981", fontSize: 10, padding: "6px 10px", borderRadius: 8,
    backdropFilter: "blur(8px)",
  },
  coordsChip: {
    position: "absolute", bottom: 16, left: "50%", transform: "translateX(-50%)",
    background: "rgba(13,18,32,0.85)", border: "1px solid rgba(255,255,255,0.08)",
    color: "#64748b", fontSize: 10, fontFamily: "monospace", padding: "6px 12px",
    borderRadius: 20, backdropFilter: "blur(8px)", zIndex: 10,
  },

  /* Status tab */
  statusTab: { flex: 1, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 12 },
  card: {
    background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
    borderRadius: 14, padding: "14px 16px",
  },
  cardLabel: { fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, color: "#475569", marginBottom: 8 },
  xpRow: { display: "flex", alignItems: "center", gap: 12 },
  levelBadge: {
    background: "linear-gradient(135deg,#1d4ed8,#3b82f6)", color: "#fff",
    fontWeight: 800, fontSize: 13, padding: "6px 12px", borderRadius: 8,
    fontFamily: "'Outfit',sans-serif",
  },
  xpBar: { height: 6, borderRadius: 3, background: "rgba(255,255,255,0.08)", overflow: "hidden", marginBottom: 4 },
  xpFill: { height: "100%", background: "linear-gradient(90deg,#3b82f6,#6366f1)", borderRadius: 3, transition: "width 0.6s ease" },
  xpText: { fontSize: 10, color: "#64748b" },
  emptyBadges: { fontSize: 12, color: "#475569", textAlign: "center", padding: "12px 0" },
  badgeGrid: { display: "flex", flexWrap: "wrap", gap: 10, marginTop: 4 },
  badge: { display: "flex", flexDirection: "column", alignItems: "center", gap: 4, width: 68 },
  badgeIcon: { fontSize: 28 },
  badgeName: { fontSize: 9, color: "#94a3b8", textAlign: "center", textTransform: "capitalize" },
  profileRow: { display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid rgba(255,255,255,0.05)", fontSize: 13 },
  profileKey: { color: "#64748b" },
  profileVal: { color: "#e2e8f0", fontWeight: 500, maxWidth: "55%", textAlign: "right", wordBreak: "break-word" },
  logoutBtn: {
    marginTop: 14, width: "100%", padding: "10px 0", borderRadius: 8,
    background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.2)",
    color: "#f87171", fontSize: 13, fontWeight: 600, cursor: "pointer",
  },

  /* SOS tab */
  sosTab: { flex: 1, overflowY: "auto", padding: 20, display: "flex", flexDirection: "column", alignItems: "center", gap: 20 },
  sosWarning: {
    background: "rgba(239,68,68,0.07)", border: "1px solid rgba(239,68,68,0.2)",
    borderRadius: 14, padding: 16, width: "100%",
  },
  sosWarningTitle: { fontSize: 16, fontWeight: 700, color: "#ef4444", marginBottom: 6, fontFamily: "'Outfit',sans-serif" },
  sosWarningDesc: { fontSize: 13, color: "#94a3b8", lineHeight: 1.6 },
  sosBigBtn: {
    width: 140, height: 140, borderRadius: "50%",
    background: "radial-gradient(circle, #ef4444 0%, #b91c1c 100%)",
    border: "4px solid #f87171",
    boxShadow: "0 0 0 12px rgba(239,68,68,0.15), 0 0 40px rgba(239,68,68,0.3)",
    display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
    cursor: "pointer", transition: "transform 0.1s",
    flexShrink: 0,
  },
  sosBtnInner: { fontSize: 28, fontWeight: 900, color: "#fff", fontFamily: "'Outfit',sans-serif", letterSpacing: 2 },
  sosBtnSub: { fontSize: 9, color: "rgba(255,255,255,0.7)", marginTop: 2 },
  confirmBox: {
    background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)",
    borderRadius: 14, padding: 20, width: "100%", textAlign: "center",
  },
  confirmText: { fontSize: 14, color: "#fca5a5", marginBottom: 16, lineHeight: 1.5 },
  confirmBtns: { display: "flex", gap: 10 },
  confirmNo: {
    flex: 1, padding: "12px 0", borderRadius: 8,
    background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)",
    color: "#94a3b8", fontSize: 14, fontWeight: 600, cursor: "pointer",
  },
  confirmYes: {
    flex: 1, padding: "12px 0", borderRadius: 8,
    background: "#ef4444", border: "none",
    color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer",
  },
  sosActiveCard: {
    background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)",
    borderRadius: 20, padding: 28, width: "100%", textAlign: "center",
    display: "flex", flexDirection: "column", alignItems: "center", gap: 12,
  },
  sosPulse: {
    width: 64, height: 64, borderRadius: "50%",
    background: "#ef4444",
    animation: "sosPulse 1.2s ease-in-out infinite",
    boxShadow: "0 0 0 16px rgba(239,68,68,0.2)",
  },
  sosActiveTitle: { fontSize: 22, fontWeight: 800, color: "#ef4444", fontFamily: "'Outfit',sans-serif" },
  sosActiveDesc: { fontSize: 14, color: "#fca5a5", lineHeight: 1.6 },
  sosCoords: { fontSize: 11, fontFamily: "monospace", color: "#64748b", background: "rgba(0,0,0,0.3)", padding: "4px 10px", borderRadius: 6 },
  sosCancelBtn: {
    marginTop: 8, padding: "10px 24px", borderRadius: 8,
    background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.1)",
    color: "#94a3b8", fontSize: 13, fontWeight: 600, cursor: "pointer",
  },
  emergencyNumbers: {
    background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
    borderRadius: 14, padding: 16, width: "100%",
  },
  numTitle: { fontSize: 10, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: 1, marginBottom: 10 },
  numRow: {
    display: "flex", justifyContent: "space-between", alignItems: "center",
    padding: "10px 0", borderBottom: "1px solid rgba(255,255,255,0.05)",
    fontSize: 14, color: "#e2e8f0", textDecoration: "none",
  },
  numBold: { fontWeight: 700, color: "#3b82f6", fontSize: 18, fontFamily: "'Outfit',sans-serif" },

  /* Bottom nav */
  nav: {
    display: "flex", background: "#0d1220", borderTop: "1px solid rgba(255,255,255,0.06)",
    flexShrink: 0,
  },
  navBtn: { flex: 1, display: "flex", flexDirection: "column", alignItems: "center", padding: "10px 0", background: "none", cursor: "pointer", transition: "color 0.15s" },
  navIcon: { fontSize: 20 },
  navLabel: { fontSize: 10, fontWeight: 600, marginTop: 2 },
};

const reg = {
  shell: { height: "100%", overflowY: "auto", background: "#080c15", display: "flex", flexDirection: "column" },
  top: { padding: "36px 24px 20px", textAlign: "center" },
  logo: { fontSize: 48, marginBottom: 8 },
  title: { fontSize: 28, fontWeight: 800, fontFamily: "'Outfit',sans-serif", color: "#f1f5f9" },
  sub: { fontSize: 13, color: "#64748b", marginTop: 4 },
  form: { padding: "0 20px 32px", display: "flex", flexDirection: "column", gap: 8 },
  sectionLabel: { fontSize: 10, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: 1, marginTop: 4 },
  field: { display: "flex", flexDirection: "column", gap: 4 },
  label: { fontSize: 12, color: "#94a3b8", fontWeight: 500 },
  input: {
    background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.09)",
    borderRadius: 10, padding: "11px 14px", color: "#f1f5f9", fontSize: 14,
    outline: "none", width: "100%",
  },
  error: { background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 8, padding: "10px 14px", color: "#f87171", fontSize: 13 },
  submit: {
    marginTop: 8, padding: "14px 0", borderRadius: 12,
    background: "linear-gradient(135deg,#1d4ed8,#3b82f6)", border: "none",
    color: "#fff", fontSize: 15, fontWeight: 700, cursor: "pointer",
    fontFamily: "'Outfit',sans-serif", letterSpacing: 0.3,
  },
  disclaimer: { fontSize: 11, color: "#334155", textAlign: "center", lineHeight: 1.5, marginTop: 4 },
};
