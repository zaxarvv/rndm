import { BlurTargetView } from 'expo-blur';
import { Platform, StyleSheet, type RefObject, type View } from 'react-native';

/**
 * Android's blur needs an explicit "what should I sample" target.
 * Every `GlassSurface` on Android points at this single, app-wide target so that
 * one shared backdrop is blurred for all glass layers — no per-surface setup.
 */
export const androidBlurTargetRef: RefObject<View | null> = { current: null };

export const androidBlurSupported = Platform.OS === 'android';

/** Render once, at the very back of a screen's visual stack. */
export function AndroidBlurTarget() {
  if (!androidBlurSupported) return null;
  return (
    <BlurTargetView
      ref={androidBlurTargetRef}
      pointerEvents="none"
      style={[StyleSheet.absoluteFillObject, { top: -1, left: -1, right: -1, bottom: -1 }]}
    />
  );
}
