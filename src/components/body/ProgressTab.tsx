import { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Rect } from "react-native-svg";
import { AppText } from "@/components/ui/AppText";
import { Button, Card, Chip, Divider } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/Sheet";
import { colors, radius, space } from "@/theme";
import { useStore } from "@/store";
import { useSocialStore } from "@/store/social";
import { addDays, dayLetter, formatShort, todayISO, weekStart } from "@/engines/dates";
import type { WeekRecord } from "@/engines/streak";
import type { WorkoutSession } from "@/engines/types";

/* ------------------------------------------------------ calendar strip -- */

function WeekStrip() {
  const sessions = useStore((s) => s.sessions);
  const streak = useStore((s) => s.streak);
  const today = todayISO();
  const thisWeek = weekStart(today);

  // Current week + closed history, newest first; scrolls back in time.
  const weeks = useMemo(() => {
    const hist = new Map<string, WeekRecord>();
    streak?.history.forEach((h) => hist.set(h.weekStartISO, h));
    const first = streak?.planStartISO ? weekStart(streak.planStartISO) : thisWeek;
    const out: { ws: string; rec: WeekRecord | null }[] = [];
    let cursor = thisWeek;
    while (cursor >= first && out.length < 30) {
      out.push({ ws: cursor, rec: hist.get(cursor) ?? null });
      cursor = addDays(cursor, -7);
    }
    return out;
  }, [streak, thisWeek]);

  const byDay = useMemo(() => {
    const m = new Map<string, { credited: boolean; any: boolean }>();
    for (const s of sessions) {
      const cur = m.get(s.dateISO) ?? { credited: false, any: false };
      cur.any = true;
      cur.credited = cur.credited || s.credited;
      m.set(s.dateISO, cur);
    }
    return m;
  }, [sessions]);

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space(5) }} contentContainerStyle={{ paddingHorizontal: space(5), gap: space(2.5) }}>
      {weeks.map(({ ws, rec }) => {
        const isCurrent = ws === thisWeek;
        return (
          <Card key={ws} flat style={{ padding: space(3), minWidth: 216 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: space(2) }}>
              <AppText variant="micro" tone="ink3">
                {formatShort(ws).toUpperCase()}
              </AppText>
              {isCurrent ? (
                <Chip label="THIS WEEK" />
              ) : rec ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  {rec.outcome === "shielded" && <Ionicons name="shield" size={12} color={colors.ink2} />}
                  {rec.outcome === "paused" && <Ionicons name="pause" size={12} color={colors.ink3} />}
                  <AppText variant="micro" tone={rec.outcome === "broken" ? "accent" : "ink2"}>
                    {rec.valid}/{rec.target} {rec.outcome === "success" ? "✓" : rec.outcome === "shielded" ? "shielded" : rec.outcome === "paused" ? "paused" : "✗"}
                  </AppText>
                </View>
              ) : null}
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              {[0, 1, 2, 3, 4, 5, 6].map((i) => {
                const d = addDays(ws, i);
                const info = byDay.get(d);
                const future = d > today;
                return (
                  <View key={i} style={{ alignItems: "center", gap: 3 }}>
                    <AppText variant="micro" tone="ink3">
                      {dayLetter(d)}
                    </AppText>
                    <View
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: 7,
                        backgroundColor: info?.credited ? colors.ink : info?.any ? colors.lineStrong : "transparent",
                        borderWidth: info ? 0 : 1.5,
                        borderColor: future ? colors.line : colors.lineStrong,
                      }}
                    />
                  </View>
                );
              })}
            </View>
          </Card>
        );
      })}
    </ScrollView>
  );
}

/* --------------------------------------------------------- trends ------- */

function Trends() {
  const sessions = useStore((s) => s.sessions);
  const streak = useStore((s) => s.streak);
  const today = todayISO();
  const thisWeek = weekStart(today);

  const weeks = useMemo(() => {
    const out: { ws: string; volume: number; outcome: string | null }[] = [];
    const hist = new Map(streak?.history.map((h) => [h.weekStartISO, h.outcome]) ?? []);
    for (let i = 11; i >= 0; i--) {
      const ws = addDays(thisWeek, -7 * i);
      const end = addDays(ws, 6);
      const volume = sessions.filter((s) => s.dateISO >= ws && s.dateISO <= end).reduce((a, s) => a + s.volumeKg, 0);
      out.push({ ws, volume, outcome: ws === thisWeek ? null : hist.get(ws) ?? null });
    }
    return out;
  }, [sessions, streak, thisWeek]);

  const max = Math.max(...weeks.map((w) => w.volume), 1);
  const W = 24;
  const H = 88;

  return (
    <Card flat>
      <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase", marginBottom: space(3) }}>
        12-week volume · streak outcomes
      </AppText>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" }}>
        {weeks.map((w) => (
          <View key={w.ws} style={{ alignItems: "center", gap: 4 }}>
            <Svg width={W} height={H}>
              <Rect
                x={5}
                width={W - 10}
                y={H - Math.max(3, (w.volume / max) * H)}
                height={Math.max(3, (w.volume / max) * H)}
                rx={4}
                fill={w.ws === thisWeek ? colors.accent : w.volume > 0 ? colors.ink : colors.surfaceAlt}
                opacity={w.ws === thisWeek ? 1 : 0.9}
              />
            </Svg>
            <AppText variant="micro" tone="ink3">
              {w.outcome === "success" ? "✓" : w.outcome === "shielded" ? "s" : w.outcome === "broken" ? "×" : w.outcome === "paused" ? "‖" : " "}
            </AppText>
          </View>
        ))}
      </View>
      {/* 26-week streak ribbon */}
      <View style={{ marginTop: space(4) }}>
        <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase", marginBottom: space(2) }}>
          26-week history
        </AppText>
        <View style={{ flexDirection: "row", gap: 3 }}>
          {Array.from({ length: 26 }, (_, i) => {
            const ws = addDays(thisWeek, -7 * (25 - i));
            const rec = streak?.history.find((h) => h.weekStartISO === ws);
            const c =
              rec?.outcome === "success"
                ? colors.ink
                : rec?.outcome === "shielded"
                  ? colors.ink3
                  : rec?.outcome === "broken"
                    ? colors.accent
                    : colors.surfaceAlt;
            return <View key={i} style={{ flex: 1, height: 8, borderRadius: 2, backgroundColor: c }} />;
          })}
        </View>
      </View>
    </Card>
  );
}

