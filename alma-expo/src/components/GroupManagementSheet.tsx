import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Platform,
  Keyboard,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { Group } from '../types';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface GroupManagementSheetProps {
  visible: boolean;
  group?: Partial<Group>; // Undefined for new group, defined for editing
  onClose: () => void;
  onSave: (groupData: Partial<Group>) => void;
}

const PRESET_COLORS = [
  { name: 'Cyan', hex: '#98DDE4' },
  { name: 'Purple', hex: '#A78BFA' },
  { name: 'Green', hex: '#86EFAC' },
  { name: 'Orange', hex: '#FDBA74' },
  { name: 'Pink', hex: '#F9A8D4' },
  { name: 'Blue', hex: '#93C5FD' },
  { name: 'Red', hex: '#FCA5A5' },
  { name: 'Yellow', hex: '#FDE047' },
];

const PRESET_EMOJIS = [
  '📚', '🧠', '💡', '🎓', '📖', '🔬', '🎨', '🎯', '⚡', '🚀',
  '🎵', '🎭', '🏃', '🌍', '✈️', '🎮', '💻', '📊', '✏️', '📝',
  '🔍', '🔗', '📱',
];

export const GroupManagementSheet: React.FC<GroupManagementSheetProps> = ({
  visible,
  group,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [selectedColor, setSelectedColor] = useState(PRESET_COLORS[0].hex);
  const [selectedEmoji, setSelectedEmoji] = useState('');
  const [emojiInput, setEmojiInput] = useState('');
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const insets = useSafeAreaInsets();

  const opacity = useSharedValue(0);
  const translateY = useSharedValue(300);

  useEffect(() => {
    if (visible) {
      opacity.value = withTiming(1, { duration: 200 });
      translateY.value = withTiming(0, { duration: 250 });

      if (group) {
        setName(group.name || '');
        setSelectedColor(group.color || PRESET_COLORS[0].hex);
        setSelectedEmoji(group.emoji || '');
        setEmojiInput(group.emoji || '');
      } else {
        setName('');
        setSelectedColor(PRESET_COLORS[0].hex);
        setSelectedEmoji('');
        setEmojiInput('');
      }
    } else {
      opacity.value = withTiming(0, { duration: 150 });
      translateY.value = withTiming(300, { duration: 150 });
    }
  }, [visible, group]);

  useEffect(() => {
    if (!visible) {
      setKeyboardHeight(0);
    }
  }, [visible]);

  useEffect(() => {
    const handleKeyboardShow = (event: any) => {
      setKeyboardHeight(event?.endCoordinates?.height || 0);
    };

    const handleKeyboardHide = () => {
      setKeyboardHeight(0);
    };

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showListener = Keyboard.addListener(showEvent, handleKeyboardShow);
    const hideListener = Keyboard.addListener(hideEvent, handleKeyboardHide);

    return () => {
      showListener.remove();
      hideListener.remove();
    };
  }, []);

  const animatedOverlayStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  const animatedSheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const handleSave = () => {
    if (!name.trim()) {
      return;
    }

    const groupData: Partial<Group> = {
      ...group,
      name: name.trim(),
      color: selectedColor,
      emoji: selectedEmoji || undefined,
    };

    onSave(groupData);
    onClose();
  };

  if (!visible) return null;

  return (
    <Modal
      transparent
      visible={visible}
      animationType="none"
      onRequestClose={onClose}
      presentationStyle="overFullScreen"
      statusBarTranslucent
    >
      <View style={styles.modalRoot}>
        <Animated.View style={[styles.overlay, animatedOverlayStyle]}>
          <TouchableOpacity
            style={styles.backdrop}
            activeOpacity={1}
            onPress={onClose}
          />
        </Animated.View>

        <Animated.View style={[styles.sheet, animatedSheetStyle]}>
          <BlurView intensity={25} tint="dark" style={styles.blurContainer}>
            {/* Header */}
            <View style={styles.header}>
              <Text style={styles.headerTitle}>
                {group ? 'Edit Group' : 'New Group'}
              </Text>
              <TouchableOpacity onPress={onClose} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
                <Ionicons name="close" size={24} color="rgba(255, 255, 255, 0.6)" />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.content}
              contentContainerStyle={styles.contentContainer}
              showsVerticalScrollIndicator
              scrollEnabled
              bounces
              overScrollMode="always"
              scrollEventThrottle={16}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            >
              {/* Name Input */}
              <View style={styles.section}>
                <View style={styles.sectionLabel}>
                  <Ionicons name="text" size={14} color="#98DDE4" />
                  <Text style={styles.label}>Group Name</Text>
                </View>
                <View style={styles.inputWrapper}>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g., Computer Science"
                    placeholderTextColor="rgba(255, 255, 255, 0.3)"
                    value={name}
                    onChangeText={setName}
                    maxLength={50}
                    returnKeyType="done"
                    blurOnSubmit={true}
                  />
                </View>
              </View>

              {/* Color Picker */}
              <View style={styles.section}>
                <View style={styles.sectionLabel}>
                  <Ionicons name="color-palette" size={14} color="#98DDE4" />
                  <Text style={styles.label}>Color</Text>
                </View>
                <View style={styles.colorGrid}>
                  {PRESET_COLORS.map((color) => (
                    <TouchableOpacity
                      key={color.hex}
                      style={[
                        styles.colorOption,
                        { backgroundColor: color.hex },
                        selectedColor === color.hex && styles.colorSelected,
                      ]}
                      onPress={() => setSelectedColor(color.hex)}
                      activeOpacity={0.7}
                    >
                      {selectedColor === color.hex && (
                        <Ionicons name="checkmark" size={18} color="#000000" />
                      )}
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Emoji Picker */}
              <View style={styles.section}>
                <View style={styles.sectionLabel}>
                  <Ionicons name="happy" size={14} color="#98DDE4" />
                  <Text style={styles.label}>Emoji (optional)</Text>
                </View>

                {/* Emoji Input */}
                <View style={styles.inputWrapper}>
                  <TextInput
                    style={[
                      styles.input,
                      emojiInput.length > 0 && styles.inputCentered,
                    ]}
                    placeholder="Paste an emoji or select below"
                    placeholderTextColor="rgba(255, 255, 255, 0.3)"
                    value={emojiInput}
                    onChangeText={(text) => {
                      // Emoji validation regex - matches most common emojis
                      const emojiRegex = /[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu;
                      const emojis = text.match(emojiRegex);

                      if (emojis && emojis.length > 0) {
                        // Take only the first emoji
                        const emoji = emojis[0];
                        setEmojiInput(emoji);
                        setSelectedEmoji(emoji);
                      } else if (text.length === 0) {
                        // Allow clearing
                        setEmojiInput('');
                        setSelectedEmoji('');
                      }
                      // Ignore non-emoji input
                    }}
                    maxLength={4}
                    returnKeyType="done"
                    blurOnSubmit={true}
                  />
                </View>

                {/* Preset Emojis Grid */}
                <View style={styles.emojiGrid}>
                  {PRESET_EMOJIS.map((emoji, index) => (
                    <TouchableOpacity
                      key={`emoji-${index}`}
                      style={[
                        styles.emojiOption,
                        selectedEmoji === emoji && styles.emojiSelected,
                      ]}
                      onPress={() => {
                        // Allow deselecting by tapping the same emoji
                        if (selectedEmoji === emoji) {
                          setSelectedEmoji('');
                          setEmojiInput('');
                        } else {
                          setSelectedEmoji(emoji);
                          setEmojiInput(emoji);
                        }
                      }}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.emojiText}>{emoji}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Preview */}
              <View style={styles.section}>
                <View style={styles.sectionLabel}>
                  <Ionicons name="eye" size={14} color="#98DDE4" />
                  <Text style={styles.label}>Preview</Text>
                </View>
                <View style={styles.preview}>
                  <View
                    style={[
                      styles.previewIcon,
                      { backgroundColor: `${selectedColor}15`, borderColor: `${selectedColor}30` },
                    ]}
                  >
                    {selectedEmoji ? (
                      <Text style={styles.previewEmoji}>{selectedEmoji}</Text>
                    ) : (
                      <Ionicons name="help" size={24} color="rgba(255, 255, 255, 0.3)" />
                    )}
                  </View>
                  <Text style={styles.previewText}>
                    {name.trim() || 'Group Name'}
                  </Text>
                </View>
              </View>

            </ScrollView>

            {/* Footer Buttons */}
            <View style={[styles.footer, { paddingBottom: Math.max(16, insets.bottom + 16) }]}>
              <TouchableOpacity
                style={[styles.button, styles.cancelButton]}
                onPress={onClose}
                activeOpacity={0.8}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>

              <LinearGradient
                colors={['rgba(152, 221, 228, 0.4)', 'rgba(152, 221, 228, 0.2)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[
                  styles.button,
                  !name.trim() && styles.saveButtonDisabled,
                ]}
              >
                <TouchableOpacity
                  onPress={handleSave}
                  disabled={!name.trim()}
                  style={styles.saveButtonInner}
                >
                  <Text style={styles.saveButtonText}>
                    {group ? 'Save' : 'Create'}
                  </Text>
                </TouchableOpacity>
              </LinearGradient>
            </View>
          </BlurView>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  backdrop: {
    flex: 1,
  },
  sheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(10, 10, 10, 0.9)',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '70%',
    width: '100%',
    overflow: 'hidden',
    borderTopWidth: 1,
    borderTopColor: 'rgba(152, 221, 228, 0.15)',
  },
  blurContainer: {
    flexDirection: 'column',
    height: '100%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(152, 221, 228, 0.1)',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
  },
  section: {
    marginBottom: 20,
  },
  sectionLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: '#98DDE4',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  inputWrapper: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  input: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#FFFFFF',
    fontWeight: '400',
  },
  inputCentered: {
    textAlign: 'center',
    fontSize: 24,
  },
  colorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  colorOption: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorSelected: {
    borderColor: '#FFFFFF',
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  emojiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
    justifyContent: 'center',
  },
  emojiOption: {
    width: 48,
    height: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  emojiSelected: {
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
    borderColor: 'rgba(152, 221, 228, 0.4)',
    borderWidth: 2,
  },
  emojiText: {
    fontSize: 20,
    lineHeight: 24,
    textAlign: 'center',
  },
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  previewIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
    borderWidth: 1,
  },
  previewText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  previewEmoji: {
    fontSize: 24,
    lineHeight: 28,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(152, 221, 228, 0.1)',
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
  },
  button: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cancelButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  cancelButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  saveButtonDisabled: {
    opacity: 0.4,
  },
  saveButtonInner: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
