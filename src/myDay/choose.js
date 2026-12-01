// A choice of a few options: the iOS action sheet, an alert with buttons on Android.
// options: [{ text, onPress }]. phoneLinks.js (directions, the customer's phones) and
// officeStore.js (the offices of the company) both ask this way.
import { ActionSheetIOS, Alert, Platform } from 'react-native';

export function choose(title, message, options) {
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title, message, options: [...options.map((o) => o.text), 'Cancel'], cancelButtonIndex: options.length },
      (index) => { if (index < options.length) options[index].onPress(); },
    );
  } else {
    Alert.alert(title, message, [...options, { text: 'Cancel', style: 'cancel' }]);
  }
}
