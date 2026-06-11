/**
 * SafeQuest Achievements & XP Screen
 * 
 * Houses the gamification layer of the app.
 * Features:
 * 1. Current level indicator and XP numerical counters
 * 2. Visual Level progress bar (showing distance to next level)
 * 3. Achievement grid showing unlocked (vibrant) and locked (faded) badges
 * 4. XP scoring rule summary panel
 */

import React from "react";
import { StyleSheet, Text, View, ScrollView } from "react-native";
import constants from "../../shared/constants.json";
const { BADGES } = constants;

export default function XPBadgesScreen({ xp = 0, level = 1, unlockedBadges = [] }) {
  // Level threshold calculation (+100 XP per level, e.g. Level 1: 0-99 XP, Level 2: 100-199 XP)
  const baseLevelXp = (level - 1) * 100;
  const nextLevelXp = level * 100;
  const currentProgressXp = xp - baseLevelXp;
  const progressPercent = Math.min(Math.max((currentProgressXp / 100) * 100, 0), 100);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Safety Achievements</Text>
      <Text style={styles.subtitle}>Maintain your safety pings, visit local landmarks, and claim travel badges.</Text>

      {/* LEVEL CARD */}
      <View style={styles.levelCard}>
        <View style={styles.levelRow}>
          <View>
            <Text style={styles.levelLabel}>Current rank</Text>
            <Text style={styles.levelTitle}>Level {level} Explorer</Text>
          </View>
          <View style={styles.levelBadgeContainer}>
            <Text style={styles.levelBadgeText}>🛡️</Text>
          </View>
        </View>

        {/* PROGRESS BAR */}
        <View style={styles.progressContainer}>
          <View style={styles.progressHeader}>
            <Text style={styles.progressLabel}>{currentProgressXp} / 100 XP to next rank</Text>
            <Text style={styles.progressLabel}>{Math.round(progressPercent)}%</Text>
          </View>
          <View style={styles.trackBar}>
            <View style={[styles.progressBar, { width: `${progressPercent}%` }]} />
          </View>
        </View>
      </View>

      {/* GAMIFICATION PSYCHOLOGY CORNER */}
      {/**
       * GAMIFICATION PSYCHOLOGY EXPLANATION
       * 
       * Why do we use rewards (+10/20/50 XP) and avoid negative penalties (0 XP for Yellow/Caution zones)
       * rather than imposing point deductions?
       * 
       * 1. Positive Reinforcement: Rewards activate the brain's dopamine pathways, creating feelings of
       *    accomplishment. Tourists are motivated to keep the app active and continue checking in to level up.
       * 2. Avoidance Behavior: Imposing point deductions for entering caution zones feels punitive.
       *    If a user is fined, their logical reaction is to disable the app's location tracking or uninstall it.
       *    Once a user silences the app, authorities lose all real-time safety visibility, which destroys the platform's
       *    core civic goal. Thus, we nudge with zero-points inside caution zones rather than penalizing.
       */}
      <View style={styles.psychologyBox}>
        <Text style={styles.psychologyTitle}>💡 SafeQuest Philosophy</Text>
        <Text style={styles.psychologyDesc}>
          We reward proactive safety habits rather than punishing accidental caution-zone detours. Positive reinforcement keeps you secure and our command desk informed!
        </Text>
      </View>

      {/* BADGES GRID */}
      <Text style={styles.sectionHeader}>Unlocked Medals</Text>
      <View style={styles.badgeGrid}>
        {Object.values(BADGES).map((badge) => {
          const isUnlocked = unlockedBadges.includes(badge.id);
          return (
            <View 
              key={badge.id} 
              style={[
                styles.badgeCard,
                !isUnlocked && styles.badgeLockedCard
              ]}
            >
              <Text style={[styles.badgeIcon, !isUnlocked && styles.badgeLockedIcon]}>
                {badge.icon === "map-pin" ? "📍" :
                 badge.icon === "compass" ? "🧭" :
                 badge.icon === "shield-checkmark" ? "🛡️" :
                 badge.icon === "ribbon" ? "🎗️" : "🔥"}
              </Text>
              <Text style={[styles.badgeTitle, !isUnlocked && styles.badgeLockedText]}>
                {badge.title}
              </Text>
              <Text style={styles.badgeDesc}>{badge.desc}</Text>
              
              <View style={[
                styles.statusPill,
                isUnlocked ? styles.unlockedPill : styles.lockedPill
              ]}>
                <Text style={styles.statusPillText}>
                  {isUnlocked ? "UNLOCKED" : "LOCKED"}
                </Text>
              </View>
            </View>
          );
        })}
      </View>

      {/* RULES SUMMARY PANEL */}
      <View style={styles.rulesCard}>
        <Text style={styles.rulesTitle}>Scoring System</Text>
        
        <View style={styles.ruleRow}>
          <Text style={styles.ruleName}>🟢 Ping in Green Zone</Text>
          <Text style={styles.rulePoints}>+10 XP</Text>
        </View>
        <View style={styles.ruleRow}>
          <Text style={styles.ruleName}>🟡 Ping in Caution Zone</Text>
          <Text style={styles.rulePoints}>+0 XP</Text>
        </View>
        <View style={styles.ruleRow}>
          <Text style={styles.ruleName}>🏛️ Landmark Check-In</Text>
          <Text style={styles.rulePoints}>+20 XP</Text>
        </View>
        <View style={styles.ruleRow}>
          <Text style={styles.ruleName}>🎯 Daily Mission Complete</Text>
          <Text style={styles.rulePoints}>+50 XP</Text>
        </View>
      </View>

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 24,
    backgroundColor: "#080b11",
    flexGrow: 1
  },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    color: "#fff",
    marginBottom: 8
  },
  subtitle: {
    fontSize: 13,
    color: "#94a3b8",
    lineHeight: 18,
    marginBottom: 20
  },
  levelCard: {
    backgroundColor: "rgba(59, 130, 246, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(59, 130, 246, 0.25)",
    borderRadius: 12,
    padding: 16,
    marginBottom: 16
  },
  levelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16
  },
  levelLabel: {
    fontSize: 11,
    color: "#cbd5e1",
    textTransform: "uppercase",
    fontWeight: "bold",
    letterSpacing: 0.5
  },
  levelTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#fff",
    marginTop: 2
  },
  levelBadgeContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.05)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)"
  },
  levelBadgeText: {
    fontSize: 20
  },
  progressContainer: {
    marginTop: 4
  },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 6
  },
  progressLabel: {
    fontSize: 10,
    color: "#cbd5e1",
    fontWeight: "600"
  },
  trackBar: {
    height: 8,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderRadius: 4,
    overflow: "hidden"
  },
  progressBar: {
    height: "100%",
    backgroundColor: "#3b82f6",
    borderRadius: 4
  },
  psychologyBox: {
    backgroundColor: "rgba(255, 255, 255, 0.02)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    borderRadius: 10,
    padding: 12,
    marginBottom: 20
  },
  psychologyTitle: {
    fontSize: 12,
    fontWeight: "bold",
    color: "#3b82f6",
    marginBottom: 4
  },
  psychologyDesc: {
    fontSize: 11,
    color: "#94a3b8",
    lineHeight: 16
  },
  sectionHeader: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#fff",
    marginBottom: 12,
    marginTop: 8
  },
  badgeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 24
  },
  badgeCard: {
    width: "48%",
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.3)",
    padding: 12,
    alignItems: "center"
  },
  badgeLockedCard: {
    borderColor: "rgba(255,255,255,0.06)",
    opacity: 0.4
  },
  badgeIcon: {
    fontSize: 32,
    marginBottom: 6
  },
  badgeLockedIcon: {
    opacity: 0.3
  },
  badgeTitle: {
    fontSize: 12,
    fontWeight: "bold",
    color: "#f8fafc",
    marginBottom: 4,
    textAlign: "center"
  },
  badgeLockedText: {
    color: "#64748b"
  },
  badgeDesc: {
    fontSize: 9,
    color: "#94a3b8",
    textAlign: "center",
    lineHeight: 12,
    marginBottom: 8,
    flex: 1
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4
  },
  unlockedPill: {
    backgroundColor: "rgba(16, 185, 129, 0.15)"
  },
  lockedPill: {
    backgroundColor: "rgba(255,255,255,0.05)"
  },
  statusPillText: {
    fontSize: 8,
    fontWeight: "800",
    color: "#fff"
  },
  rulesCard: {
    backgroundColor: "rgba(15,23,42,0.4)",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
    padding: 14
  },
  rulesTitle: {
    fontSize: 13,
    fontWeight: "bold",
    color: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.08)",
    paddingBottom: 6,
    marginBottom: 8
  },
  ruleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 4
  },
  ruleName: {
    fontSize: 11,
    color: "#cbd5e1"
  },
  rulePoints: {
    fontSize: 11,
    fontWeight: "bold",
    color: "#10b981"
  }
});
