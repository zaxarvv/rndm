import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useMemo, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Radius } from '@/src/constants/theme';
import { useTheme } from '@/src/hooks/use-theme';
import { androidBlurTargetRef, androidBlurSupported } from './blur-target';

export type GlassVariant = 'regular' | 'clear' | 'strong';

type Props = {
  children?: ReactNode;
  variant?: GlassVariant;
  /** Corner radius. Defaults to the `xl` token. */
  radius?: number;
  style?: StyleProp<ViewStyle>;
  /** Extra tint applied only on the native GlassView path (iOS 26+). */
  tint?: string;
  /** Whether the surface is pressed/active — swaps glass emphasis. */
  active?: boolean;
  /** Disable the animated glass morph (useful inside lists). */
  interactive?: boolean;
  /** Show the thin specular edge. Off for surfaces nested in other glass. */
  bordered?: boolean;
};

// Native iOS 26 liquid glass, when the OS actually supports it.
const supportsLiquidGlass =
  Platform.OS === 'ios' && (isLiquidGlassAvailable() || isGlassEffectAPIAvailable());

const GLASS_STYLE: Record<GlassVariant, 'clear' | 'regular'> = {
  regular: 'regular',
  clear: 'clear',
  strong: 'regular',
};

const BLUR_INTENSITY: Record<GlassVariant, number> = {
  regular: 42,
  clear: 24,
  strong: 66,
};

const FALLBACK_FILL: Record<GlassVariant, string> = {
  regular: 'rgba(255,255,255,0.10)',
  clear: 'rgba(255,255,255,0.04)',
  strong: 'rgba(10,14,30,0.45)',
};

function GlassSurfaceBase({
  children,
  variant = 'regular',
  radius = Radius.xl,
  style,
  tint,
  active = false,
  interactive = true,
  bordered = true,
}: Props) {
  const colors = useTheme();

  const specHighlight = useMemo(
    () => (
      <LinearGradient
        // A thin white wash across the top edge = the "liquid" meniscus.
        colors={['rgba(255,255,255,0.22)', 'rgba(255,255,255,0.04)']}
        locations={[0, 0.35]}
        style={[StyleSheet.absoluteFillObject, { borderRadius: radius }]}
        pointerEvents="none"
      />
    ),
    [radius],
  );

  const border = useMemo(() => {
    if (!bordered) return null;
    return (
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFillObject,
          {
            borderRadius: radius,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.glassStroke,
          },
        ]}
      />
    );
  }, [bordered, colors.glassStroke, radius]);

  const containerStyle = [{ borderRadius: radius, overflow: 'hidden' as const }, style];

  if (supportsLiquidGlass) {
    return (
      <View style={containerStyle}>
        <GlassView
          glassEffectStyle={
            active ? { style: GLASS_STYLE[variant], animate: true } : GLASS_STYLE[variant]
          }
          tintColor={tint}
          isInteractive={interactive}
          style={StyleSheet.absoluteFill}
        />
        {border}
        {children}
      </View>
    );
  }

  // Fallback (Android, web, iOS < 26): expo-blur + tint + specular highlight.
  return (
    <View style={containerStyle}>
      <BlurView
        intensity={BLUR_INTENSITY[variant]}
        tint={variant === 'strong' ? 'systemUltraThinMaterialDark' : 'regular'}
        blurMethod={androidBlurSupported ? 'dimezisBlurViewSdk31Plus' : undefined}
        blurTarget={androidBlurSupported ? androidBlurTargetRef : undefined}
        style={StyleSheet.absoluteFill}
      />
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFillObject,
          { borderRadius: radius, backgroundColor: FALLBACK_FILL[variant] },
        ]}
      />
      {specHighlight}
      {border}
      {children}
    </View>
  );
}

export const GlassSurface = memo(GlassSurfaceBase);
