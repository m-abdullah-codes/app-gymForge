import { useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeIn } from "react-native-reanimated";
import { AppText } from "@/components/ui/AppText";
import { BrandLogo } from "@/components/BrandLogo";
import { Button, Card, Chip, Divider, ImagePlaceholder, Screen } from "@/components/ui/primitives";
import { HeaderBar } from "@/components/ui/HeaderBar";
import { Segmented } from "@/components/ui/Segmented";
import { colors, radius, space } from "@/theme";
import { useStore } from "@/store";
import { useSocialStore, type ReactionKind } from "@/store/social";
import { COMMUNITY_FEED, LEADERBOARD, type CommunityPost, type LeaderboardUser } from "@/data/mock/social";
import { uiImageSource } from "@/media/ui-images";
import { MILESTONES } from "@/engines/streak";

/* ------------------------------------------------------- leaderboard ---- */

function headlineForYou(): string | null {
  const s = useStore.getState();
  if (!s.activePlanName) return null;
  const lifts = s.planProgress[s.activePlanName]?.engineProfile.lifts ?? {};
  const big3 = ["barbell-bench-press", "back-squat", "deadlift"] as const;
  const vals = big3.map((k) => lifts[k]?.e1rmKg ?? 0);
  if (vals.every((v) => v > 0)) return `Big-3 total ${Math.round(vals[0] + vals[1] + vals[2])} kg`;
  let best: { name: string; v: number } | null = null;
  const names: Record<string, string> = {
    "barbell-bench-press": "Bench",
    "back-squat": "Squat",
    deadlift: "Deadlift",
    "barbell-shoulder-press": "OHP",
    "bent-over-barbell-row": "Row",
  };
  for (const [slug, l] of Object.entries(lifts)) {
    if ((l?.e1rmKg ?? 0) > (best?.v ?? 0)) best = { name: names[slug] ?? slug, v: l.e1rmKg };
  }
  return best ? `${best.name} e1RM ${Math.round(best.v)} kg` : null;
}

const MEDALS = [
  { label: "GOLD", color: colors.gold },
  { label: "SILVER", color: colors.silver },
  { label: "BRONZE", color: colors.bronze },
];

function Avatar({ name, size = 40, ring }: { name: string; size?: number; ring?: string }) {
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("");
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.surfaceAlt,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: ring ? 2.5 : 0,
        borderColor: ring,
      }}
    >
      <AppText variant={size > 44 ? "heading" : "captionMedium"} tone="ink2">
        {initials.toUpperCase()}
      </AppText>
    </View>
  );
}

function LeaderboardTab() {
  const answers = useStore((s) => s.answers);
  const streak = useStore((s) => s.streak);

  const ranked = useMemo(() => {
    const you: LeaderboardUser = {
      id: "you",
      name: answers?.name ? `${answers.name} (you)` : "You",
      streakWeeks: streak?.current ?? 0,
      headline: headlineForYou() ?? "Just getting started",
    };
    return [...LEADERBOARD, you].sort((a, b) => b.streakWeeks - a.streakWeeks);
  }, [answers, streak]);

  const podium = ranked.slice(0, 3);
  const rest = ranked.slice(3);

  return (
    <View>
      {/* Podium — 2 / 1 / 3 arrangement */}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: space(2.5), marginBottom: space(4) }}>
        {[1, 0, 2].map((idx) => {
          const u = podium[idx];
          if (!u) return <View key={idx} style={{ flex: 1 }} />;
          const first = idx === 0;
          const isYou = u.id === "you";
          return (
            <Card
              key={u.id}
              style={{
                flex: 1,
                alignItems: "center",
                paddingVertical: first ? space(5) : space(4),
                borderColor: isYou ? colors.ink : colors.line,
                borderWidth: isYou ? 1.5 : 1,
              }}
            >
              <Avatar name={u.name.replace(" (you)", "")} size={first ? 54 : 44} ring={MEDALS[idx].color} />
              <View
                style={{
                  backgroundColor: MEDALS[idx].color,
                  borderRadius: radius.full,
                  paddingHorizontal: space(2),
                  paddingVertical: 2,
                  marginTop: -space(2),
                }}
              >
                <AppText variant="micro" tone="onAccent">
                  {idx + 1}
                </AppText>
              </View>
              <AppText variant="captionMedium" numberOfLines={1} style={{ marginTop: space(2) }}>
                {u.name}
              </AppText>
              <AppText variant={first ? "stat" : "heading"} style={{ marginTop: 2 }}>
                {u.streakWeeks}
              </AppText>
              <AppText variant="micro" tone="ink3">
                WEEKS
              </AppText>
              <AppText variant="micro" tone="ink3" numberOfLines={1} style={{ marginTop: space(1.5) }}>
                {u.headline}
              </AppText>
            </Card>
          );
        })}
      </View>

      {/* Rank 4+ */}
      <Card flat style={{ paddingVertical: space(1) }}>
        {rest.map((u, i) => {
          const isYou = u.id === "you";
          return (
            <View key={u.id}>
              {i > 0 && <Divider />}
              <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: space(2.5), gap: space(3) }}>
                <AppText variant="captionMedium" tone="ink3" style={{ width: 24, textAlign: "center" }}>
                  {i + 4}
                </AppText>
                <Avatar name={u.name.replace(" (you)", "")} size={36} />
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyMedium" tone={isYou ? "accent" : "ink"} numberOfLines={1}>
                    {u.name}
                  </AppText>
                  <AppText variant="micro" tone="ink3" numberOfLines={1}>
                    {u.headline}
                  </AppText>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <AppText variant="captionMedium">{u.streakWeeks}</AppText>
                  <AppText variant="micro" tone="ink3">
                    wks
                  </AppText>
                </View>
              </View>
            </View>
          );
        })}
      </Card>
      <AppText variant="micro" tone="ink3" style={{ textAlign: "center", marginTop: space(3) }}>
        Ranked by streak · Contour Downtown
      </AppText>
    </View>
  );
}

