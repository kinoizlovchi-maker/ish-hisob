import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Image, Platform, StyleSheet, View } from 'react-native';
import { decorativeProps } from '@/components/ui/decorative';
import { ThemedText } from '@/components/themed-text';

export function BrandSplash({ label }: { label: string }) {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let active = true;
    const reduce = () => { value.stopAnimation(); value.setValue(1); };
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', enabled => { if (enabled) reduce(); });
    void AccessibilityInfo.isReduceMotionEnabled().then(enabled => {
      if (!active) return;
      if (enabled) reduce();
      else Animated.timing(value, { toValue: 1, duration: 260, useNativeDriver: Platform.OS !== 'web' }).start();
    }).catch(reduce);
    return () => { active = false; subscription.remove(); value.stopAnimation(); };
  }, [value]);
  return <View style={styles.screen} accessibilityLiveRegion="polite" accessibilityLabel={label}>
    <Animated.View {...decorativeProps} style={{ opacity: value.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }),
      transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }}>
      <Image style={styles.logo} source={require('../../../assets/images/splash-icon.png')} resizeMode="contain" />
      <ThemedText style={styles.name}>IshHisob</ThemedText>
    </Animated.View>
  </View>;
}

BrandSplash.displayName = 'BrandSplash';

const styles = StyleSheet.create({
  screen: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: '#07120F' },
  logo: { width: 112, height: 112 },
  name: { color: '#fff', textAlign: 'center', fontSize: 32, lineHeight: 40, fontWeight: '800', position: 'absolute', top: 120, left: -55, right: -55 },
});
