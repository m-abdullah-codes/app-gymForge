/**
 * Local social state: the user's own posts, reactions, comments and milestone
 * drafts — layered over the static mock feed. Persisted separately from the
 * main store so demo resets can keep or clear it independently.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { CommunityPost } from "@/data/mock/social";

export type ReactionKind = "like" | "fire" | "flex";

interface SocialState {
  userPosts: CommunityPost[];
  myReactions: Record<string, Partial<Record<ReactionKind, boolean>>>;
  myComments: Record<string, { author: string; text: string }[]>;
  postedMilestones: number[];
  dismissedMilestones: number[];

  addPost(post: Omit<CommunityPost, "id" | "timeAgo" | "reactions" | "comments">): void;
  toggleReaction(postId: string, kind: ReactionKind): void;
  addComment(postId: string, author: string, text: string): void;
  markMilestone(weeks: number, posted: boolean): void;
  reset(): void;
}

export const useSocialStore = create<SocialState>()(
  persist(
    (set, get) => ({
      userPosts: [],
      myReactions: {},
      myComments: {},
      postedMilestones: [],
      dismissedMilestones: [],

      addPost(post) {
        const full: CommunityPost = {
          ...post,
          id: `me-${Date.now()}`,
          timeAgo: "now",
          isYou: true,
          reactions: { like: 0, fire: 0, flex: 0 },
          comments: [],
        };
        set({ userPosts: [full, ...get().userPosts] });
      },

      toggleReaction(postId, kind) {
        const cur = get().myReactions;
        const mine = { ...(cur[postId] ?? {}) };
        mine[kind] = !mine[kind];
        set({ myReactions: { ...cur, [postId]: mine } });
      },

      addComment(postId, author, text) {
        const cur = get().myComments;
        set({ myComments: { ...cur, [postId]: [...(cur[postId] ?? []), { author, text }] } });
      },

      markMilestone(weeks, posted) {
        const s = get();
        set(
          posted
            ? { postedMilestones: [...s.postedMilestones, weeks] }
            : { dismissedMilestones: [...s.dismissedMilestones, weeks] }
        );
      },

      reset() {
        set({ userPosts: [], myReactions: {}, myComments: {}, postedMilestones: [], dismissedMilestones: [] });
      },
    }),
    { name: "gym-app-social-v1", storage: createJSONStorage(() => AsyncStorage) }
  )
);
