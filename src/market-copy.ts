import { CITIES } from "../shared/types";
import { marketValues } from "../shared/market-values";
import { localeCatalogs } from "./locales";
import type { Language } from "./lib";

export const orderHelpPath = "/order-help";
export const allMontenegro = marketValues.allCities;
export const localCities = CITIES.filter((city) => city !== allMontenegro);

export function catalogCities(params: URLSearchParams): string[] {
  const values = params.get("cities")?.split(",") ?? params.getAll("city");
  return localCities.filter((city) => values.includes(city));
}

export function cityName(city: string, language: Language) {
  const cities = localeCatalogs[language].cities;
  return cities[city as keyof typeof cities] ?? city;
}

export function categoryName(id: string, language: Language) {
  const categories = localeCatalogs[language].categories;
  return categories[id as keyof typeof categories];
}