/* --------------------------------------------------------- community ---- */

function ReactionBar({ post }: { post: CommunityPost }) {
  const myReactions = useSocialStore((s) => s.myReactions[post.id]) ?? {};
  const toggle = useSocialStore((s) => s.toggleReaction);
  const defs: { kind: ReactionKind; emoji: string }[] = [
    { kind: "like", emoji: "👍" },
    { kind: "fire", emoji: "🔥" },
    { kind: "flex", emoji: "💪" },
  ];
  return (
    <View style={{ flexDirection: "row", gap: space(2), marginTop: space(3) }}>
      {defs.map(({ kind, emoji }) => {
        const mine = !!myReactions[kind];
        const count = post.reactions[kind] + (mine ? 1 : 0);
        return (
          <Pressable
            key={kind}
            onPress={() => toggle(post.id, kind)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              paddingHorizontal: space(2.5),
              paddingVertical: space(1.5),
              borderRadius: radius.full,
              backgroundColor: mine ? colors.accentSoft : colors.surface,
            }}
          >
            <AppText variant="caption">{emoji}</AppText>
            <AppText variant="captionMedium" tone={mine ? "accent" : "ink2"}>
              {count}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

function Comments({ post }: { post: CommunityPost }) {
  const myName = useStore((s) => s.answers?.name || "You");
  const extra = useSocialStore((s) => s.myComments[post.id]) ?? [];
  const addComment = useSocialStore((s) => s.addComment);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const all = [...post.comments, ...extra];

  return (
    <View style={{ marginTop: space(2) }}>
      {all.length > 0 && (
        <Pressable onPress={() => setOpen(!open)}>
          <AppText variant="captionMedium" tone="ink3">
            {open ? "Hide" : "View"} {all.length} comment{all.length > 1 ? "s" : ""}
          </AppText>
        </Pressable>
      )}
      {open &&
        all.map((c, i) => (
          <View key={i} style={{ flexDirection: "row", gap: space(2), marginTop: space(2) }}>
            <AppText variant="captionMedium">{c.author}</AppText>
            <AppText variant="caption" tone="ink2" style={{ flex: 1 }}>
              {c.text}
            </AppText>
          </View>
        ))}
      <View style={{ flexDirection: "row", alignItems: "center", gap: space(2), marginTop: space(2) }}>
        <TextInput
          style={{
            flex: 1,
            fontSize: 13,
            color: colors.ink,
            backgroundColor: colors.surface,
            borderRadius: radius.full,
            paddingHorizontal: space(3.5),
            paddingVertical: space(2),
          }}
          placeholder="Add a comment…"
          placeholderTextColor={colors.ink3}
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => {
            if (text.trim()) {
              addComment(post.id, myName, text.trim());
              setText("");
              setOpen(true);
            }
          }}
          returnKeyType="send"
        />
      </View>
    </View>
  );
}

function PostCard({ post }: { post: CommunityPost }) {
  return (
    <Card style={{ marginBottom: space(3) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space(3) }}>
        {post.isGym ? (
          <BrandLogo size={40} round={12} pad={5} />
        ) : (
          <Avatar name={post.author} />
        )}
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space(2) }}>
            <AppText variant="bodyMedium">{post.author}</AppText>
            {post.isGym && <Chip label="GYM" />}
          </View>
          <AppText variant="micro" tone="ink3">
            {post.timeAgo} · Contour Downtown
          </AppText>
        </View>
      </View>

      {post.badge && (
        <View style={{ marginTop: space(3) }}>
          <Chip label={`🏅 ${post.badge}`} accent />
        </View>
      )}

      <AppText variant="body" tone="ink2" style={{ marginTop: space(3) }}>
        {post.text}
      </AppText>

      {post.photo && (
        typeof post.photo === "string" ? (
          <ImagePlaceholder source={uiImageSource(post.photo)} style={{ height: 200, borderRadius: radius.md, marginTop: space(3) }} />
        ) : (
          <ImagePlaceholder style={{ height: 200, borderRadius: radius.md, marginTop: space(3) }} />
        )
      )}

      {post.recap && (
        <View
          style={{
            backgroundColor: colors.ink,
            borderRadius: radius.md,
            padding: space(4),
            marginTop: space(3),
            flexDirection: "row",
            justifyContent: "space-between",
          }}
        >
          {[
            [post.recap.duration, "TIME"],
            [post.recap.volume, "VOLUME"],
            [post.recap.kcal, "KCAL"],
          ].map(([v, l]) => (
            <View key={l}>
              <AppText variant="captionMedium" tone="onAccent">
                {v}
              </AppText>
              <AppText variant="micro" style={{ color: "rgba(255,255,255,0.55)" }}>
                {l}
              </AppText>
            </View>
          ))}
        </View>
      )}

      <ReactionBar post={post} />
      <Comments post={post} />
    </Card>
  );
}

function CommunityTab() {
  const answers = useStore((s) => s.answers);
  const streak = useStore((s) => s.streak);
  const social = useSocialStore();
  const [draftText, setDraftText] = useState("");
  const [composer, setComposer] = useState("");
  const [withPhoto, setWithPhoto] = useState(false);

  // Strava-style: earned streak milestone awaiting approval?
  const pendingMilestone = useMemo(() => {
    const current = streak?.current ?? 0;
    const earned = MILESTONES.filter((m) => m <= current);
    const last = earned[earned.length - 1];
    if (!last) return null;
    if (social.postedMilestones.includes(last) || social.dismissedMilestones.includes(last)) return null;
    return last;
  }, [streak, social.postedMilestones, social.dismissedMilestones]);

  const feed = [...social.userPosts, ...COMMUNITY_FEED];

  return (
    <View>
      {/* Milestone draft — approve/edit before posting */}
      {pendingMilestone && (
        <Card style={{ marginBottom: space(4), borderColor: colors.accent, borderWidth: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space(2), marginBottom: space(2) }}>
            <Ionicons name="flame" size={16} color={colors.accent} />
            <AppText variant="captionMedium" tone="accent">
              {pendingMilestone}-week streak earned — share it?
            </AppText>
          </View>
          <TextInput
            style={{
              fontSize: 15,
              color: colors.ink,
              backgroundColor: colors.surface,
              borderRadius: radius.md,
              padding: space(3),
              minHeight: 60,
              textAlignVertical: "top",
            }}
            multiline
            value={draftText || `${pendingMilestone} weeks without breaking the chain. 🔥`}
            onChangeText={setDraftText}
          />
          <View style={{ flexDirection: "row", gap: space(2), marginTop: space(3) }}>
            <Button
              label="Post"
              kind="accent"
              size="sm"
              onPress={() => {
                social.addPost({
                  kind: "milestone",
                  author: answers?.name || "You",
                  text: draftText || `${pendingMilestone} weeks without breaking the chain. 🔥`,
                  badge: `${pendingMilestone}-WEEK STREAK`,
                });
                social.markMilestone(pendingMilestone, true);
                setDraftText("");
              }}
            />
            <Button label="Not now" kind="outline" size="sm" onPress={() => social.markMilestone(pendingMilestone, false)} />
          </View>
        </Card>
      )}

      {/* Manual composer */}
      <Card flat style={{ marginBottom: space(4) }}>
        <TextInput
          style={{ fontSize: 15, color: colors.ink, minHeight: 44, textAlignVertical: "top" }}
          placeholder="Share something with the gym…"
          placeholderTextColor={colors.ink3}
          multiline
          value={composer}
          onChangeText={setComposer}
        />
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: space(2) }}>
          <Pressable
            onPress={() => setWithPhoto(!withPhoto)}
            style={{ flexDirection: "row", alignItems: "center", gap: 5, padding: space(1) }}
          >
            <Ionicons name={withPhoto ? "image" : "image-outline"} size={18} color={withPhoto ? colors.accent : colors.ink3} />
            <AppText variant="caption" tone={withPhoto ? "accent" : "ink3"}>
              Photo
            </AppText>
          </Pressable>
          <Button
            label="Post"
            kind="primary"
            size="sm"
            disabled={!composer.trim()}
            onPress={() => {
              useSocialStore.getState().addPost({
                kind: "manual",
                author: answers?.name || "You",
                text: composer.trim(),
                photo: withPhoto ? true : undefined,
              });
              setComposer("");
              setWithPhoto(false);
            }}
          />
        </View>
      </Card>

      {feed.map((p) => (
        <PostCard key={p.id} post={p} />
      ))}
    </View>
  );
}

/* ------------------------------------------------------------ screen ---- */

export default function Leaderboard() {
  const [tab, setTab] = useState<"ranks" | "community">("ranks");
  return (
    <Screen>
      <HeaderBar title="Leaderboard" />
      <Segmented
        options={[
          { value: "ranks", label: "Leaderboard" },
          { value: "community", label: "Community" },
        ]}
        value={tab}
        onChange={setTab}
      />
      <Animated.View key={tab} entering={FadeIn.duration(160)} style={{ marginTop: space(5) }}>
        {tab === "ranks" ? <LeaderboardTab /> : <CommunityTab />}
      </Animated.View>
    </Screen>
  );
}
