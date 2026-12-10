import { useTranslation } from "react-i18next";
import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  TextInput,
  Pressable,
  StyleSheet,
  Alert,
  FlatList,
  Platform,
  Vibration,
  Keyboard,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import DateTimePicker, {
  DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Text, View } from "../../components/Themed";
import CalculatorButtons from "../../components/Jhonatanrs/CalculatorButtons";
import QuantitySelector from "../../components/Jhonatanrs/QuantitySelector";
import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import Colors from "../../constants/Colors";
import { useColorScheme } from "../../components/useColorScheme";

export interface HistoryItem {
  product: string;
  unitValue: number;
  quantity: number;
  date: string;
  market: string;
}

type PriceRecordInfo = {
  unitValue: number;
  market: string;
  date: string;
};

type ProductPriceStats = {
  best60Days: PriceRecordInfo | null;
  bestAllTime: PriceRecordInfo | null;
  lastPurchase: PriceRecordInfo | null;
};

const SIXTY_DAYS_MS = 60 * 24 * 60 * 60 * 1000;

const formatDateToBR = (d: Date): string => {
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

const parseBRDate = (str?: string): Date => {
  if (!str) return new Date();
  const parts = str.split("/");
  if (parts.length !== 3) return new Date();
  const day = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const year = parseInt(parts[2], 10);
  const parsed = new Date(year, month, day);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
};

const formatBRL = (value: number): string =>
  value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

export default function App() {
  const { t } = useTranslation();
  const router = useRouter();
  const productInputRef = useRef<TextInput>(null);

  const params = useLocalSearchParams<{
    index?: string;
    product?: string;
    unitValue?: string;
    quantity?: string;
    date?: string;
    market?: string;
  }>();

  const [input1, setInput1] = useState("");
  const [input2, setInput2] = useState("1");

  // Estados da Data com DateTimePicker
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Estados do Local/Mercado (Camada sobreposta com busca, lista salva e exclusão)
  const [market, setMarket] = useState<string>("");
  const [savedMarkets, setSavedMarkets] = useState<string[]>([]);
  const [marketModalVisible, setMarketModalVisible] = useState(false);
  const [marketSearch, setMarketSearch] = useState("");

  // Produto digitado direto na tela + sugestões da lista salva
  const [productInput, setProductInput] = useState<string>("");
  const [showProductSuggestions, setShowProductSuggestions] = useState(false);
  const [products, setProducts] = useState<string[]>([]);

  // Modal com detalhes de histórico de preço do produto (aberto ao segurar e fechado ao soltar)
  const [priceStatsModalVisible, setPriceStatsModalVisible] = useState(false);

  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [dailyTotal, setDailyTotal] = useState("R$ 0,00");

  const [editIndex, setEditIndex] = useState<number | null>(null);

  const colorScheme = useColorScheme() ?? "light";
  const colors = Colors[colorScheme];

  const clearInput1 = () => setInput1("");

  const closeProductSuggestions = useCallback(() => {
    setShowProductSuggestions(false);
    productInputRef.current?.blur();
    Keyboard.dismiss();
  }, []);

  useFocusEffect(
    useCallback(() => {
      const loadData = async () => {
        const storedHistory = await AsyncStorage.getItem("history");
        const parsedHistory: HistoryItem[] = storedHistory
          ? JSON.parse(storedHistory)
          : [];
        setHistory(parsedHistory);

        const savedProducts = await AsyncStorage.getItem("products");
        if (savedProducts) {
          setProducts(JSON.parse(savedProducts));
        } else {
          setProducts([]);
        }

        const storedMarkets = await AsyncStorage.getItem("markets");
        const parsedMarkets: string[] = storedMarkets
          ? JSON.parse(storedMarkets)
          : [];
        setSavedMarkets(parsedMarkets);

        const lastMarket = await AsyncStorage.getItem("lastMarket");

        if (params.index !== undefined) {
          setEditIndex(Number(params.index));
          setProductInput(
            params.product && params.product !== t("input_market.product")
              ? params.product
              : "",
          );
          setInput2(params.quantity ? String(params.quantity) : "1");
          setSelectedDate(parseBRDate(params.date));
          setMarket(params.market || lastMarket || "");

          if (params.unitValue) {
            const centavos = Math.round(parseFloat(params.unitValue) * 100);
            setInput1(centavos.toString());
          }
        } else {
          setSelectedDate(new Date());
          if (lastMarket) {
            setMarket(lastMarket);
          } else if (parsedHistory.length > 0) {
            const lastItemWithMarket = [...parsedHistory]
              .reverse()
              .find((i) => i.market && i.market.trim() !== "");
            if (lastItemWithMarket) {
              setMarket(lastItemWithMarket.market);
            }
          }
        }
      };

      loadData();
    }, [
      params.index,
      params.product,
      params.unitValue,
      params.quantity,
      params.date,
      params.market,
      t,
    ]),
  );

  // Calcula o somatório apenas dos itens da data selecionada no DateTimePicker
  useEffect(() => {
    const targetDate = formatDateToBR(selectedDate);
    const total = history
      .filter(
        (item) => (item.date || formatDateToBR(new Date())) === targetDate,
      )
      .reduce((acc, item) => acc + item.unitValue * item.quantity, 0);

    setDailyTotal(
      total.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
      }),
    );
  }, [history, selectedDate]);

  // Calcula estatísticas por produto: menor dos últimos 60 dias, menor geral e última compra
  const priceStatsByProduct = useMemo(() => {
    const map = new Map<string, ProductPriceStats>();
    const nowTime = Date.now();
    const cutoffTime = nowTime - SIXTY_DAYS_MS;

    history.forEach((item, idx) => {
      const key = (item.product || "").trim().toLowerCase();
      if (!key || typeof item.unitValue !== "number" || item.unitValue <= 0) {
        return;
      }

      const itemTime = parseBRDate(item.date).getTime();
      const record: PriceRecordInfo = {
        unitValue: item.unitValue,
        market: (item.market || "").trim(),
        date: (item.date || "").trim(),
      };

      const existing = map.get(key) || {
        best60Days: null,
        bestAllTime: null,
        lastPurchase: null,
      };

      // 1. Menor preço geral
      if (
        !existing.bestAllTime ||
        record.unitValue < existing.bestAllTime.unitValue ||
        (record.unitValue === existing.bestAllTime.unitValue &&
          itemTime >= parseBRDate(existing.bestAllTime.date).getTime())
      ) {
        existing.bestAllTime = record;
      }

      // 2. Menor preço dos últimos 2 meses (60 dias)
      if (itemTime >= cutoffTime) {
        if (
          !existing.best60Days ||
          record.unitValue < existing.best60Days.unitValue ||
          (record.unitValue === existing.best60Days.unitValue &&
            itemTime >= parseBRDate(existing.best60Days.date).getTime())
        ) {
          existing.best60Days = record;
        }
      }

      // 3. Última compra registrada (mais recente por data ou posição no array)
      if (!existing.lastPurchase) {
        existing.lastPurchase = record;
      } else {
        const lastTime = parseBRDate(existing.lastPurchase.date).getTime();
        if (itemTime >= lastTime || idx === history.length - 1) {
          existing.lastPurchase = record;
        }
      }

      map.set(key, existing);
    });

    return map;
  }, [history]);

  // Último valor registrado por produto dentro de um local específico ("produto|local")
  const lastValueByProductAndMarket = useMemo(() => {
    const latestByKey = new Map<string, { time: number; unitValue: number }>();

    history.forEach((item, idx) => {
      const productKey = (item.product || "").trim().toLowerCase();
      const marketKey = (item.market || "").trim().toLowerCase();
      if (
        !productKey ||
        !marketKey ||
        typeof item.unitValue !== "number" ||
        item.unitValue <= 0
      ) {
        return;
      }

      const compositeKey = `${productKey}|${marketKey}`;
      const itemTime = parseBRDate(item.date).getTime();
      const current = latestByKey.get(compositeKey);

      if (!current || itemTime >= current.time || idx === history.length - 1) {
        latestByKey.set(compositeKey, {
          time: itemTime,
          unitValue: item.unitValue,
        });
      }
    });

    const result = new Map<string, number>();
    latestByKey.forEach((val, key) => {
      result.set(key, val.unitValue);
    });
    return result;
  }, [history]);

  // Busca as estatísticas do produto digitado (match exato ou parcial)
  const selectedProductStats = useMemo(() => {
    const term = productInput.trim().toLowerCase();
    if (!term) return null;

    const exact = priceStatsByProduct.get(term);
    if (exact) return { name: productInput.trim(), stats: exact };

    for (const [key, stats] of priceStatsByProduct.entries()) {
      if (key.includes(term)) {
        const originalName =
          products.find((p) => p.trim().toLowerCase() === key) ||
          productInput.trim();
        return { name: originalName, stats };
      }
    }

    return null;
  }, [productInput, priceStatsByProduct, products]);

  // Lista de mercados disponíveis (apenas os ativos na lista salva)
  const filteredMarkets = useMemo(() => {
    const term = marketSearch.trim().toLowerCase();
    const sorted = [...savedMarkets].sort((a, b) => a.localeCompare(b));
    if (!term) return sorted;
    return sorted.filter((m) => m.toLowerCase().includes(term));
  }, [savedMarkets, marketSearch]);

  // Sugestões de produtos salvos filtradas pelo que está sendo digitado
  const filteredProducts = useMemo(() => {
    const term = productInput.trim().toLowerCase();
    const sorted = [...products].sort((a, b) => a.localeCompare(b));
    if (!term) return sorted.slice(0, 6);
    return sorted
      .filter((p) => p.toLowerCase().includes(term))
      .slice(0, 6);
  }, [products, productInput]);

  const handleSelectExistingProduct = (chosenProduct: string) => {
    setProductInput(chosenProduct);
    closeProductSuggestions();
  };

  const handleLongPressPriceStats = () => {
    closeProductSuggestions();

    if (!productInput.trim()) {
      Vibration.vibrate(40);
      Alert.alert(
        t("input_market.product"),
        t("placeholder.product_name"),
      );
      return;
    }

    Vibration.vibrate(25);
    setPriceStatsModalVisible(true);
  };

  const handleReleasePriceStats = () => {
    if (priceStatsModalVisible) {
      setPriceStatsModalVisible(false);
    }
  };

  const handleDateChange = (event: DateTimePickerEvent, pickedDate?: Date) => {
    if (Platform.OS === "android") {
      setShowDatePicker(false);
    }
    if (event.type === "set" && pickedDate) {
      setSelectedDate(pickedDate);
    }
  };

  const handleResetToToday = () => {
    Vibration.vibrate(40);
    setSelectedDate(new Date());
  };

  const openMarketModal = () => {
    closeProductSuggestions();
    setMarketSearch("");
    setMarketModalVisible(true);
  };

  const handleSelectMarket = async (chosenMarket: string) => {
    const trimmed = chosenMarket.trim();
    setMarket(trimmed);
    if (trimmed !== "") {
      await AsyncStorage.setItem("lastMarket", trimmed);
      if (!savedMarkets.includes(trimmed)) {
        const updatedMarkets = [...savedMarkets, trimmed];
        setSavedMarkets(updatedMarkets);
        await AsyncStorage.setItem("markets", JSON.stringify(updatedMarkets));
      }
    }
    setMarketModalVisible(false);
  };

  const handleDeleteMarket = (marketToDelete: string) => {
    Vibration.vibrate(40);
    Alert.alert(t("return.confirm_delete"), marketToDelete, [
      {
        text: t("button.cancel"),
        style: "cancel",
      },
      {
        text: t("button.delete"),
        style: "destructive",
        onPress: async () => {
          const updatedMarkets = savedMarkets.filter(
            (m) => m.toLowerCase() !== marketToDelete.toLowerCase(),
          );
          setSavedMarkets(updatedMarkets);
          await AsyncStorage.setItem("markets", JSON.stringify(updatedMarkets));

          if (market.toLowerCase() === marketToDelete.toLowerCase()) {
            setMarket("");
            const lastSaved = await AsyncStorage.getItem("lastMarket");
            if (
              lastSaved &&
              lastSaved.toLowerCase() === marketToDelete.toLowerCase()
            ) {
              await AsyncStorage.removeItem("lastMarket");
            }
          }
        },
      },
    ]);
  };

  const handleClearMarket = () => {
    setMarket("");
    setMarketSearch("");
  };

  const handleDeleteProduct = (productToDelete: string) => {
    Vibration.vibrate(40);
    Alert.alert(t("return.confirm_delete"), productToDelete, [
      {
        text: t("button.cancel"),
        style: "cancel",
      },
      {
        text: t("button.delete"),
        style: "destructive",
        onPress: async () => {
          const updatedProducts = products.filter(
            (p) => p.toLowerCase() !== productToDelete.toLowerCase(),
          );
          setProducts(updatedProducts);
          await AsyncStorage.setItem("products", JSON.stringify(updatedProducts));

          if (productInput.toLowerCase() === productToDelete.toLowerCase()) {
            setProductInput("");
          }
        },
      },
    ]);
  };

  const formatToCurrency = (value: string): string => {
    const numeric = value.replace(/\D/g, "");
    const number = parseFloat(numeric || "0") / 100;
    return number.toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  };

  const limparFormulario = async () => {
    setInput1("");
    setInput2("1");
    setProductInput("");
    closeProductSuggestions();
    setSelectedDate(new Date());
    setEditIndex(null);

    const lastMarket = await AsyncStorage.getItem("lastMarket");
    setMarket(lastMarket || "");

    router.setParams({
      index: undefined,
      product: undefined,
      unitValue: undefined,
      quantity: undefined,
      date: undefined,
      market: undefined,
    });
  };

  const salvarOuAtualizarItem = async () => {
    const unitValue = parseFloat(input1.replace(/\D/g, "") || "0") / 100;
    let quantityToAdd = parseInt(input2, 10);

    if (unitValue <= 0) {
      Alert.alert(t("return.invalid_value"), t("return.invalid_value_msg"));
      return;
    }

    if (quantityToAdd === 0) {
      quantityToAdd = 1;
    }

    const finalDate = formatDateToBR(selectedDate);
    const finalMarket = market.trim();
    const trimmedProduct = productInput.trim();
    const finalProduct =
      trimmedProduct !== "" ? trimmedProduct : t("input_market.product");

    if (finalMarket !== "") {
      await AsyncStorage.setItem("lastMarket", finalMarket);
      if (!savedMarkets.includes(finalMarket)) {
        const updatedMarkets = [...savedMarkets, finalMarket];
        setSavedMarkets(updatedMarkets);
        await AsyncStorage.setItem("markets", JSON.stringify(updatedMarkets));
      }
    }

    if (trimmedProduct !== "") {
      const savedProducts = await AsyncStorage.getItem("products");
      const currentProducts: string[] = savedProducts
        ? JSON.parse(savedProducts)
        : [];

      const alreadyExists = currentProducts.some(
        (p) => p.toLowerCase() === trimmedProduct.toLowerCase(),
      );

      if (!alreadyExists) {
        const updatedProducts = [...currentProducts, trimmedProduct];
        await AsyncStorage.setItem("products", JSON.stringify(updatedProducts));
        setProducts(updatedProducts);
      }
    }

    const itemFormatado: HistoryItem = {
      product: finalProduct,
      unitValue,
      quantity: quantityToAdd,
      date: finalDate,
      market: finalMarket,
    };
    let updatedHistory = [...history];

    if (editIndex !== null) {
      updatedHistory[editIndex] = itemFormatado;
    } else {
      updatedHistory.push(itemFormatado);
    }

    setHistory(updatedHistory);

    try {
      await AsyncStorage.setItem("history", JSON.stringify(updatedHistory));
    } catch (error) {
      console.error("Erro ao salvar o histórico:", error);
    }

    await limparFormulario();
  };

  const handleNumberPressInput1 = (num: string) =>
    setInput1((prev) => {
      if (prev.length < 10) return prev + num;
      return prev;
    });

  const handleBackspaceInput1 = () => setInput1((prev) => prev.slice(0, -1));

  const handleQuantityChange = (newQuantity: number) => {
    setInput2(newQuantity.toString());
  };

  const exactMatchExists = savedMarkets.some(
    (m) => m.toLowerCase() === marketSearch.trim().toLowerCase(),
  );

  const hasAnyPriceStats = Boolean(
    selectedProductStats &&
      (selectedProductStats.stats.best60Days ||
        selectedProductStats.stats.bestAllTime ||
        selectedProductStats.stats.lastPurchase),
  );

  const formatRecordDetails = (record: PriceRecordInfo | null): string => {
    if (!record) return t("input_market.no_record");
    const meta = [record.market, record.date].filter(Boolean).join(" • ");
    return meta
      ? `${formatBRL(record.unitValue)} (${meta})`
      : formatBRL(record.unitValue);
  };

  const hasVisibleSuggestions =
    showProductSuggestions && filteredProducts.length > 0;

  return (
    <View
      style={{
        flex: 1,
        paddingTop: 8,
        paddingHorizontal: 0,
        backgroundColor: colors.background_primary,
      }}
    >
      <Stack.Screen
        options={{
          headerRight: () => (
            <Text style={styles.headerTotalText} numberOfLines={1}>
              {`${t("input_market.total")} ${dailyTotal}`}
            </Text>
          ),
        }}
      />

      {/* Camada invisível para fechar a lista de sugestões ao tocar fora dela */}
      {hasVisibleSuggestions && (
        <Pressable
          style={styles.suggestionsOutsideBackdrop}
          onPress={closeProductSuggestions}
        />
      )}

      <Text style={[styles.value, { color: colors.text_primary }]}>
        {input2}x {formatToCurrency(input1)}
      </Text>

      {/* Linha de Data (toque abre DateTimePicker, toque longo volta para Hoje) e Local/Mercado */}
      <View
        style={[
          styles.metaContainer,
          { backgroundColor: colors.background_primary },
        ]}
      >
        <Pressable
          style={({ pressed }) => [
            styles.selectorButton,
            styles.dateButton,
            {
              backgroundColor:
                colors.background_input || colors.background_secondary,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
          onPress={() => {
            closeProductSuggestions();
            setShowDatePicker(true);
          }}
          onLongPress={handleResetToToday}
        >
          <Text
            style={[styles.selectorButtonText, { color: colors.text_primary }]}
            numberOfLines={1}
          >
            {formatDateToBR(selectedDate)}
          </Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.selectorButton,
            styles.marketButton,
            {
              backgroundColor:
                colors.background_input || colors.background_secondary,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
          onPress={openMarketModal}
        >
          <Text
            style={[
              styles.selectorButtonText,
              { color: market ? colors.text_primary : "gray" },
            ]}
            numberOfLines={1}
          >
            {market || t("input_market.market_placeholder")}
          </Text>
        </Pressable>
      </View>

      {/* Campo de Produto direto na tela + Botão lateral de Histórico de Preços (segura para ver, solta para fechar) */}
      <View style={styles.productFieldWrapper}>
        <View style={styles.productOuterRow}>
          <View
            style={[
              styles.productInputRow,
              {
                backgroundColor:
                  colors.background_input || colors.background_secondary,
              },
            ]}
          >
            <TextInput
              ref={productInputRef}
              style={[
                styles.productDirectInput,
                { color: colors.text_primary },
              ]}
              placeholder={t("placeholder.product_name")}
              placeholderTextColor="gray"
              value={productInput}
              onFocus={() => setShowProductSuggestions(true)}
              onChangeText={(text) => {
                setProductInput(text);
                setShowProductSuggestions(true);
              }}
            />

            {productInput.length > 0 && (
              <Pressable
                style={styles.clearProductBtn}
                onPress={() => setProductInput("")}
              >
                <Text
                  style={[
                    styles.clearProductBtnText,
                    { color: colors.danger || "#FF3B30" },
                  ]}
                >
                  X
                </Text>
              </Pressable>
            )}
          </View>

          <Pressable
            delayLongPress={250}
            onLongPress={handleLongPressPriceStats}
            onPressOut={handleReleasePriceStats}
            style={({ pressed }) => [
              styles.priceHistoryButton,
              {
                backgroundColor: priceStatsModalVisible
                  ? `${colors.success}30`
                  : colors.background_input || colors.background_secondary,
                opacity: pressed ? 0.9 : 1,
              },
            ]}
          >
            <MaterialCommunityIcons
              name="tag-outline"
              size={24}
              color={hasAnyPriceStats ? colors.success : colors.text_primary}
            />
          </Pressable>
        </View>

        {hasVisibleSuggestions && (
          <View
            style={[
              styles.suggestionsBox,
              {
                backgroundColor: colors.background_secondary,
                borderColor: colors.border,
              },
            ]}
          >
            {filteredProducts.map((item, idx) => {
              const productKey = item.trim().toLowerCase();
              const marketKey = market.trim().toLowerCase();
              const lastMarketValue = marketKey
                ? lastValueByProductAndMarket.get(`${productKey}|${marketKey}`)
                : undefined;

              const displayLabel =
                typeof lastMarketValue === "number"
                  ? `${item} (${formatBRL(lastMarketValue)})`
                  : item;

              return (
                <View
                  key={`${item}-${idx}`}
                  style={[
                    styles.suggestionRow,
                    { borderBottomColor: colors.border },
                  ]}
                >
                  <Pressable
                    style={styles.suggestionSelectArea}
                    onPress={() => handleSelectExistingProduct(item)}
                  >
                    <Text
                      style={[
                        styles.suggestionText,
                        { color: colors.text_primary },
                      ]}
                      numberOfLines={1}
                    >
                      {displayLabel}
                    </Text>
                  </Pressable>

                  <Pressable
                    style={styles.suggestionDeleteBtn}
                    onLongPress={() => handleDeleteProduct(item)}
                  >
                    <Text
                      style={[
                        styles.deleteMarketButtonText,
                        { color: colors.danger || "#FF3B30" },
                      ]}
                    >
                      X
                    </Text>
                  </Pressable>
                </View>
              );
            })}

            <Pressable
              style={styles.hideSuggestionsBtn}
              onPress={closeProductSuggestions}
            >
              <Text style={styles.hideSuggestionsText}>
                {t("button.close")}
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      {showDatePicker && (
        <DateTimePicker
          value={selectedDate}
          mode="date"
          display="default"
          onChange={handleDateChange}
        />
      )}

      <QuantitySelector
        onQuantityChange={handleQuantityChange}
        initialQuantity={parseInt(input2, 10)}
      />

      <CalculatorButtons
        onPressNumber={handleNumberPressInput1}
        onBackspace={handleBackspaceInput1}
        onStartBackspaceHold={clearInput1}
        onStopBackspaceHold={() => {}}
      />

      {editIndex !== null ? (
        <View
          style={[
            styles.editActionContainer,
            { backgroundColor: colors.background_primary },
          ]}
        >
          <Pressable
            style={[
              styles.editButton,
              { backgroundColor: colors.success, flex: 1 },
            ]}
            onPress={salvarOuAtualizarItem}
          >
            <Text style={styles.addButtonText}>{t("button.save")}</Text>
          </Pressable>

          <Pressable
            style={[
              styles.editButton,
              {
                backgroundColor: colors.danger,
                marginLeft: 8,
                paddingHorizontal: 30,
              },
            ]}
            onPress={limparFormulario}
          >
            <Text style={styles.addButtonText}>X</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          style={[
            styles.addButton,
            { backgroundColor: colors.success, alignSelf: "center" },
          ]}
          onPress={salvarOuAtualizarItem}
        >
          <Text style={styles.addButtonText}>+</Text>
        </Pressable>
      )}

      {/* Modal de Comparação de Preços do Produto (visível enquanto segura o botão) */}
      {priceStatsModalVisible && (
        <View pointerEvents="none" style={styles.modalOverlay}>
          <View
            style={[
              styles.statsModalContent,
              {
                backgroundColor: colors.background_secondary,
                borderColor: colors.border,
              },
            ]}
          >
            <Text
              style={[styles.statsModalTitle, { color: colors.text_primary }]}
              numberOfLines={1}
            >
              {selectedProductStats?.name || productInput.trim()}
            </Text>

            {selectedProductStats ? (
              <View
                style={[
                  styles.statsListContainer,
                  { backgroundColor: colors.background_secondary },
                ]}
              >
                <View
                  style={[
                    styles.statCard,
                    {
                      backgroundColor: colors.background_primary,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.statLabel, { color: colors.success }]}>
                    {t("input_market.best_60_days")}
                  </Text>
                  <Text
                    style={[styles.statValue, { color: colors.text_primary }]}
                  >
                    {formatRecordDetails(selectedProductStats.stats.best60Days)}
                  </Text>
                </View>

                <View
                  style={[
                    styles.statCard,
                    {
                      backgroundColor: colors.background_primary,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statLabel,
                      { color: colors.info || colors.text_primary },
                    ]}
                  >
                    {t("input_market.best_all_time")}
                  </Text>
                  <Text
                    style={[styles.statValue, { color: colors.text_primary }]}
                  >
                    {formatRecordDetails(selectedProductStats.stats.bestAllTime)}
                  </Text>
                </View>

                <View
                  style={[
                    styles.statCard,
                    {
                      backgroundColor: colors.background_primary,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.statLabel, { color: "gray" }]}>
                    {t("input_market.last_purchase")}
                  </Text>
                  <Text
                    style={[styles.statValue, { color: colors.text_primary }]}
                  >
                    {formatRecordDetails(
                      selectedProductStats.stats.lastPurchase,
                    )}
                  </Text>
                </View>
              </View>
            ) : (
              <Text style={styles.emptyListText}>{t("return.none")}</Text>
            )}
          </View>
        </View>
      )}

      {/* Camada de Seleção e Exclusão de Local / Mercado (sem criar nova janela nativa) */}
      {marketModalVisible && (
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalContent,
              {
                backgroundColor: colors.background_secondary,
                borderColor: colors.border,
              },
            ]}
          >
            <TextInput
              style={[
                styles.modalSearchInput,
                {
                  color: colors.text_primary,
                  backgroundColor: colors.background_primary,
                  borderColor: colors.border,
                },
              ]}
              placeholder={t("placeholder.search_or_add_market")}
              placeholderTextColor="gray"
              value={marketSearch}
              onChangeText={setMarketSearch}
            />

            {marketSearch.trim() !== "" && !exactMatchExists && (
              <Pressable
                style={[
                  styles.addNewMarketButton,
                  { backgroundColor: colors.success },
                ]}
                onPress={() => handleSelectMarket(marketSearch)}
              >
                <Text style={styles.addNewMarketText}>
                  {t("button.use_market", { name: marketSearch.trim() })}
                </Text>
              </Pressable>
            )}

            <FlatList
              data={filteredMarkets}
              keyExtractor={(item, idx) => `${item}-${idx}`}
              style={styles.modalList}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => {
                const isSelected =
                  item.toLowerCase() === market.trim().toLowerCase();
                return (
                  <View
                    style={[
                      styles.modalItemRow,
                      {
                        borderBottomColor: colors.border,
                        backgroundColor: isSelected
                          ? `${colors.success}25`
                          : "transparent",
                      },
                    ]}
                  >
                    <Pressable
                      style={styles.modalItemSelectArea}
                      onPress={() => handleSelectMarket(item)}
                    >
                      <Text
                        style={[
                          styles.modalItemText,
                          {
                            color: colors.text_primary,
                            fontWeight: isSelected ? "bold" : "normal",
                          },
                        ]}
                      >
                        {item}
                      </Text>
                    </Pressable>

                    <Pressable
                      style={styles.deleteMarketButton}
                      onLongPress={() => handleDeleteMarket(item)}
                    >
                      <Text
                        style={[
                          styles.deleteMarketButtonText,
                          { color: colors.danger || "#FF3B30" },
                        ]}
                      >
                        X
                      </Text>
                    </Pressable>
                  </View>
                );
              }}
              ListEmptyComponent={
                <Text style={styles.emptyListText}>
                  {t("return.no_markets_found")}
                </Text>
              }
            />

            <View
              style={[
                styles.modalActions,
                { backgroundColor: colors.background_secondary },
              ]}
            >
              <Pressable
                style={[
                  styles.modalActionButton,
                  { backgroundColor: colors.warning || "#FF9500" },
                ]}
                onPress={handleClearMarket}
              >
                <Text style={styles.modalActionText}>{t("button.clean")}</Text>
              </Pressable>

              <Pressable
                style={[
                  styles.modalActionButton,
                  { backgroundColor: colors.danger || "#FF3B30" },
                ]}
                onPress={() => setMarketModalVisible(false)}
              >
                <Text style={styles.modalActionText}>{t("button.close")}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  headerTotalText: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#007700",
    marginRight: 12,
  },
  suggestionsOutsideBackdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "transparent",
    zIndex: 15,
    elevation: 5,
  },
  value: { fontSize: 32, textAlign: "center", marginBottom: 4 },
  metaContainer: {
    flexDirection: "row",
    width: "90%",
    alignSelf: "center",
    gap: 8,
    marginBottom: 6,
  },
  selectorButton: {
    height: 50,
    borderRadius: 0,
    paddingHorizontal: 14,
    justifyContent: "center",
    alignItems: "center",
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
  },
  dateButton: {
    minWidth: 120,
  },
  marketButton: {
    flex: 1,
  },
  selectorButtonText: {
    fontSize: 16,
    fontWeight: "600",
    textAlign: "center",
  },
  productFieldWrapper: {
    width: "90%",
    alignSelf: "center",
    marginBottom: 6,
    zIndex: 20,
  },
  productOuterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "transparent",
  },
  productInputRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    height: 70,
    borderRadius: 0,
    paddingHorizontal: 14,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
  },
  priceHistoryButton: {
    width: 60,
    height: 70,
    borderRadius: 0,
    justifyContent: "center",
    alignItems: "center",
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
  },
  productDirectInput: {
    flex: 1,
    fontSize: 16,
    fontWeight: "600",
    textAlign: "center",
    height: "100%",
  },
  clearProductBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    justifyContent: "center",
    alignItems: "center",
  },
  clearProductBtnText: {
    fontSize: 15,
    fontWeight: "bold",
  },
  suggestionsBox: {
    position: "absolute",
    top: 72,
    left: 0,
    right: 0,
    borderWidth: 1,
    zIndex: 30,
    elevation: 8,
  },
  suggestionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
  },
  suggestionSelectArea: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  suggestionText: {
    fontSize: 15,
  },
  suggestionDeleteBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  hideSuggestionsBtn: {
    paddingVertical: 8,
    alignItems: "center",
  },
  hideSuggestionsText: {
    fontSize: 13,
    color: "gray",
    fontWeight: "600",
  },
  modalOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: "100%",
    height: "100%",
    backgroundColor: "transparent",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
    zIndex: 999,
    elevation: 20,
  },
  modalContent: {
    width: "100%",
    height: "50%",
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
    overflow: "hidden",
  },
  statsModalContent: {
    width: "100%",
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
  },
  statsModalTitle: {
    fontSize: 18,
    fontWeight: "bold",
    textAlign: "center",
    marginBottom: 14,
  },
  statsListContainer: {
    gap: 10,
  },
  statCard: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
  },
  statLabel: {
    fontSize: 13,
    fontWeight: "bold",
    marginBottom: 4,
  },
  statValue: {
    fontSize: 15,
    fontWeight: "600",
  },
  modalSearchInput: {
    height: 46,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 16,
    marginBottom: 10,
  },
  addNewMarketButton: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginBottom: 10,
    alignItems: "center",
  },
  addNewMarketText: {
    color: "white",
    fontWeight: "bold",
    fontSize: 15,
  },
  modalList: {
    flex: 1,
    marginBottom: 12,
  },
  modalItemRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderRadius: 6,
    paddingRight: 4,
  },
  modalItemSelectArea: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  modalItemText: {
    fontSize: 16,
  },
  deleteMarketButton: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  deleteMarketButtonText: {
    fontWeight: "bold",
    fontSize: 16,
  },
  emptyListText: {
    textAlign: "center",
    color: "gray",
    paddingVertical: 20,
    fontSize: 14,
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
  },
  modalActionButton: {
    flex: 1,
    height: 44,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  modalActionText: {
    color: "white",
    fontWeight: "bold",
    fontSize: 15,
  },
  addButton: {
    justifyContent: "center",
    backgroundColor: "#007AFF",
    paddingVertical: 8,
    borderRadius: 0,
    marginTop: 0,
    height: 72,
    width: "90%",
    alignItems: "center",
  },
  editActionContainer: {
    flexDirection: "row",
    alignSelf: "center",
    width: "90%",
    height: 72,
    marginTop: 0,
  },
  editButton: {
    justifyContent: "center",
    borderRadius: 0,
    alignItems: "center",
    height: "100%",
  },
  addButtonText: {
    color: "white",
    fontSize: 22,
    fontWeight: "bold",
  },
});