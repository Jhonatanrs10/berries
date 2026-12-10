import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  Pressable,
  StyleSheet,
  Alert,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import Colors from '../../constants/Colors';
import { useColorScheme } from '../useColorScheme';
import {
  BackupTarget,
  exportBackupData,
  importBackupData,
  clearBackupData,
} from '../../utils/backupService';

type ActionMode = 'import' | 'export' | 'clear' | null;

interface BackupModalProps {
  visible: boolean;
  onClose: () => void;
}

const TARGET_ITEMS: {
  id: BackupTarget;
  labelKey: string;
  subtitleKey: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    id: 'global',
    labelKey: 'backup.targets.global',
    subtitleKey: 'backup.targets.global_sub',
    icon: 'globe-outline',
  },
  {
    id: 'animes',
    labelKey: 'backup.targets.animes',
    subtitleKey: 'backup.targets.animes_sub',
    icon: 'tv-outline',
  },
  {
    id: 'finance',
    labelKey: 'backup.targets.finance',
    subtitleKey: 'backup.targets.finance_sub',
    icon: 'cash-outline',
  },
  {
    id: 'todo',
    labelKey: 'backup.targets.todo',
    subtitleKey: 'backup.targets.todo_sub',
    icon: 'checkbox-outline',
  },
  {
    id: 'market_products',
    labelKey: 'backup.targets.market_products',
    subtitleKey: 'backup.targets.market_products_sub',
    icon: 'pricetag-outline',
  },
  {
    id: 'market_list',
    labelKey: 'backup.targets.market_list',
    subtitleKey: 'backup.targets.market_list_sub',
    icon: 'cart-outline',
  },
];

export default function BackupModal({ visible, onClose }: BackupModalProps) {
  const { t } = useTranslation();
  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme] ?? Colors.light;

  const [actionMode, setActionMode] = useState<ActionMode>(null);
  const [loading, setLoading] = useState(false);

  const handleClose = () => {
    if (loading) return;
    setActionMode(null);
    onClose();
  };

  const executeAction = async (mode: Exclude<ActionMode, null>, target: BackupTarget) => {
    try {
      setLoading(true);
      let result = null;

      if (mode === 'export') {
        result = await exportBackupData(target);
      } else if (mode === 'import') {
        result = await importBackupData(target);
      } else if (mode === 'clear') {
        result = await clearBackupData(target);
      }

      if (result) {
        Alert.alert(result.title, result.message);
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : t('backup.unexpected_error');
      Alert.alert(t('return.error'), msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectTarget = (target: BackupTarget, label: string) => {
    if (!actionMode || loading) return;

    if (actionMode === 'clear') {
      Alert.alert(
        t('backup.confirm_clear_title'),
        t('backup.confirm_clear_msg', { target: label }),
        [
          { text: t('button.cancel'), style: 'cancel' },
          {
            text: t('backup.erase'),
            style: 'destructive',
            onPress: () => executeAction('clear', target),
          },
        ]
      );
      return;
    }

    executeAction(actionMode, target);
  };

  const getHeaderTitle = () => {
    if (actionMode === 'import') return t('backup.import_title');
    if (actionMode === 'export') return t('backup.export_title');
    if (actionMode === 'clear') return t('backup.clear_title');
    return t('backup.modal_title');
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
    >
      <View style={styles.overlay}>
        <View
          style={[
            styles.modalCard,
            {
              backgroundColor: colors.background_secondary,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.header}>
            {actionMode ? (
              <Pressable
                onPress={() => setActionMode(null)}
                disabled={loading}
                style={styles.iconBtn}
              >
                <Ionicons name="arrow-back" size={22} color={colors.text_primary} />
              </Pressable>
            ) : (
              <View style={styles.iconPlaceholder} />
            )}

            <Text style={[styles.headerTitle, { color: colors.text_primary }]}>
              {getHeaderTitle()}
            </Text>

            <Pressable onPress={handleClose} disabled={loading} style={styles.iconBtn}>
              <Ionicons name="close" size={22} color={colors.text_primary} />
            </Pressable>
          </View>

          {loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color={colors.button_primary} />
              <Text style={[styles.loadingText, { color: colors.text_primary }]}>
                {t('backup.processing')}
              </Text>
            </View>
          ) : !actionMode ? (
            <View style={styles.actionsContainer}>
              <Pressable
                onPress={() => setActionMode('import')}
                style={[styles.mainActionBtn, { backgroundColor: colors.info }]}
              >
                <Ionicons name="download-outline" size={22} color="#FFF" />
                <Text style={styles.mainActionText}>{t('button.import')}</Text>
              </Pressable>

              <Pressable
                onPress={() => setActionMode('export')}
                style={[styles.mainActionBtn, { backgroundColor: colors.warning }]}
              >
                <Ionicons name="share-outline" size={22} color="#FFF" />
                <Text style={styles.mainActionText}>{t('button.export')}</Text>
              </Pressable>

              <Pressable
                onPress={() => setActionMode('clear')}
                style={[styles.mainActionBtn, { backgroundColor: colors.danger }]}
              >
                <Ionicons name="trash-outline" size={22} color="#FFF" />
                <Text style={styles.mainActionText}>{t('button.clear_database')}</Text>
              </Pressable>
            </View>
          ) : (
            <ScrollView style={styles.targetsList} showsVerticalScrollIndicator={false}>
              {TARGET_ITEMS.map((opt) => {
                const label = t(opt.labelKey);
                const subtitle =
                  actionMode === 'clear'
                    ? t('backup.clear_target_subtitle')
                    : t(opt.subtitleKey);

                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => handleSelectTarget(opt.id, label)}
                    style={[
                      styles.targetRow,
                      {
                        backgroundColor: colors.background_primary,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name={opt.icon}
                      size={22}
                      color={actionMode === 'clear' ? colors.danger : colors.text_primary}
                    />
                    <View style={styles.targetTextWrapper}>
                      <Text style={[styles.targetTitle, { color: colors.text_primary }]}>
                        {label}
                      </Text>
                      <Text
                        style={[
                          styles.targetSubtitle,
                          { color: colors.text_secondary || '#888' },
                        ]}
                      >
                        {subtitle}
                      </Text>
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={colors.text_secondary || '#888'}
                    />
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '85%',
    borderWidth: 1,
    borderRadius: 0,
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  iconBtn: {
    padding: 4,
  },
  iconPlaceholder: {
    width: 30,
  },
  loadingBox: {
    paddingVertical: 35,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 15,
    fontWeight: 'bold',
  },
  actionsContainer: {
    gap: 12,
    paddingVertical: 6,
  },
  mainActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 0,
  },
  mainActionText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
  targetsList: {
    maxHeight: 380,
  },
  targetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
    borderRadius: 0,
    marginBottom: 8,
    gap: 12,
  },
  targetTextWrapper: {
    flex: 1,
  },
  targetTitle: {
    fontSize: 15,
    fontWeight: 'bold',
  },
  targetSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
});