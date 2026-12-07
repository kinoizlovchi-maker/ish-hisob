import { Image } from 'react-native';
import { decorativeProps } from '@/components/ui/decorative';
import { usePreferences } from '@/localization/preferences';

export function BrandMark() {
  const { scheme } = usePreferences();
  return <Image {...decorativeProps} style={{ width: 42, height: 42 }} resizeMode="contain"
    source={scheme === 'dark' ? require('../../assets/images/logo-dark.png') : require('../../assets/images/logo-light.png')} />;
}
