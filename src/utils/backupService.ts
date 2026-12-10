import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import i18n from '../i18n/i18n';
import {
  buscarAnimes,
  salvarAnime,
  recriarTabelaAnimes,
  buscarTransacoes,
  salvarTransacao,
  recriarTabela,
  buscarTarefas,
  salvarTarefa,
  recriarTabelaTarefas,
  recriarTabelaProdutos,
  Tarefa,
} from '../database/db';
import { formatarData } from './formatacao';

export type BackupTarget =
  | 'global'
  | 'animes'
  | 'finance'
  | 'todo'
  | 'market_products'
  | 'market_list';

export type HistoryItem = {
  product: string;
  unitValue: number;
  quantity: number;
  date?: string;
  market?: string;
};

interface BackupResult {
  success: boolean;
  title: string;
  message: string;
}

const MARKET_PRODUCTS_HEADER = 'Products;';
const MARKET_LIST_HEADER = 'data,local,produto,quantidade,valor;';

function t(key: string, params?: Record<string, unknown>): string {
  return String(i18n.t(key, params));
}

function getTodayFormatted(): string {
  return new Date().toLocaleDateString('pt-BR').replace(/\//g, '-');
}

async function readPickedFileText(
  asset: DocumentPicker.DocumentPickerAsset
): Promise<string> {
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
}

async function shareTextFile(
  filename: string,
  content: string,
  mimeType = 'text/plain',
  dialogTitle = t('backup.service.save_backup_dialog')
) {
  const fileUri = FileSystem.cacheDirectory + filename;
  await FileSystem.writeAsStringAsync(fileUri, content, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  const isAvailable = await Sharing.isAvailableAsync();
  if (!isAvailable) {
    throw new Error(t('backup.service.share_unavailable'));
  }

  await Sharing.shareAsync(fileUri, {
    UTI: mimeType === 'application/json' ? 'public.json' : 'public.plain-text',
    mimeType,
    dialogTitle,
  });
}

function escapeSemicolonField(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (
    str.includes(';') ||
    str.includes('"') ||
    str.includes('\n') ||
    str.startsWith(' ') ||
    str.endsWith(' ')
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseSemicolonLine(line: string): string[] {
  const result: string[] = [];
  let inQuote = false;
  let currentField = '';

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (!inQuote) {
        inQuote = true;
      } else if (i + 1 < line.length && line[i + 1] === '"') {
        currentField += '"';
        i++;
      } else {
        inQuote = false;
      }
    } else if (char === ';' && !inQuote) {
      result.push(currentField);
      currentField = '';
    } else {
      currentField += char;
    }
  }
  result.push(currentField);
  return result.map((f) => f.trim());
}

function parseDecimalBRorUS(rawValue: string): number {
  const cleaned = rawValue.replace(/[^\d,.-]/g, '').trim();
  if (!cleaned) return NaN;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    return parseFloat(cleaned.replace(/\./g, '').replace(',', '.'));
  }
  if (cleaned.includes(',')) {
    return parseFloat(cleaned.replace(',', '.'));
  }
  return parseFloat(cleaned);
}

// ============================================================================
// EXPORTAR
// ============================================================================

export async function exportBackupData(target: BackupTarget): Promise<BackupResult | null> {
  const today = getTodayFormatted();

  if (target === 'global') {
    const [animes, transacoes, tarefas, rawProducts, rawHistory] = await Promise.all([
      buscarAnimes(),
      buscarTransacoes(),
      buscarTarefas(),
      AsyncStorage.getItem('products'),
      AsyncStorage.getItem('history'),
    ]);

    const products: string[] = rawProducts ? JSON.parse(rawProducts) : [];
    const history: HistoryItem[] = rawHistory ? JSON.parse(rawHistory) : [];

    const payload = {
      app: 'Berries',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: {
        animes: animes || [],
        transacoes: transacoes || [],
        tarefas: tarefas || [],
        market: {
          products,
          history,
        },
      },
    };

    await shareTextFile(
      `berries_backup_${today}.json`,
      JSON.stringify(payload, null, 2),
      'application/json',
      t('backup.service.export_global_dialog')
    );

    return {
      success: true,
      title: t('backup.service.export_done_title'),
      message: t('backup.service.export_global_done'),
    };
  }

  if (target === 'animes') {
    const animes = await buscarAnimes();
    animes.sort((a, b) => a.id - b.id);

    const header = 'Name;Status;Release;Obs;Link;Seasons\n';
    const lines = animes.map(
      (a) =>
        `${escapeSemicolonField(a.nome)};${escapeSemicolonField(a.status)};${escapeSemicolonField(
          a.release_day
        )};${escapeSemicolonField(a.observacao)};${escapeSemicolonField(
          a.link
        )};${escapeSemicolonField(a.seasons)}`
    );

    await shareTextFile(
      `animes_${today}.txt`,
      header + lines.join('\n'),
      'text/plain',
      t('backup.service.save_animes_dialog')
    );

    return {
      success: true,
      title: t('return.success'),
      message: t('backup.service.animes_exported'),
    };
  }

  if (target === 'finance') {
    const transacoes = (await buscarTransacoes()) as any[];
    transacoes.sort((a, b) => a.id - b.id);

    const header = 'Description;Wallet;Category;Quantity;Value;Type;Action;Date\n';
    const lines = transacoes.map(
      (tr) =>
        `${escapeSemicolonField(tr.descricao)};${escapeSemicolonField(
          tr.caixa
        )};${escapeSemicolonField(tr.categoria)};${escapeSemicolonField(
          tr.quantidade
        )};${escapeSemicolonField(tr.valor)};${escapeSemicolonField(
          tr.tipo_transacao
        )};${escapeSemicolonField(tr.acao)};${escapeSemicolonField(tr.data)}`
    );

    await shareTextFile(
      `finance_${today}.txt`,
      header + lines.join('\n'),
      'text/plain',
      t('backup.service.save_finance_dialog')
    );

    return {
      success: true,
      title: t('return.success'),
      message: t('backup.service.finance_exported'),
    };
  }

  if (target === 'todo') {
    const tarefas = await buscarTarefas();
    tarefas.sort((a, b) => a.id - b.id);

    const header = 'Title;Description;Category;Minutes;Completed;Date\n';
    const lines = tarefas.map(
      (item) =>
        `${escapeSemicolonField(item.titulo)};${escapeSemicolonField(
          item.descricao
        )};${escapeSemicolonField(item.categoria)};${escapeSemicolonField(
          item.tempoMinutos
        )};${escapeSemicolonField(item.concluida ? 1 : 0)};${escapeSemicolonField(item.data)}`
    );

    await shareTextFile(
      `todo_${today}.txt`,
      header + lines.join('\n'),
      'text/plain',
      t('backup.service.save_todo_dialog')
    );

    return {
      success: true,
      title: t('return.success'),
      message: t('backup.service.todo_exported'),
    };
  }

  if (target === 'market_products') {
    const saved = await AsyncStorage.getItem('products');
    const products: string[] = saved ? JSON.parse(saved) : [];

    if (!products.length) {
      return {
        success: false,
        title: t('return.warning'),
        message: t('backup.service.no_products_export'),
      };
    }

    const content = [MARKET_PRODUCTS_HEADER, ...products.map((p) => `${p};`)].join('\n');
    await shareTextFile(
      'market_products.txt',
      content,
      'text/plain',
      t('backup.service.save_products_dialog')
    );

    return {
      success: true,
      title: t('return.success'),
      message: t('backup.service.products_exported'),
    };
  }

  if (target === 'market_list') {
    const saved = await AsyncStorage.getItem('history');
    const history: HistoryItem[] = saved ? JSON.parse(saved) : [];

    if (!history.length) {
      return {
        success: false,
        title: t('return.warning'),
        message: t('backup.service.no_history_export'),
      };
    }

    const lines = history.map((item) => {
      const safeDate = (item.date || '').replace(/[,;]/g, ' ').trim();
      const safeMarket = (item.market || '').replace(/[,;]/g, ' ').trim();
      const safeProduct = (item.product || '').replace(/[,;]/g, ' ').trim();
      const formattedValue = item.unitValue.toFixed(2);
      return `${safeDate},${safeMarket},${safeProduct},${item.quantity},${formattedValue};`;
    });

    await shareTextFile(
      'market_list.txt',
      [MARKET_LIST_HEADER, ...lines].join('\n'),
      'text/plain',
      t('backup.service.save_market_list_dialog')
    );

    return {
      success: true,
      title: t('return.success'),
      message: t('backup.service.market_list_exported'),
    };
  }

  return null;
}

// ============================================================================
// IMPORTAR (MODO MESCLAR / ADICIONAR)
// ============================================================================

export async function importBackupData(target: BackupTarget): Promise<BackupResult | null> {
  const pickerResult = await DocumentPicker.getDocumentAsync({
    type: target === 'global' ? ['application/json', '*/*'] : ['text/plain', 'text/*', '*/*'],
    copyToCacheDirectory: true,
  });

  if (pickerResult.canceled || !pickerResult.assets || pickerResult.assets.length === 0) {
    return null;
  }

  const content = await readPickedFileText(pickerResult.assets[0]);

  if (!content.trim()) {
    return {
      success: false,
      title: t('return.error'),
      message: t('backup.service.empty_file'),
    };
  }

  // --- GLOBAL JSON ---
  if (target === 'global') {
    const parsed = JSON.parse(content);
    const data = parsed?.data ?? parsed;

    if (!data || typeof data !== 'object') {
      throw new Error(t('backup.service.invalid_json_structure'));
    }

    let countAnimes = 0;
    let countFinance = 0;
    let countTodo = 0;
    let countProducts = 0;
    let countHistory = 0;

    if (Array.isArray(data.animes)) {
      for (const a of data.animes) {
        if (!a?.nome) continue;
        await salvarAnime({
          nome: a.nome,
          status: a.status || 'plan_to_watch',
          release_day: a.release_day || 'monday',
          observacao: a.observacao ?? null,
          link: a.link ?? null,
          seasons: a.seasons ?? null,
        });
        countAnimes++;
      }
    }

    if (Array.isArray(data.transacoes)) {
      for (const tr of data.transacoes) {
        if (!tr?.descricao) continue;
        await salvarTransacao({
          descricao: tr.descricao,
          caixa: tr.caixa || 'Geral',
          categoria: tr.categoria || 'Outros',
          quantidade: Number(tr.quantidade) || 1,
          valor: Number(tr.valor) || 0,
          tipo_transacao: tr.tipo_transacao || 'PIX',
          acao: tr.acao || 'saida',
          data: tr.data || formatarData(new Date()),
        });
        countFinance++;
      }
    }

    if (Array.isArray(data.tarefas)) {
      for (const tf of data.tarefas) {
        if (!tf?.titulo) continue;
        await salvarTarefa({
          titulo: tf.titulo,
          descricao: tf.descricao || '',
          categoria: tf.categoria || '',
          tempoMinutos: Number(tf.tempoMinutos) || 0,
          concluida: Boolean(tf.concluida),
          data: tf.data || formatarData(new Date()),
        });
        countTodo++;
      }
    }

    const incomingProducts: string[] = Array.isArray(data.market?.products)
      ? data.market.products.filter((p: unknown) => typeof p === 'string' && p.trim())
      : [];

    const incomingHistory: HistoryItem[] = Array.isArray(data.market?.history)
      ? data.market.history.filter(
          (h: any) => h && typeof h.product === 'string' && !isNaN(Number(h.unitValue))
        )
      : [];

    if (incomingProducts.length > 0 || incomingHistory.length > 0) {
      const savedProducts = await AsyncStorage.getItem('products');
      const currentProducts: string[] = savedProducts ? JSON.parse(savedProducts) : [];
      const historyProductNames = incomingHistory.map((h) => h.product);

      const mergedProducts = [
        ...new Set([...currentProducts, ...incomingProducts, ...historyProductNames]),
      ];
      await AsyncStorage.setItem('products', JSON.stringify(mergedProducts));
      countProducts = incomingProducts.length;
    }

    if (incomingHistory.length > 0) {
      const savedHistory = await AsyncStorage.getItem('history');
      const currentHistory: HistoryItem[] = savedHistory ? JSON.parse(savedHistory) : [];
      await AsyncStorage.setItem(
        'history',
        JSON.stringify([...currentHistory, ...incomingHistory])
      );
      countHistory = incomingHistory.length;
    }

    return {
      success: true,
      title: t('backup.service.global_import_done_title'),
      message: t('backup.service.global_import_summary', {
        animes: countAnimes,
        finance: countFinance,
        todo: countTodo,
        products: countProducts,
        history: countHistory,
      }),
    };
  }

  // --- ANIMES TXT ---
  if (target === 'animes') {
    const lines = content.split('\n');
    const header = lines[0].trim().split(';').map((h) => h.trim());
    const expected = ['Name', 'Status', 'Release', 'Obs', 'Link', 'Seasons'];

    if (!expected.every((col) => header.includes(col))) {
      return {
        success: false,
        title: t('return.invalid_format'),
        message: t('backup.service.expected_header', {
          header: 'Name;Status;Release;Obs;Link;Seasons',
        }),
      };
    }

    let imported = 0;
    let errors = 0;

    for (let i = 1; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      const values = parseSemicolonLine(lines[i]);
      try {
        const nome = values[header.indexOf('Name')];
        const status = values[header.indexOf('Status')]?.toLowerCase();
        const release_day = values[header.indexOf('Release')]?.toLowerCase();

        if (!nome || !status || !release_day) {
          throw new Error(t('backup.service.missing_required_fields'));
        }

        await salvarAnime({
          nome,
          status: status as any,
          release_day: release_day as any,
          observacao: values[header.indexOf('Obs')] || null,
          link: values[header.indexOf('Link')] || null,
          seasons: values[header.indexOf('Seasons')] || null,
        });
        imported++;
      } catch {
        errors++;
      }
    }

    return {
      success: true,
      title: t('return.import_completed'),
      message: t('backup.service.imported_failed_summary', { imported, errors }),
    };
  }

  // --- FINANCE TXT ---
  if (target === 'finance') {
    const lines = content.split('\n');
    const header = lines[0].trim().split(';').map((h) => h.trim());
    const expected = [
      'Description',
      'Wallet',
      'Category',
      'Quantity',
      'Value',
      'Type',
      'Action',
      'Date',
    ];

    if (!expected.every((col) => header.includes(col))) {
      return {
        success: false,
        title: t('return.invalid_format'),
        message: t('backup.service.expected_header', {
          header: 'Description;Wallet;Category;Quantity;Value;Type;Action;Date',
        }),
      };
    }

    let imported = 0;
    let errors = 0;

    for (let i = 1; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      const values = parseSemicolonLine(lines[i]);
      try {
        const rawAcao = values[header.indexOf('Action')].toLowerCase();
        const acao =
          rawAcao === 'entrada' || rawAcao === 'ganho'
            ? 'entrada'
            : rawAcao === 'saida' || rawAcao === 'gasto'
            ? 'saida'
            : null;
        if (!acao) throw new Error(t('backup.service.invalid_action'));

        let rawDate = values[header.indexOf('Date')];
        if (rawDate.includes('-')) rawDate = rawDate.replace(/-/g, '/');

        const quantidade = parseInt(values[header.indexOf('Quantity')], 10);
        const valor = parseFloat(values[header.indexOf('Value')]);
        if (isNaN(quantidade) || isNaN(valor)) {
          throw new Error(t('backup.service.invalid_numbers'));
        }

        await salvarTransacao({
          descricao: values[header.indexOf('Description')],
          caixa: values[header.indexOf('Wallet')],
          categoria: values[header.indexOf('Category')],
          quantidade,
          valor,
          tipo_transacao: values[header.indexOf('Type')],
          acao,
          data: formatarData(rawDate),
        });
        imported++;
      } catch {
        errors++;
      }
    }

    return {
      success: true,
      title: t('return.import_completed'),
      message: t('backup.service.imported_failed_summary', { imported, errors }),
    };
  }

  // --- TODO TXT ---
  if (target === 'todo') {
    const lines = content.split('\n');
    const header = lines[0].trim().split(';').map((h) => h.trim());
    const expected = ['Title', 'Description', 'Category', 'Minutes', 'Completed', 'Date'];

    if (!expected.every((col) => header.includes(col))) {
      return {
        success: false,
        title: t('return.invalid_format'),
        message: t('backup.service.expected_header', {
          header: 'Title;Description;Category;Minutes;Completed;Date',
        }),
      };
    }

    let imported = 0;
    let errors = 0;

    for (let i = 1; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      const values = parseSemicolonLine(lines[i]);
      try {
        const titulo = values[header.indexOf('Title')];
        if (!titulo) throw new Error(t('backup.service.empty_title'));

        const rawCompleted = values[header.indexOf('Completed')]?.toLowerCase();
        const concluida =
          rawCompleted === '1' || rawCompleted === 'true' || rawCompleted === 'sim';

        let rawDate = values[header.indexOf('Date')];
        if (rawDate && rawDate.includes('-')) rawDate = rawDate.replace(/-/g, '/');

        const tarefa: Omit<Tarefa, 'id'> = {
          titulo,
          descricao: values[header.indexOf('Description')] || '',
          categoria: values[header.indexOf('Category')] || '',
          tempoMinutos: parseInt(values[header.indexOf('Minutes')], 10) || 0,
          concluida,
          data: rawDate ? formatarData(rawDate) : formatarData(new Date()),
        };

        await salvarTarefa(tarefa);
        imported++;
      } catch {
        errors++;
      }
    }

    return {
      success: true,
      title: t('return.import_completed'),
      message: t('backup.service.imported_failed_summary', { imported, errors }),
    };
  }

  // --- MARKET PRODUCTS TXT ---
  if (target === 'market_products') {
    const rawEntries = content.split(';').map((p) => p.trim());
    const firstEntry = rawEntries[0]?.toLowerCase() ?? '';

    if (firstEntry !== 'products') {
      return {
        success: false,
        title: t('return.invalid_format'),
        message: t('backup.service.expected_header', {
          header: 'Products;',
        }),
      };
    }

    const newItems = rawEntries.slice(1).filter((p) => p.length > 0);

    if (!newItems.length) {
      return {
        success: false,
        title: t('return.error'),
        message: t('backup.service.no_valid_products'),
      };
    }

    const saved = await AsyncStorage.getItem('products');
    const current: string[] = saved ? JSON.parse(saved) : [];
    const updated = [...new Set([...current, ...newItems])];

    await AsyncStorage.setItem('products', JSON.stringify(updated));
    return {
      success: true,
      title: t('return.import_completed'),
      message: t('backup.service.products_processed', { count: newItems.length }),
    };
  }

  // --- MARKET LIST TXT ---
  if (target === 'market_list') {
    const isHeader = (entry: string) => {
      const norm = entry.toLowerCase().replace(/\s+/g, '');
      return (
        norm === 'data,local,produto,quantidade,valor' ||
        norm === 'date,market,product,quantity,value' ||
        norm === 'data,local,produto,quantidade,valorunitario'
      );
    };

    const rawEntries = content.split(';').map((e) => e.trim());
    const firstNonEmptyEntry = rawEntries.find((e) => e.length > 0) ?? '';

    if (!isHeader(firstNonEmptyEntry)) {
      return {
        success: false,
        title: t('return.invalid_format'),
        message: t('backup.service.expected_header', {
          header: 'data,local,produto,quantidade,valor;',
        }),
      };
    }

    const entries = rawEntries.filter((e) => e.length > 0 && !isHeader(e));

    const parsedItems: HistoryItem[] = [];
    let skipped = 0;

    for (const entry of entries) {
      const parts = entry.split(',').map((p) => p.trim());
      if (parts.length < 5) {
        skipped++;
        continue;
      }

      const [dateStr, marketStr, productStr, qtyStr, valueStr] = parts;
      const quantity = parseInt(qtyStr, 10);
      const unitValue = parseDecimalBRorUS(valueStr);

      if (!productStr || isNaN(quantity) || quantity <= 0 || isNaN(unitValue) || unitValue < 0) {
        skipped++;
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

    if (!parsedItems.length) {
      return {
        success: false,
        title: t('return.error'),
        message: t('backup.service.invalid_shopping_list_format'),
      };
    }

    const storedHistory = await AsyncStorage.getItem('history');
    const currentHistory: HistoryItem[] = storedHistory ? JSON.parse(storedHistory) : [];
    await AsyncStorage.setItem('history', JSON.stringify([...currentHistory, ...parsedItems]));

    const storedProducts = await AsyncStorage.getItem('products');
    const currentProducts: string[] = storedProducts ? JSON.parse(storedProducts) : [];
    const updatedProducts = [...new Set([...currentProducts, ...parsedItems.map((i) => i.product)])];
    await AsyncStorage.setItem('products', JSON.stringify(updatedProducts));

    return {
      success: true,
      title: t('return.import_completed'),
      message:
        t('backup.service.market_list_summary', { imported: parsedItems.length }) +
        (skipped > 0 ? t('backup.service.market_list_skipped', { skipped }) : ''),
    };
  }

  return null;
}

// ============================================================================
// LIMPAR BANCO DE DADOS
// ============================================================================

export async function clearBackupData(target: BackupTarget): Promise<BackupResult> {
  if (target === 'global') {
    await Promise.all([
      recriarTabelaAnimes(),
      recriarTabela(),
      recriarTabelaTarefas(),
      recriarTabelaProdutos(),
      AsyncStorage.multiRemove(['products', 'history']),
    ]);

    return {
      success: true,
      title: t('backup.service.db_cleared_title'),
      message: t('backup.service.all_data_cleared'),
    };
  }

  if (target === 'animes') {
    const ok = await recriarTabelaAnimes();
    return {
      success: ok,
      title: ok ? t('return.success') : t('return.error'),
      message: ok
        ? t('backup.service.animes_cleared')
        : t('backup.service.animes_clear_error'),
    };
  }

  if (target === 'finance') {
    const ok = await recriarTabela();
    return {
      success: ok,
      title: ok ? t('return.success') : t('return.error'),
      message: ok
        ? t('backup.service.finance_cleared')
        : t('backup.service.finance_clear_error'),
    };
  }

  if (target === 'todo') {
    const ok = await recriarTabelaTarefas();
    return {
      success: ok,
      title: ok ? t('return.success') : t('return.error'),
      message: ok ? t('backup.service.todo_cleared') : t('backup.service.todo_clear_error'),
    };
  }

  if (target === 'market_products') {
    await AsyncStorage.removeItem('products');
    return {
      success: true,
      title: t('return.success'),
      message: t('backup.service.products_cleared'),
    };
  }

  if (target === 'market_list') {
    await AsyncStorage.removeItem('history');
    return {
      success: true,
      title: t('return.success'),
      message: t('backup.service.history_cleared'),
    };
  }

  return {
    success: false,
    title: t('return.error'),
    message: t('backup.service.invalid_target'),
  };
}