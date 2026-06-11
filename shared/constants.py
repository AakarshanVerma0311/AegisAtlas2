"""
SafeQuest Platform Shared Constants (Python)
Owner: AI Anomaly Team (P4 Core)
Built on: Day 1 of 7-Day Plan

Defines centralized parameters representing client ping intervals,
AI movement thresholds, and tourist XP awards.
"""

PING_INTERVAL_MS = 30000              # GPS telemetry interval (30s)
NO_MOVEMENT_THRESHOLD_MINUTES = 120   # Static duration (2h)
NO_MOVEMENT_RADIUS_METRES = 20        # Radius to identify static hold (20m)
ZONE_DENSITY_ALERT_PER_KM2 = 50       # Density trigger for yellow-to-red scaling
XP_PER_PING = 10                      # Green zone ping award
XP_PER_CHECKIN = 20                   # Landmark checkin award
XP_PER_MISSION = 50                   # Challenge completion bonus
