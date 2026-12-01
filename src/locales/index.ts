import ru from "./ru.json";
import en from "./en.json";
import me from "./me.json";

export type Language = "ru" | "en" | "me";
type Locale = Omit<typeof ru, "desktopCategories"> & {
  desktopCategories: typeof ru.desktopCategories | null;
};

export const localeCatalogs = { ru, en, me } satisfies Record<Language, Locale>;

const languages: Language[] = ["ru", "en", "me"];
export const availableLanguages: readonly Language[] =
  import.meta.env?.VITE_RUSSIAN_ONLY === "true" ? ["ru"] : languages;
