import { localeCatalogs, type Language } from "./locales";

type UiKey = keyof typeof localeCatalogs.ru.ui;
const keysBySource = new Map(
  (Object.entries(localeCatalogs.ru.ui) as [UiKey, string][]).map(
    ([key, source]) => [source, key] as const,
  ),
);

export function translateUi(
  language: Language,
  source: string,
  ...values: (string | number)[]
): string {
  const catalog = localeCatalogs[language].ui;
  const key = Object.hasOwn(catalog, source) ? (source as UiKey) : keysBySource.get(source);
  let text = key ? catalog[key] : source;
  if (!key && language !== "ru") {
    // Older API responses send localized notifications as a prefix and payload.
    const prefixEnd = source.indexOf(": ");
    const prefixKey = prefixEnd >= 0 ? keysBySource.get(source.slice(0, prefixEnd + 1)) : undefined;
    if (prefixKey) text = catalog[prefixKey] + source.slice(prefixEnd + 1);
  }
  return values.length
    ? text.replace(/\{(\d+)\}/g, (_, index) =>
        String(values[Number(index)] ?? ""),
      )
    : text;
}
