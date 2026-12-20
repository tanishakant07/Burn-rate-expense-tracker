import { Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Button, Muted } from './components';
import { C } from './theme';

export const SHORTCUT_URL = 'burnrate://capture?sms=';

export function IosShortcutGuide() {
  const steps = [
    'Open the Shortcuts app → Automation tab → + → “Message”.',
    'Message contains: “debited”. Choose “Run Immediately”, tap Next.',
    'New Blank Automation → add action “URL Encode” → set it to the Shortcut Input (Message content).',
    `Add action “Text” with: ${SHORTCUT_URL} then insert the “URL Encoded Text” variable right after it.`,
    'Add action “Open URLs” (input: Text). Done.',
    'Repeat steps 1–5 for “spent”, “sent Rs” and “credited” so card payments, UPI and salary are caught too.',
  ];
  return (
    <View>
      <Muted style={{ marginBottom: 10 }}>
        iPhones don’t let apps read SMS, so we use a Shortcuts automation that forwards each bank SMS to this app the moment it
        arrives.
      </Muted>
      {steps.map((t, i) => (
        <View key={i} style={{ flexDirection: 'row', marginBottom: 8 }}>
          <Text style={{ color: C.lime, fontWeight: '900', width: 22 }}>{i + 1}</Text>
          <Text style={{ color: C.text, flex: 1, lineHeight: 20 }}>{t}</Text>
        </View>
      ))}
      <Button title={`Copy “${SHORTCUT_URL}”`} kind="ghost" onPress={() => Clipboard.setStringAsync(SHORTCUT_URL)} style={{ marginTop: 6 }} />
    </View>
  );
}
