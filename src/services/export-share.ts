import { Share } from 'react-native';

export function shareExport(title: string, data: unknown) {
  const message = JSON.stringify(data, null, 2);
  // Limit the size of the payload passed through Android's activity bridge.
  if (message.length > 220_000) throw new Error('Eksport ulashish hajmi chegarasidan oshdi.');
  return Share.share({ title, message });
}
