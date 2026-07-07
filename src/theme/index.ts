/**
 * Design tokens — light theme, black & white with a single red accent.
 * Red is reserved for: key CTAs, active/recording states, caution (20+ sets).
 * Everything else lives on an ink ramp.
 */
export const colors = {
  bg: "#FFFFFF",
  surface: "#F6F6F7",
  surfaceAlt: "#EFEFF1",
  line: "#E7E7EA",
  lineStrong: "#D9D9DE",

  ink: "#0B0B0E",
  ink2: "#5F5F66",
  ink3: "#9B9BA3",

  accent: "#E11D2E",
  accentSoft: "#FCE9EB",
  onAccent: "#FFFFFF",

  // Silhouette base palette — bodyBg must read clearly against the white figure card
  bodyBg: "#B4B8C2",
  muscleBase: "#D2D5DC",

  // Training volume ramp: light muscles on gray body → charcoal optimal → accent caution
  heat: ["#D2D5DC", "#BEC2CB", "#A0A5AF", "#7A7F8A", "#3A3A44", "#E11D2E"],

  // Recovery states — monochrome ramp; warm muted tone for depleted (not alarm red)
  recovery: {
    fresh: "#3A3A44",
    recovering: "#9AA0AA",
    fatigued: "#C4B8BA",
    untrained: "#D2D5DC",
  },

  gold: "#D4A017",
  silver: "#9BA3AD",
  bronze: "#B07A45",
} as const;

export const space = (n: number) => n * 4;

export const radius = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 28,
  full: 999,
} as const;

export const type = {
  display: { fontSize: 30, lineHeight: 36, fontWeight: "700" as const, letterSpacing: -0.5 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: "700" as const, letterSpacing: -0.3 },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: "600" as const },
  body: { fontSize: 15, lineHeight: 21, fontWeight: "400" as const },
  bodyMedium: { fontSize: 15, lineHeight: 21, fontWeight: "500" as const },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: "400" as const },
  captionMedium: { fontSize: 13, lineHeight: 18, fontWeight: "500" as const },
  micro: { fontSize: 11, lineHeight: 14, fontWeight: "500" as const, letterSpacing: 0.3 },
  stat: { fontSize: 26, lineHeight: 30, fontWeight: "700" as const, letterSpacing: -0.5 },
} as const;

export const shadow = {
  card: {
    shadowColor: "#0B0B0E",
    shadowOpacity: 0.06,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  sheet: {
    shadowColor: "#0B0B0E",
    shadowOpacity: 0.14,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: -8 },
    elevation: 12,
  },
} as const;
