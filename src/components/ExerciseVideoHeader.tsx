import { useMemo, useState, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { VideoView, useVideoPlayer } from "expo-video";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { colors } from "@/theme";
import { thumbSource } from "@/media/thumbnails";

const FADE_H = 64;

export function ExerciseVideoHeader({
  slug,
  videoUrl,
  heightRatio = 0.3,
  overlay,
  blendColor = colors.bg,
}: {
  slug: string;
  videoUrl?: string | null;
  heightRatio?: number;
  overlay?: ReactNode;
  blendColor?: string;
}) {
  const { height } = useWindowDimensions();
  const videoH = Math.round(height * heightRatio);
  const [firstFrame, setFirstFrame] = useState(false);
  const poster = useMemo(() => thumbSource(slug), [slug]);
  const gradId = useMemo(() => `video-fade-${slug.replace(/[^a-z0-9]/gi, "")}`, [slug]);

  const player = useVideoPlayer(videoUrl ?? null, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });

  return (
    <View style={{ height: videoH, backgroundColor: colors.surfaceAlt }}>
      {videoUrl ? (
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          nativeControls={false}
          onFirstFrameRender={() => setFirstFrame(true)}
        />
      ) : null}
      {!firstFrame && poster && (
        <Image source={poster} style={StyleSheet.absoluteFill} contentFit="cover" />
      )}
      <Svg pointerEvents="none" style={styles.fade} width="100%" height={FADE_H}>
        <Defs>
          <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={blendColor} stopOpacity="0" />
            <Stop offset="1" stopColor={blendColor} stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${gradId})`} />
      </Svg>
      {overlay}
    </View>
  );
}

const styles = StyleSheet.create({
  fade: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
  },
});
