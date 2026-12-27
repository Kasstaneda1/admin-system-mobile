// The size and the letters of a long-text field on this phone (longField.js), put last in its style
import { useWindowDimensions } from 'react-native';
import { LONG_TEXT, longFieldSize } from './longField';

export default function useLongField(options) {
  const { fontScale, height } = useWindowDimensions();
  return { ...LONG_TEXT, textAlignVertical: 'top', ...longFieldSize({ fontScale, height, ...options }) };
}
