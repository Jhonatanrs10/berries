// src/app/index.tsx
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View, Text, StyleSheet, ScrollView, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import ButtonTTAPP from "../components/Jhonatanrs/ButtonTTAPP";
import BackupModal from "../components/Jhonatanrs/BackupModal";
import { LinearGradient } from "expo-linear-gradient";
import Colors from "../constants/Colors";
import { useColorScheme } from "../components/useColorScheme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";

export default function HomeScreen() {
  const { t } = useTranslation();
  const version = Constants.expoConfig?.version || "1.0.0";
  const [backupModalVisible, setBackupModalVisible] = useState(false);

  const router = useRouter();
  const colorScheme = useColorScheme() ?? "light";
  const colors = Colors[colorScheme] ?? Colors.light;
  const insets = useSafeAreaInsets();

  const gradientColor1 = colors?.grade1 ?? "#4c669f";
  const gradientColor2 = colors?.grade2 ?? "#192f6a";

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={[gradientColor1, gradientColor2]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollViewContent,
          { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 },
        ]}
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
      >
        <ButtonTTAPP
          imageSource={require("../assets/images/BTTAPP01.png")}
          title={t("animes")}
          onPress={() => router.push("/(animes)")}
        />
        <View style={styles.spacer} />
        <ButtonTTAPP
          imageSource={require("../assets/images/BTTAPP02.png")}
          title={t("finance")}
          onPress={() => router.push("/(finance)")}
        />
        <View style={styles.spacer} />
        <ButtonTTAPP
          imageSource={require("../assets/images/BTTAPP03.png")}
          title={t("market")}
          onPress={() => router.push("/(market)")}
        />
        <View style={styles.spacer} />
        <ButtonTTAPP
          imageSource={require("../assets/images/BTTAPP04.png")}
          title={t("todo")}
          onPress={() => router.push("/(todo)")}
        />
        <View style={styles.spacer} />

        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            alignItems: "center",
            marginTop: 40,
          }}
        >
          <Pressable
            onPress={() => setBackupModalVisible(true)}
            style={styles.backupFooterButton}
          >
            <Ionicons name="server-outline" size={16} color="white" />
            <Text style={styles.backupFooterText}>{t("backup.footer_button")}</Text>
          </Pressable>

          <Text style={{ color: "white", fontSize: 10, fontWeight: "bold" }}>
            Copyright © {new Date().getFullYear()} Berries. {t("copyright")}.
          </Text>
          <Text style={{ color: "white", fontSize: 8 }}>
            v{version} By Jhonatanrs
          </Text>
        </View>
      </ScrollView>

      <BackupModal
        visible={backupModalVisible}
        onClose={() => setBackupModalVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: "relative",
  },
  scrollView: {
    flex: 1,
    backgroundColor: "transparent",
  },
  scrollViewContent: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  spacer: {
    height: 20,
  },
  backupFooterButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.45)",
    backgroundColor: "rgba(0, 0, 0, 0.25)",
    marginBottom: 14,
  },
  backupFooterText: {
    color: "white",
    fontSize: 12,
    fontWeight: "bold",
  },
});