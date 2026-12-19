import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Platform, StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';

import { useTheme } from '@/src/hooks/use-theme';

/** Every icon is defined per platform so a wrong name can never crash a render. */
export type IconName =
  | 'sparkles'
  | 'dice'
  | 'map'
  | 'pin'
  | 'pin.fill'
  | 'chat'
  | 'flag'
  | 'trophy'
  | 'binoculars'
  | 'paw'
  | 'building'
  | 'fork.knife'
  | 'leaf'
  | 'camera'
  | 'cup'
  | 'walk'
  | 'target'
  | 'wand'
  | 'bolt'
  | 'share'
  | 'person.badge.plus'
  | 'qrcode'
  | 'checkmark.circle'
  | 'lock'
  | 'copy'
  | 'person.2'
  | 'refresh'
  | 'location'
  | 'navigation'
  | 'star'
  | 'house'
  | 'person'
  | 'gear'
  | 'arrow.right'
  | 'arrow.left'
  | 'chevron.right'
  | 'xmark'
  | 'plus'
  | 'clock'
  | 'creditcard'
  | 'paperplane'
  | 'timer'
  | 'crown'
  | 'chart.bar'
  | 'moon'
  | 'sun.max'
  | 'hand.raised'
  | 'gift'
  | 'bell'
  | 'flame'
  | 'heart'
  | 'phone'
  | 'globe'
  | 'mappin.and.ellipse'
  | 'figure.walk'
  | 'camera.fill'
  | 'cup.and.saucer.fill'
  | 'dice.fill'
  | 'map.fill'
  | 'questionmark.bubble.fill'
  | 'flag.checkered'
  | 'trophy.fill'
  | 'pawprint.fill'
  | 'building.2.fill'
  | 'leaf.fill'
  | 'wand.and.stars'
  | 'square.and.arrow.up'
  | 'person.crop.circle'
  | 'exclamationmark.triangle';

const SF: Record<IconName, string> = {
  sparkles: 'sparkles',
  dice: 'dice.fill',
  map: 'map.fill',
  pin: 'mappin.and.ellipse',
  'pin.fill': 'mappin.circle.fill',
  chat: 'questionmark.bubble.fill',
  flag: 'flag.checkered',
  trophy: 'trophy.fill',
  binoculars: 'binoculars.fill',
  paw: 'pawprint.fill',
  building: 'building.2.fill',
  'fork.knife': 'fork.knife',
  leaf: 'leaf.fill',
  camera: 'camera.fill',
  cup: 'cup.and.saucer.fill',
  walk: 'figure.walk',
  target: 'target',
  wand: 'wand.and.stars',
  bolt: 'bolt.fill',
  share: 'square.and.arrow.up',
  'person.badge.plus': 'person.badge.plus',
  qrcode: 'qrcode',
  'checkmark.circle': 'checkmark.circle.fill',
  lock: 'lock.fill',
  copy: 'doc.on.doc.fill',
  'person.2': 'person.2.fill',
  refresh: 'arrow.clockwise',
  location: 'location.fill',
  navigation: 'location.north.fill',
  star: 'star.fill',
  house: 'house.fill',
  person: 'person.fill',
  gear: 'gearshape.fill',
  'arrow.right': 'arrow.right',
  'arrow.left': 'arrow.left',
  'chevron.right': 'chevron.right',
  xmark: 'xmark',
  plus: 'plus',
  clock: 'clock.fill',
  creditcard: 'creditcard.fill',
  paperplane: 'paperplane.fill',
  timer: 'timer',
  crown: 'crown.fill',
  'chart.bar': 'chart.bar.fill',
  moon: 'moon.fill',
  'sun.max': 'sun.max.fill',
  'hand.raised': 'hand.raised.fill',
  gift: 'gift.fill',
  bell: 'bell.fill',
  flame: 'flame.fill',
  heart: 'heart.fill',
  phone: 'phone.fill',
  globe: 'globe.australia.fill',
  'mappin.and.ellipse': 'mappin.and.ellipse',
  'figure.walk': 'figure.walk',
  'camera.fill': 'camera.fill',
  'cup.and.saucer.fill': 'cup.and.saucer.fill',
  'dice.fill': 'dice.fill',
  'map.fill': 'map.fill',
  'questionmark.bubble.fill': 'questionmark.bubble.fill',
  'flag.checkered': 'flag.checkered',
  'trophy.fill': 'trophy.fill',
  'pawprint.fill': 'pawprint.fill',
  'building.2.fill': 'building.2.fill',
  'leaf.fill': 'leaf.fill',
  'wand.and.stars': 'wand.and.stars',
  'square.and.arrow.up': 'square.and.arrow.up',
  'person.crop.circle': 'person.crop.circle',
  'exclamationmark.triangle': 'exclamationmark.triangle.fill',
};

