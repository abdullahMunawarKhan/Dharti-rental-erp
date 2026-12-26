import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

// High contrast and large text: this is read outdoors, in sunlight, often by older eyes.
export const C = {
  field: '#1F5B3A', deep: '#143D27', leaf: '#E3EEE2', ground: '#F2F5F0', card: '#FFFFFF', line: '#D5DED3',
  ink: '#15241B', soft: '#516057', sun: '#F5B01B', sunSoft: '#FEF3D6', sunInk: '#6B4700', red: '#B3261E', redSoft: '#FBE9E7',
};

export const Icon = MaterialCommunityIcons;

export function T({ size = 16, bold, color = C.ink, style, ...rest }) {
  return <Text {...rest} style={[{ fontSize: size, lineHeight: Math.round(size * 1.45), color, fontWeight: bold ? '700' : '400' }, style]} />;
}

export function Button({ label, icon, onPress, kind = 'main', busy, disabled, style }) {
  const [bg, fg] = {
    main: [C.field, '#fff'], sun: [C.sun, C.ink], soft: [C.leaf, C.field], danger: [C.redSoft, C.red], plain: ['transparent', C.field],
  }[kind];
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled || busy) }} disabled={disabled || busy} onPress={onPress}
      style={({ pressed }) => [s.button, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={22} color={fg} /> : null}
      <T bold color={fg} style={{ textAlign: 'center', flexShrink: 1 }}>{label}</T>
    </Pressable>
  );
}

export const Card = ({ style, ...rest }) => <View {...rest} style={[s.card, style]} />;

/** A selectable option: thick border and a tick, so the choice is not shown by colour alone. */
export function Choice({ on, disabled, onPress, children, style }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: Boolean(on), disabled: Boolean(disabled) }} disabled={disabled} onPress={onPress}
      style={[s.choice, on && s.choiceOn, disabled && { opacity: 0.45 }, style]}>
      {children}
      {on ? <Icon name="check-circle" size={22} color={C.field} style={s.tick} /> : null}
    </Pressable>
  );
}

export function Field({ label, style, ...rest }) {
  return (
    <View style={{ gap: 4 }}>
      <T bold size={14} color={C.soft}>{label}</T>
      <TextInput accessibilityLabel={label} placeholderTextColor="#8A968E" {...rest} style={[s.input, style]} />
    </View>
  );
}

export const Section = ({ title, children }) => (
  <View style={{ gap: 12 }}>
    <T bold size={18}>{title}</T>
    {children}
  </View>
);

/** Full-screen page over the tabs. The phone's back button closes it. */
export function Page({ visible, title, onClose, footer, children, closeLabel }) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.ground }}>
        <View style={s.pageHead}>
          <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} onPress={onClose} hitSlop={12} style={s.backButton}>
            <Icon name="arrow-left" size={26} color={C.ink} />
          </Pressable>
          <T bold size={18} style={{ flex: 1 }}>{title}</T>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 28 }}>
          {children}
        </ScrollView>
        {footer ? <View style={s.footer}>{footer}</View> : null}
      </SafeAreaView>
    </Modal>
  );
}

/** Bottom sheet for one question. */
export function Sheet({ visible, onClose, children }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={s.shade} onPress={onClose} accessible={false} />
      <SafeAreaView edges={['bottom']} style={s.sheet}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>{children}</ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export function Empty({ icon, title, sub, children }) {
  return (
    <View style={{ alignItems: 'center', gap: 8, paddingVertical: 40, paddingHorizontal: 16 }}>
      <Icon name={icon} size={44} color={C.field} />
      <T bold size={18} style={{ textAlign: 'center' }}>{title}</T>
      {sub ? <T color={C.soft} style={{ textAlign: 'center' }}>{sub}</T> : null}
      {children}
    </View>
  );
}

export const s = StyleSheet.create({
  button: { minHeight: 54, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  card: { backgroundColor: C.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: C.line, gap: 12 },
  choice: { backgroundColor: C.card, borderRadius: 14, padding: 14, borderWidth: 2, borderColor: C.line, minHeight: 54, justifyContent: 'center' },
  choiceOn: { borderColor: C.field, backgroundColor: C.leaf },
  tick: { position: 'absolute', top: -8, right: -8, backgroundColor: C.card, borderRadius: 11, overflow: 'hidden' },
  input: { minHeight: 54, borderRadius: 14, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.card, paddingHorizontal: 14, fontSize: 18, color: C.ink },
  pageHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, minHeight: 56 },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  footer: { padding: 16, gap: 8, borderTopWidth: 1, borderColor: C.line, backgroundColor: C.card },
  shade: { flex: 1, backgroundColor: 'rgba(12,30,20,0.55)' },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '88%', position: 'absolute', left: 0, right: 0, bottom: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
