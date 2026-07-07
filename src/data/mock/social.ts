/** Mock leaderboard + community data (frontend-only build). */

import type { UiImageKey } from "@/media/ui-images";

export interface LeaderboardUser {
  id: string;
  name: string;
  streakWeeks: number;
  headline: string; // best e1RM lift or Big-3 total
}

export const LEADERBOARD: LeaderboardUser[] = [
  { id: "u1", name: "Hamza R.", streakWeeks: 41, headline: "Big-3 total 520 kg" },
  { id: "u2", name: "Sana K.", streakWeeks: 38, headline: "Deadlift e1RM 145 kg" },
  { id: "u3", name: "Bilal A.", streakWeeks: 29, headline: "Bench e1RM 132 kg" },
  { id: "u4", name: "Maryam T.", streakWeeks: 24, headline: "Squat e1RM 110 kg" },
  { id: "u5", name: "Omar S.", streakWeeks: 21, headline: "Big-3 total 465 kg" },
  { id: "u6", name: "Zainab H.", streakWeeks: 17, headline: "Deadlift e1RM 120 kg" },
  { id: "u7", name: "Ali M.", streakWeeks: 14, headline: "Bench e1RM 105 kg" },
  { id: "u8", name: "Fatima N.", streakWeeks: 11, headline: "Squat e1RM 92 kg" },
  { id: "u9", name: "Usman J.", streakWeeks: 9, headline: "Big-3 total 380 kg" },
  { id: "u10", name: "Ayesha B.", streakWeeks: 7, headline: "Deadlift e1RM 100 kg" },
  { id: "u11", name: "Danish Q.", streakWeeks: 5, headline: "Bench e1RM 90 kg" },
  { id: "u12", name: "Hira L.", streakWeeks: 2, headline: "Squat e1RM 70 kg" },
];

export type PostKind = "progress" | "announcement" | "milestone" | "recap" | "manual";

export interface CommunityPost {
  id: string;
  kind: PostKind;
  author: string;
  isGym?: boolean;
  isYou?: boolean;
  timeAgo: string;
  text: string;
  photo?: UiImageKey | true; // bundled photo key, or true for a generic placeholder
  badge?: string; // milestone chip
  recap?: { day: string; duration: string; volume: string; kcal: string };
  reactions: { like: number; fire: number; flex: number };
  comments: { author: string; text: string }[];
}

export const COMMUNITY_FEED: CommunityPost[] = [
  {
    // Required seed post #1 — user progress photo
    id: "p1",
    kind: "progress",
    author: "Bilal A.",
    timeAgo: "2h",
    text: "12 weeks in. Finally seeing something when I flex 💪 Trust the program.",
    photo: "community-post-biceps",
    reactions: { like: 24, fire: 11, flex: 8 },
    comments: [
      { author: "Sana K.", text: "Insane progress bhai 🔥" },
      { author: "Omar S.", text: "Arms looking solid. What's your curl working weight now?" },
    ],
  },
  {
    // Required seed post #2 — gym announcement
    id: "p2",
    kind: "announcement",
    author: "Contour Downtown",
    isGym: true,
    timeAgo: "5h",
    text: "The sauna has been fully refurbished — new heaters, new benches, and towel service now included. Open from 6am tomorrow. 🧖",
    photo: "community-suana",
    reactions: { like: 45, fire: 12, flex: 2 },
    comments: [{ author: "Maryam T.", text: "Finally! Post-legs sauna is back on." }],
  },
  {
    id: "p3",
    kind: "milestone",
    author: "Sana K.",
    timeAgo: "1d",
    badge: "26-WEEK STREAK",
    text: "Half a year, zero missed weeks. The shields helped through exam season — use them, that's what they're for.",
    reactions: { like: 38, fire: 22, flex: 9 },
    comments: [{ author: "Hamza R.", text: "Machine. See you at 52 🏆" }],
  },
  {
    id: "p4",
    kind: "recap",
    author: "Omar S.",
    timeAgo: "1d",
    text: "Upper power day done. Bench moving again after the deload.",
    recap: { day: "Upper Power", duration: "58m", volume: "9,240 kg", kcal: "~410" },
    reactions: { like: 12, fire: 6, flex: 3 },
    comments: [],
  },
  {
    id: "p5",
    kind: "milestone",
    author: "Ali M.",
    timeAgo: "2d",
    badge: "NEW PR",
    text: "Bench e1RM jumped 105 → 109 kg. Double progression just works.",
    reactions: { like: 19, fire: 14, flex: 5 },
    comments: [{ author: "Bilal A.", text: "Told you. Weight next session 🔥" }],
  },
  {
    id: "p6",
    kind: "manual",
    author: "Zainab H.",
    timeAgo: "3d",
    text: "6am crew appreciation post. The gym at sunrise is a different world — quiet, focused, everyone locked in.",
    photo: "community-post-gym-crew",
    reactions: { like: 31, fire: 9, flex: 4 },
    comments: [{ author: "Fatima N.", text: "6am gang 🌅" }],
  },
];