const MATERIAL: Record<IconName, string> = {
  sparkles: 'auto_awesome',
  dice: 'casino',
  map: 'map',
  pin: 'location_on',
  'pin.fill': 'my_location',
  chat: 'question_answer',
  flag: 'flag',
  trophy: 'emoji_events',
  binoculars: 'discover_from',
  paw: 'pets',
  building: 'apartment',
  'fork.knife': 'restaurant',
  leaf: 'eco',
  camera: 'photo_camera',
  cup: 'local_cafe',
  walk: 'directions_walk',
  target: 'my_target',
  wand: 'auto_fix_high',
  bolt: 'bolt',
  share: 'share',
  'person.badge.plus': 'person_add',
  qrcode: 'qr_code',
  'checkmark.circle': 'check_circle',
  lock: 'lock',
  copy: 'content_copy',
  'person.2': 'group',
  refresh: 'refresh',
  location: 'location_searching',
  navigation: 'navigation',
  star: 'star',
  house: 'home',
  person: 'person',
  gear: 'settings',
  'arrow.right': 'arrow_forward',
  'arrow.left': 'arrow_back',
  'chevron.right': 'chevron_right',
  xmark: 'close',
  plus: 'add',
  clock: 'schedule',
  creditcard: 'credit_card',
  paperplane: 'send',
  timer: 'timer',
  crown: 'workspace_premium',
  'chart.bar': 'bar_chart',
  moon: 'dark_mode',
  'sun.max': 'light_mode',
  'hand.raised': 'front_hand',
  gift: 'redeem',
  bell: 'notifications',
  flame: 'local_fire_department',
  heart: 'favorite',
  phone: 'call',
  globe: 'public',
  'mappin.and.ellipse': 'add_location',
  'figure.walk': 'directions_walk',
  'camera.fill': 'photo_camera',
  'cup.and.saucer.fill': 'local_cafe',
  'dice.fill': 'casino',
  'map.fill': 'map',
  'questionmark.bubble.fill': 'quiz',
  'flag.checkered': 'flag',
  'trophy.fill': 'emoji_events',
  'pawprint.fill': 'pets',
  'building.2.fill': 'location_city',
  'leaf.fill': 'eco',
  'wand.and.stars': 'auto_awesome',
  'square.and.arrow.up': 'share',
  'person.crop.circle': 'account_circle',
  'exclamationmark.triangle': 'warning',
};

export type IconProps = {
  name: IconName;
  size?: number;
  color?: string;
  style?: StyleProp<TextStyle>;
};

export function Icon({ name, size = 20, color, style }: IconProps) {
  const { colors } = useTheme();
  const tintColor = color ?? colors.text;

  if (Platform.OS === 'web') {
    // On web we render Material Symbols via their font stylesheet (see app/_layout.tsx),
    // which gives the crispest result without SVG overhead.
    const webName = MATERIAL[name];
    return (
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}
      >
        <span
          className="material-symbols-outlined"
          style={{ fontSize: size, color: tintColor, lineHeight: `${size}px`, userSelect: 'none' }}
        >
          {webName}
        </span>
      </View>
    );
  }

  const symbol: SymbolViewProps['name'] = {
    ios: SF[name],
    android: MATERIAL[name],
    default: MATERIAL[name],
  };

  return (
    <SymbolView
      name={symbol}
      size={size}
      tintColor={tintColor}
      style={[{ width: size, height: size }, style]}
    />
  );
}

export const iconStyles = StyleSheet.create({});
