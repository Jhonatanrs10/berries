import { useTranslation } from 'react-i18next';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Alert, Platform, ScrollView } from 'react-native';
import { Text, View } from '../../components/Themed';
import AsyncStorage from '@react-native-async-storage/async-storage';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as Clipboard from 'expo-clipboard';
import Colors from '../../constants/Colors';
import { useColorScheme } from '../../components/useColorScheme';

type HistoryItem = {
  product: string;
  unitValue: number;
  quantity: number;
  date?: string;
  market?: string;
};

type ExportMode = 'copy' | 'share';

const formatDateToBR = (d: Date): string => {
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

const TEST_PRODUCTS = [
  'Arroz 5kg',
  'Feijao Carioca 1kg',
  'Macarrao Espaguete',
  'Oleo de Soja',
  'Acucar Cristal 2kg',
  'Cafe Torrado e Moido',
  'Leite Integral 1L',
  'Pao de Forma',
  'Manteiga 200g',
  'Queijo Mussarela',
  'Presunto Fatiado',
  'Peito de Frango 1kg',
  'Carne Moida 1kg',
  'Ovos Duzia',
  'Detergente Liquido',
  'Sabao em Po 1kg',
  'Agua Sanitaria 2L',
  'Papel Higienico',
  'Creme Dental',
  'Sabonete',
];

export default function ProductsScreen() {
  const { t } = useTranslation();
  const [exportPickerDate, setExportPickerDate] = useState<Date>(new Date());
  const [showExportDatePicker, setShowExportDatePicker] = useState(false);
  const [exportMode, setExportMode] = useState<ExportMode>('copy');

  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme];

  const importTestProducts = async () => {
    if (!__DEV__) return;

    try {
      const saved = await AsyncStorage.getItem('products');
      const current: string[] = saved ? JSON.parse(saved) : [];
      const updated = [...new Set([...current, ...TEST_PRODUCTS])];

      await AsyncStorage.setItem('products', JSON.stringify(updated));
      Alert.alert(
        t('return.success'),
        t('return.items_imported', { count: TEST_PRODUCTS.length })
      );
    } catch (error) {
      console.error('Erro ao importar produtos de teste:', error);
      Alert.alert(t('return.error'), t('return.error_import_format'));
    }
  };

  const formatNumberBR = (num: number): string =>
    num.toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const getHistoryByDate = async (targetDateStr: string): Promise<HistoryItem[] | null> => {
    const stored = await AsyncStorage.getItem('history');
    const history: HistoryItem[] = stored ? JSON.parse(stored) : [];
    const fallbackToday = formatDateToBR(new Date());

    const filteredItems = history.filter(
      (item) => (item.date || fallbackToday) === targetDateStr
    );

    if (filteredItems.length === 0) {
      Alert.alert(t('return.warning'), t('return.none'));
      return null;
    }

    return filteredItems;
  };

  const getFormattedHistoryContent = async (targetDateStr: string): Promise<string | null> => {
    const history = await getHistoryByDate(targetDateStr);
    if (!history) return null;

    let totalGeral = 0;
    const groupedByMarket = new Map<string, HistoryItem[]>();

    for (const item of history) {
      const marketLabel = (item.market || '').trim() || t('return.none');
      const existing = groupedByMarket.get(marketLabel) || [];
      existing.push(item);
      groupedByMarket.set(marketLabel, existing);
    }

    const sections: string[] = [];

    groupedByMarket.forEach((items, marketLabel) => {
      const linhas = items.map((item) => {
        const totalItem = item.unitValue * item.quantity;
        totalGeral += totalItem;

        const unitFormatted = item.unitValue.toLocaleString('pt-BR', {
          style: 'currency',
          currency: 'BRL',
        });
        const totalItemFormatted = totalItem.toLocaleString('pt-BR', {
          style: 'currency',
          currency: 'BRL',
        });

        return `${item.product} ${item.quantity}x ${unitFormatted} (${totalItemFormatted})`;
      });

      sections.push(`Local: ${marketLabel}\n${linhas.join('\n')}`);
    });

    const totalFormatado = totalGeral.toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });

    return `Data: ${targetDateStr}\n\n${sections.join('\n\n')}\n\nTotal: ${totalFormatado}`;
  };

  const getSpreadsheetHistoryContent = async (targetDateStr: string): Promise<string | null> => {
    const history = await getHistoryByDate(targetDateStr);
    if (!history) return null;

    const header = 'Data;Local;Produto;Quantidade;Valor Unitario;Total';
    const linhas = history.map((item) => {
      const totalItem = item.unitValue * item.quantity;
      const safeDate = (item.date || '').replace(/;/g, ',').trim();
      const safeMarket = (item.market || '').replace(/;/g, ',').trim();
      const safeProduct = (item.product || '').replace(/;/g, ',').trim();

      return [
        safeDate,
        safeMarket,
        safeProduct,
        item.quantity,
        formatNumberBR(item.unitValue),
        formatNumberBR(totalItem),
      ].join(';');
    });

    return [header, ...linhas].join('\n');
  };

  const executeHistoryExportForDate = async (pickedDate: Date, mode: ExportMode) => {
    const targetDateStr = formatDateToBR(pickedDate);

    if (mode === 'share') {
      try {
        const content = await getSpreadsheetHistoryContent(targetDateStr);
        if (!content) return;

        const fileUri = FileSystem.documentDirectory + 'history.txt';

        await FileSystem.writeAsStringAsync(fileUri, content, {
          encoding: FileSystem.EncodingType.UTF8,
        });

        await Sharing.shareAsync(fileUri);
      } catch (error) {
        console.error('Erro ao exportar histórico:', error);
      }
      return;
    }

    try {
      const content = await getFormattedHistoryContent(targetDateStr);
      if (!content) return;

      await Clipboard.setStringAsync(content);
      Alert.alert(t('return.success'), t('return.clipboard'));
    } catch (error) {
      console.error('Erro ao copiar histórico:', error);
    }
  };

  const openExportDatePicker = (mode: ExportMode) => {
    setExportMode(mode);
    setExportPickerDate(new Date());
    setShowExportDatePicker(true);
  };

  const handleExportDateChange = async (event: DateTimePickerEvent, pickedDate?: Date) => {
    if (Platform.OS === 'android') {
      setShowExportDatePicker(false);
    }

    if (event.type === 'dismissed') {
      setShowExportDatePicker(false);
      return;
    }

    if (event.type === 'set' && pickedDate) {
      setExportPickerDate(pickedDate);
      setShowExportDatePicker(false);
      await executeHistoryExportForDate(pickedDate, exportMode);
    }
  };

  return (
    <ScrollView contentContainerStyle={[styles.container, { backgroundColor: colors.background_primary }]}>
      <View style={styles.header}>
        <Pressable
          onLongPress={() => openExportDatePicker('share')}
          onPress={() => openExportDatePicker('copy')}
          style={[styles.button, { backgroundColor: colors.success }]}
        >
          <Text style={styles.buttonText}>{t('return.export_history')}</Text>
        </Pressable>

        {showExportDatePicker && (
          <DateTimePicker
            value={exportPickerDate}
            mode="date"
            display="default"
            onChange={handleExportDateChange}
          />
        )}
      </View>

      {__DEV__ && (
        <View style={styles.footer}>
          <Pressable
            onPress={importTestProducts}
            style={[styles.button, { backgroundColor: colors.info }]}
          >
            <Text style={styles.buttonText}>DEV: Importar Teste ({TEST_PRODUCTS.length})</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 20,
    justifyContent: 'space-between',
  },
  header: {
    paddingTop: 10,
    backgroundColor: 'transparent',
  },
  footer: {
    paddingBottom: 0,
    backgroundColor: 'transparent',
  },
  button: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.2,
        shadowRadius: 3,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  buttonText: {
    color: 'white',
    fontWeight: 'bold',
    fontSize: 16,
  },
});