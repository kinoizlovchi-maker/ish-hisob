import { Pressable, StyleSheet } from 'react-native';
import { decorativeProps } from './decorative';

export function SheetBackdrop({ onClose }: { onClose: () => void }) {
  return <Pressable {...decorativeProps} focusable={false} style={StyleSheet.absoluteFill} onPress={onClose} />;
}
