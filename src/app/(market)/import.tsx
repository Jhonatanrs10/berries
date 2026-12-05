import { useTranslation } from 'react-i18next';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Alert, Platform, ScrollView } from 'react-native';
import { Text, View } from '../../components/Themed';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import * as FileSystem from 'expo-file-system/legacy';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import * as Clipboard from 'expo-clipboard';
import Colors from '../../constants/Colors';
import { useColorScheme } from '../../components/useColorScheme';
import ButtonTT from "../../components/Jhonatanrs/ButtonTT";

type HistoryItem = {
  product: string;
  unitValue: number;
  quantity: number;
  date?: string;
  market?: string;
};

type ExportMode = 'copy' | 'share';

const LIST_HEADER = 'data,local,produto,quantidade,valor;';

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
  const [products, setProducts] = useState<string[]>([]);
  const [exportPickerDate, setExportPickerDate] = useState<Date>(new Date());
  const [showExportDatePicker, setShowExportDatePicker] = useState(false);
  const [exportMode, setExportMode] = useState<ExportMode>('copy');

  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme];

  const loadProducts = async () => {
    const saved = await AsyncStorage.getItem('products');
    if (saved) setProducts(JSON.parse(saved));
  };

  const saveProducts = async (newProducts: string[]) => {
    setProducts(newProducts);
    await AsyncStorage.setItem('products', JSON.stringify(newProducts));
  };

  useFocusEffect(
    React.useCallback(() => {
      loadProducts();
    }, [])
  );

  const readPickedFileText = async (
    asset: DocumentPicker.DocumentPickerAsset
  ): Promise<string> => {
    try {
      const pickedFile = new File(asset.uri);
      return await pickedFile.text();
    } catch {}

    try {
      const response = await fetch(asset.uri);
      if (response.ok) {
        return await response.text();
      }
    } catch {}

    return await FileSystem.readAsStringAsync(asset.uri, {
      encoding: FileSystem.EncodingType.UTF8,
    });
  };

  const importTestProducts = async () => {
    if (!__DEV__) return;

    try {
      const saved = await AsyncStorage.getItem('products');
      const current: string[] = saved ? JSON.parse(saved) : [];
      const updated = [...new Set([...current, ...TEST_PRODUCTS])];

      await saveProducts(updated);
      Alert.alert(
        t('return.success'),
        t('return.items_imported', { count: TEST_PRODUCTS.length })
      );
    } catch (error) {
      console.error('Erro ao importar produtos de teste:', error);
      Alert.alert(t('return.error'), t('return.error_import_format'));
    }
  };

  const clearProducts = async () => {
    Alert.alert(
      t('button.clean'),
      t('return.warning_clean_database'),
      [
        { text: t('button.cancel'), style: "cancel" },
        {
          text: t('button.clean'),
          style: "destructive",
          onPress: async () => {
            await AsyncStorage.multiRemove(['products', 'markets', 'lastMarket', 'history']);
            setProducts([]);
          }
        }
      ]
    );
  };

  const exportProductsToFile = async () => {
    try {
      if (!products.length) {
        Alert.alert(t('return.warning'), t('return.error_export_items'));
        return;
      }

      const content = products.join(';\n') + ';';
      const fileUri = FileSystem.documentDirectory + 'products.txt';

      await FileSystem.writeAsStringAsync(fileUri, content, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      await Sharing.shareAsync(fileUri);
    } catch (error) {
      console.error(t('return.error'), error);
      Alert.alert(t('return.error'), t('return.error_export_market'));
    }
  };

  const importProductsFromFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/plain', 'text/*', '*/*'],
        copyToCacheDirectory: false,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) return;

      const content = await readPickedFileText(result.assets[0]);

      const newItems = content
        .split(';')
        .map((p) => p.trim())
        .filter((p) => p.length > 0);

      const saved = await AsyncStorage.getItem('products');
      const current = saved ? JSON.parse(saved) : [];

      const updated = [...new Set([...current, ...newItems])];

      await saveProducts(updated);
      Alert.alert(
        t('return.success'),
        t('return.items_imported', { count: newItems.length })
      );
    } catch (error) {
      console.error('Erro ao importar:', error);
      Alert.alert(t('return.error'), t('return.error_import_format'));
    }
  };

  const parseDecimalBRorUS = (rawValue: string): number => {
    const cleaned = rawValue.replace(/[^\d,.-]/g, '').trim();
    if (!cleaned) return NaN;

    if (cleaned.includes(',') && cleaned.includes('.')) {
      return parseFloat(cleaned.replace(/\./g, '').replace(',', '.'));
    }
    if (cleaned.includes(',')) {
      return parseFloat(cleaned.replace(',', '.'));
    }
    return parseFloat(cleaned);
  };

  const isHeaderEntry = (entry: string): boolean => {
    const normalized = entry.toLowerCase().replace(/\s+/g, '');
    return (
      normalized === 'data,local,produto,quantidade,valor' ||
      normalized === 'date,market,product,quantity,value' ||
      normalized === 'data,local,produto,quantidade,valorunitario'
    );
  };

  // Importa lista completa com cabeçalho opcional: data,local,produto,quantidade,valor;
  const importHistoryListFromFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/plain', 'text/*', '*/*'],
        copyToCacheDirectory: false,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) return;

      const content = await readPickedFileText(result.assets[0]);

      const entries = content
        .split(';')
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0 && !isHeaderEntry(entry));

      const parsedItems: HistoryItem[] = [];
      let skippedCount = 0;

      for (const entry of entries) {
        const parts = entry.split(',').map((p) => p.trim());
        if (parts.length < 5) {
          skippedCount++;
          continue;
        }

        const [dateStr, marketStr, productStr, qtyStr, valueStr] = parts;
        const quantity = parseInt(qtyStr, 10);
        const unitValue = parseDecimalBRorUS(valueStr);

        if (!productStr || isNaN(quantity) || quantity <= 0 || isNaN(unitValue) || unitValue < 0) {
          skippedCount++;
          continue;
        }

        parsedItems.push({
          date: dateStr || undefined,
          market: marketStr || undefined,
          product: productStr,
          quantity,
          unitValue,
        });
      }

      if (parsedItems.length === 0) {
        Alert.alert(t('return.error'), t('return.error_import_format'));
        return;
      }

      const storedHistory = await AsyncStorage.getItem('history');
      const currentHistory: HistoryItem[] = storedHistory ? JSON.parse(storedHistory) : [];
      const updatedHistory = [...currentHistory, ...parsedItems];
      await AsyncStorage.setItem('history', JSON.stringify(updatedHistory));

      // Adiciona produtos novos às sugestões
      const storedProducts = await AsyncStorage.getItem('products');
      const currentProducts: string[] = storedProducts ? JSON.parse(storedProducts) : [];
      const newProductNames = parsedItems.map((i) => i.product);
      const updatedProducts = [...new Set([...currentProducts, ...newProductNames])];
      await saveProducts(updatedProducts);

      // Adiciona locais novos à lista de mercados
      const storedMarkets = await AsyncStorage.getItem('markets');
      const currentMarkets: string[] = storedMarkets ? JSON.parse(storedMarkets) : [];
      const newMarketNames = parsedItems
        .map((i) => i.market)
        .filter((m): m is string => Boolean(m && m.trim()));
      const updatedMarkets = [...new Set([...currentMarkets, ...newMarketNames])];
      await AsyncStorage.setItem('markets', JSON.stringify(updatedMarkets));

      const msg = [
        t('return.items_imported', { count: parsedItems.length }),
        skippedCount > 0 ? t('return.items_skipped', { count: skippedCount }) : '',
      ]
        .filter(Boolean)
        .join(' ');

      Alert.alert(t('return.success'), msg);
    } catch (error) {
      console.error('Erro ao importar lista:', error);
      Alert.alert(t('return.error'), t('return.error_import_format'));
    }
  };

  // Exporta TODO o histórico com cabeçalho: data,local,produto,quantidade,valor;
  const exportHistoryListToFile = async () => {
    try {
      const stored = await AsyncStorage.getItem('history');
      const history: HistoryItem[] = stored ? JSON.parse(stored) : [];

      if (history.length === 0) {
        Alert.alert(t('return.warning'), t('return.none'));
        return;
      }

      const linhas = history.map((item) => {
        const safeDate = (item.date || '').replace(/[,;]/g, ' ').trim();
        const safeMarket = (item.market || '').replace(/[,;]/g, ' ').trim();
        const safeProduct = (item.product || '').replace(/[,;]/g, ' ').trim();
        const formattedValue = item.unitValue.toFixed(2);

        return `${safeDate},${safeMarket},${safeProduct},${item.quantity},${formattedValue};`;
      });

      const content = [LIST_HEADER, ...linhas].join('\n');
      const fileUri = FileSystem.documentDirectory + 'lista_compras.txt';

      await FileSystem.writeAsStringAsync(fileUri, content, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      await Sharing.shareAsync(fileUri);
    } catch (error) {
      console.error('Erro ao exportar lista:', error);
      Alert.alert(t('return.error'), t('return.error_export_market'));
    }
  };

  const clearMarketHistory = async () => {
    Alert.alert(
      t('return.clear_history'),
      t('return.clear_history_msg'),
      [
        { text: t('button.cancel'), style: 'cancel' },
        {
          text: t('button.clean'),
          style: 'destructive',
          onPress: async () => {
            await AsyncStorage.removeItem('history');
            Alert.alert(t('return.success'), t('return.clear_history'));
          }
        }
      ]
    );
  };

  const formatNumberBR = (num: number): string =>
    num.toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  // Filtra os itens da data escolhida no seletor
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

  // Conteúdo legível da data selecionada para copiar (toque curto)
  const getFormattedHistoryContent = async (targetDateStr: string): Promise<string | null> => {
    const history = await getHistoryByDate(targetDateStr);
    if (!history) return null;

    let totalGeral = 0;

    const linhas = history.map((item) => {
      const totalItem = item.unitValue * item.quantity;
      totalGeral += totalItem;

      const metaParts = [item.date, item.market].filter(Boolean);
      const metaPrefix = metaParts.length > 0 ? `[${metaParts.join(' - ')}] ` : '';

      return `${metaPrefix}${item.product} ${item.quantity}x ${item.unitValue.toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      })} (${totalItem.toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      })})`;
    });

    const totalFormatado = totalGeral.toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });

    return `${linhas.join('\n')}\n\nTotal: ${totalFormatado}`;
  };

  // Conteúdo separado por ponto e vírgula (;) da data selecionada para planilhas (longPress)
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
        {/* Linha 1: Importar / Exportar sugestões de produtos */}
        <View style={styles.rowButtons}>
          <Pressable
            onPress={importProductsFromFile}
            style={[styles.button, styles.halfButton, { backgroundColor: colors.info }]}
          >
            <Text style={styles.buttonText}>{t('button.import')} {t('market_tab.import')}</Text>
          </Pressable>

          <Pressable
            onPress={exportProductsToFile}
            style={[styles.button, styles.halfButton, { backgroundColor: colors.warning }]}
          >
            <Text style={styles.buttonText}>{t('button.export')} {t('market_tab.import')}</Text>
          </Pressable>
        </View>

        {/* Linha 2: Importar / Exportar lista completa com cabeçalho */}
        <View style={styles.rowButtons}>
          <Pressable
            onPress={importHistoryListFromFile}
            style={[styles.button, styles.halfButton, { backgroundColor: colors.info }]}
          >
            <Text style={styles.buttonText}>{t('button.import_list')}</Text>
          </Pressable>

          <Pressable
            onPress={exportHistoryListToFile}
            style={[styles.button, styles.halfButton, { backgroundColor: colors.warning }]}
          >
            <Text style={styles.buttonText}>{t('button.export_list')}</Text>
          </Pressable>
        </View>

        {/* Linha 3: Exportar Histórico (escolhe data no seletor) e Limpar Histórico */}
        <View style={styles.rowButtons}>
          <Pressable
            onLongPress={() => openExportDatePicker('share')}
            onPress={() => openExportDatePicker('copy')}
            style={[styles.button, styles.halfButton, { backgroundColor: colors.success }]}
          >
            <Text style={styles.buttonText}>{t('return.export_history')}</Text>
          </Pressable>

          <Pressable
            onLongPress={clearMarketHistory}
            style={[styles.button, styles.halfButton, { backgroundColor: colors.danger || '#FF3B30' }]}
          >
            <Text style={styles.buttonText}>{t('return.clear_history')}</Text>
          </Pressable>
        </View>

        {showExportDatePicker && (
          <DateTimePicker
            value={exportPickerDate}
            mode="date"
            display="default"
            onChange={handleExportDateChange}
          />
        )}
      </View>

      <View style={styles.footer}>
        {__DEV__ && (
          <Pressable
            onPress={importTestProducts}
            style={[styles.button, styles.devButton, { backgroundColor: colors.info }]}
          >
            <Text style={styles.buttonText}>DEV: Importar Teste ({TEST_PRODUCTS.length})</Text>
          </Pressable>
        )}

        <ButtonTT
          title={t("button.clear_database")}
          onLongPress={clearProducts}
          color={colors.danger}
        />
      </View>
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
    paddingVertical: 10,
    paddingHorizontal: 10,
    marginHorizontal: 5,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 50,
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
  devButton: {
    marginBottom: 10,
  },
  halfButton: {
    flex: 1,
  },
  buttonText: {
    color: 'white',
    fontWeight: 'bold',
    fontSize: 16,
  },
  rowButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
    backgroundColor: 'transparent',
  },
});