import { useTranslation } from "react-i18next";
import { useState, useCallback } from "react";
import ButtonTT from "../../components/Jhonatanrs/ButtonTT";
import LinkModalButton from "../../components/Jhonatanrs/LinkModalButton";
import { Alert, StyleSheet, ActivityIndicator } from "react-native";
import { Text, View } from "../../components/Themed";
import { salvarAnime, buscarAnimes } from "../../database/db";
import Colors from "../../constants/Colors";
import { useColorScheme } from "../../components/useColorScheme";
import { useFocusEffect } from "expo-router";

type StatusAnime = "watching" | "completed" | "plan_to_watch";
type ReleaseDay =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

interface Anime {
  id: number;
  nome: string;
  status: StatusAnime;
  release_day: ReleaseDay;
  observacao: string | null;
  link: string | null;
  seasons: string | null;
}

export default function Import() {
  const { t } = useTranslation();
  const colorScheme = useColorScheme() ?? "light";
  const colors = Colors[colorScheme];
  const [importando, setImportando] = useState(false);
  const [animesCarregados, setAnimesCarregados] = useState<Anime[]>([]);
  const [carregandoDados, setCarregandoDados] = useState(true);

  const totalAnimes = animesCarregados.length;
  const animes_watching = animesCarregados.filter(
    (anime) => anime.status === "watching",
  ).length;
  const animes_completed = animesCarregados.filter(
    (anime) => anime.status === "completed",
  ).length;
  const animes_plan_to_watch = animesCarregados.filter(
    (anime) => anime.status === "plan_to_watch",
  ).length;

  const calcularTotalHoras = useCallback(() => {
    let totalEpisodios = 0;
    animesCarregados.forEach((anime) => {
      if (anime.seasons) {
        try {
          const seasonsArray: number[] = JSON.parse(anime.seasons);
          totalEpisodios += seasonsArray.reduce((sum, num) => sum + num, 0);
        } catch (e) {
          console.warn(`Erro ao parsear seasons para ${anime.nome}:`, anime.seasons, e);
        }
      }
    });

    const totalMinutos = totalEpisodios * 20;
    const totalHoras = Math.floor(totalMinutos / 60);
    const minutosRestantes = totalMinutos % 60;

    return `${totalHoras}h ${minutosRestantes}min`;
  }, [animesCarregados]);

  const carregarDadosAnimes = useCallback(async () => {
    setCarregandoDados(true);
    try {
      const animes = (await buscarAnimes()) as Anime[];
      setAnimesCarregados(animes);
    } catch (error) {
      console.error("Error loading anime for statistics:", error);
      Alert.alert(t("return.error"), t("return.error_anime_stats"));
    } finally {
      setCarregandoDados(false);
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      carregarDadosAnimes();
    }, [carregarDadosAnimes]),
  );

  async function importarDadosTesteAnimes() {
    try {
      setImportando(true);
      let importadas = 0;
      let erros = 0;

      const dadosTeste: Omit<Anime, "id">[] = [
        {
          nome: "Attack on Titan",
          status: "completed",
          release_day: "sunday",
          observacao: "Anime incrível, reviravoltas chocantes.",
          link: "https://myanimelist.net/anime/16498/Shingeki_no_Kyojin",
          seasons: "[25,12,10,16,12]",
        },
        {
          nome: "Jujutsu Kaisen",
          status: "watching",
          release_day: "thursday",
          observacao: "Animação fantástica e lutas intensas.",
          link: "https://myanimelist.net/anime/40748/Jujutsu_Kaisen",
          seasons: "[24,23]",
        },
        {
          nome: "Spy x Family",
          status: "watching",
          release_day: "saturday",
          observacao: "Muito divertido e com personagens carismáticos.",
          link: "https://myanimelist.net/anime/50265/Spy_x_Family",
          seasons: "[25,13]",
        },
        {
          nome: "Frieren: Beyond Journey's End",
          status: "plan_to_watch",
          release_day: "friday",
          observacao: "Uma jornada emocionante e reflexiva. Linda animação.",
          link: "https://myanimelist.net/anime/52991/Sousou_no_Frieren",
          seasons: "[28]",
        },
        {
          nome: "Solo Leveling",
          status: "plan_to_watch",
          release_day: "saturday",
          observacao: "Adaptação do webtoon, muito hype!",
          link: "https://myanimelist.net/anime/55026/Solo_Leveling",
          seasons: "[12]",
        },
        {
          nome: "Chainsaw Man",
          status: "completed",
          release_day: "tuesday",
          observacao: "Violento e único, estilo de arte marcante.",
          link: "https://myanimelist.net/anime/49378/Chainsaw_Man",
          seasons: "[12]",
        },
      ];

      for (const anime of dadosTeste) {
        try {
          await salvarAnime(anime);
          importadas++;
        } catch (error) {
          console.error("Erro ao importar anime de teste:", error);
          erros++;
        }
      }

      Alert.alert(
        t("return.import_test"),
        `${t("return.imported")}: ${importadas}\n${t("return.failed")}: ${erros}`,
        [{ text: "OK", onPress: carregarDadosAnimes }],
      );
    } catch (error: unknown) {
      console.error("Error importing anime test data:", error);
      Alert.alert(t("return.error"), "We were unable to import the anime test data.");
    } finally {
      setImportando(false);
    }
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background_primary }]}>
      <View style={styles.header}>
        <LinkModalButton
          title={t("linkModal.button01")}
          storageKey="@link_ia_guide"
        />

        <View
          style={[
            styles.statsContainer,
            {
              backgroundColor: colors.background_secondary,
              borderColor: colors.border,
            },
          ]}
        >
          {carregandoDados ? (
            <ActivityIndicator size="large" color={colors.button_primary} />
          ) : (
            <>
              <View style={[styles.statItem, { backgroundColor: colors.background_secondary }]}>
                <Text style={[styles.statLabel, { color: colors.text_primary }]}>
                  {t("stats.total_animes")}:
                </Text>
                <Text style={[styles.statValue, { color: colors.text_primary }]}>
                  {totalAnimes}
                </Text>
              </View>
              <View style={[styles.statItem, { backgroundColor: colors.background_secondary }]}>
                <Text style={[styles.statLabel, { color: colors.text_primary }]}>
                  {t("stats.watching")}:
                </Text>
                <Text style={[styles.statValue, { color: colors.info }]}>
                  {animes_watching}
                </Text>
              </View>
              <View style={[styles.statItem, { backgroundColor: colors.background_secondary }]}>
                <Text style={[styles.statLabel, { color: colors.text_primary }]}>
                  {t("stats.completed")}:
                </Text>
                <Text style={[styles.statValue, { color: colors.success }]}>
                  {animes_completed}
                </Text>
              </View>
              <View style={[styles.statItem, { backgroundColor: colors.background_secondary }]}>
                <Text style={[styles.statLabel, { color: colors.text_primary }]}>
                  {t("stats.plan_to_watch")}:
                </Text>
                <Text style={[styles.statValue, { color: colors.danger }]}>
                  {animes_plan_to_watch}
                </Text>
              </View>
              <View style={[styles.statItem, { backgroundColor: colors.background_secondary }]}>
                <Text style={[styles.statLabel, { color: colors.text_primary }]}>
                  {t("stats.total_hours")}:
                </Text>
                <Text style={[styles.statValue, { color: colors.text_primary }]}>
                  {calcularTotalHoras()}
                </Text>
              </View>
            </>
          )}
        </View>
      </View>

      {__DEV__ && (
        <ButtonTT
          title={t("button.import_test")}
          displayButton={true}
          buttonStyle={{ marginVertical: 5 }}
          onLongPress={importarDadosTesteAnimes}
          disabled={importando}
          color={colors.info}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 20,
  },
  header: {
    flex: 1,
  },
  statsContainer: {
    padding: 15,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
    marginTop: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  statItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  statLabel: {
    fontSize: 16,
    fontWeight: "bold",
  },
  statValue: {
    fontSize: 16,
    fontWeight: "bold",
  },
});