/* ----------------------------------------------------- session cards ---- */

function SessionCard({ s, onShare }: { s: WorkoutSession; onShare: (s: WorkoutSession) => void }) {
  const exCount = new Set(s.sets.map((x) => x.slug)).size;
  const t = new Date(s.startedAt);
  return (
    <Card style={{ marginBottom: space(3) }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyMedium" numberOfLines={1}>
            {s.dayName}
          </AppText>
          <AppText variant="caption" tone="ink3">
            {formatShort(s.dateISO)} · {t.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} ·{" "}
            {Math.max(1, Math.round(s.durationSec / 60))}m
          </AppText>
        </View>
        <Ionicons name="share-outline" size={20} color={colors.ink3} onPress={() => onShare(s)} suppressHighlighting style={{ padding: space(1) }} />
      </View>
      <View style={{ flexDirection: "row", gap: space(5), marginTop: space(3) }}>
        {[
          [`${exCount}`, "exercises"],
          [`${s.volumeKg.toLocaleString()}${s.hasBodyweightWork ? "+BW" : ""}`, "volume kg"],
          [`~${s.kcalEst}`, "kcal est."],
        ].map(([v, l]) => (
          <View key={l}>
            <AppText variant="captionMedium">{v}</AppText>
            <AppText variant="micro" tone="ink3">
              {String(l).toUpperCase()}
            </AppText>
          </View>
        ))}
      </View>
      {(s.prCount > 0 || s.manual || !s.credited || s.cardioMinutes > 0) && (
        <View style={{ flexDirection: "row", gap: space(2), marginTop: space(3), flexWrap: "wrap" }}>
          {s.prCount > 0 && <Chip label={`${s.prCount} PR${s.prCount > 1 ? "s" : ""}`} accent />}
          {s.manual && <Chip label="Manual" />}
          {s.cardioMinutes > 0 && <Chip label="Cardio" />}
          {!s.credited && <Chip label="No streak credit" />}
        </View>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------ tab ------- */

export function ProgressTab() {
  const sessions = useStore((s) => s.sessions);
  const answers = useStore((s) => s.answers);
  const addPost = useSocialStore((s) => s.addPost);
  const [share, setShare] = useState<WorkoutSession | null>(null);
  const [shared, setShared] = useState(false);

  const recent = useMemo(() => [...sessions].sort((a, b) => b.startedAt - a.startedAt).slice(0, 25), [sessions]);

  return (
    <View style={{ gap: space(5) }}>
      <WeekStrip />
      <Trends />

      <View>
        <AppText variant="micro" tone="ink3" style={{ textTransform: "uppercase", marginBottom: space(2) }}>
          Sessions
        </AppText>
        {recent.length === 0 ? (
          <Card flat style={{ alignItems: "center", padding: space(8) }}>
            <AppText variant="body" tone="ink2">
              No sessions yet — hit the red button to record one.
            </AppText>
          </Card>
        ) : (
          recent.map((s) => <SessionCard key={s.id} s={s} onShare={(x) => { setShare(x); setShared(false); }} />)
        )}
      </View>

      {/* Share card — privacy-respecting: no location, no bodyweight */}
      <Sheet visible={share !== null} onClose={() => setShare(null)} title="Share session" scrollable={false}>
        {share && (
          <View style={{ paddingBottom: space(4) }}>
            <View style={{ backgroundColor: colors.ink, borderRadius: radius.lg, padding: space(5) }}>
              <AppText variant="micro" style={{ color: "rgba(255,255,255,0.6)", textTransform: "uppercase" }}>
                {formatShort(share.dateISO)} · Contour
              </AppText>
              <AppText variant="title" tone="onAccent" style={{ marginVertical: space(2) }}>
                {share.dayName}
              </AppText>
              <View style={{ flexDirection: "row", gap: space(6) }}>
                {[
                  [`${Math.max(1, Math.round(share.durationSec / 60))}m`, "TIME"],
                  [`${share.volumeKg.toLocaleString()}`, "VOLUME KG"],
                  [`~${share.kcalEst}`, "KCAL"],
                ].map(([v, l]) => (
                  <View key={l}>
                    <AppText variant="heading" tone="onAccent">
                      {v}
                    </AppText>
                    <AppText variant="micro" style={{ color: "rgba(255,255,255,0.6)" }}>
                      {l}
                    </AppText>
                  </View>
                ))}
              </View>
            </View>
            <Button
              label={shared ? "Posted ✓" : "Post to community"}
              kind="primary"
              disabled={shared}
              style={{ marginTop: space(4) }}
              onPress={() => {
                addPost({
                  kind: "recap",
                  author: answers?.name || "You",
                  text: `${share.dayName} — done.`,
                  recap: {
                    day: share.dayName,
                    duration: `${Math.max(1, Math.round(share.durationSec / 60))}m`,
                    volume: `${share.volumeKg.toLocaleString()} kg`,
                    kcal: `~${share.kcalEst}`,
                  },
                });
                setShared(true);
              }}
            />
          </View>
        )}
      </Sheet>
    </View>
  );
}
