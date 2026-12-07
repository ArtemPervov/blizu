// Проверка i18n: 1) в src нет кириллицы, 2) во всех языках одинаковые ключи.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const CYRILLIC = /[\u0400-\u04FF]/; // диапазон русских (и вообще кириллических) букв
const problems = [];

// Обходим папку src рекурсивно и проверяем .ts/.tsx/.html
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(tsx?|html)$/.test(name)) {
      readFileSync(path, "utf8")
        .split("\n")
        .forEach((line, i) => {
                    const isComment = /^\s*(\/\/|\/\*|\*)/.test(line); // строка-комментарий: //, /* или *
          if (!isComment && CYRILLIC.test(line)) problems.push(`${path}:${i + 1}  ${line.trim()}`);
        });
    }
  }
}
walk("src");

// Сверяем ключи языков с ru.json
const keys = (lang) =>
  Object.keys(JSON.parse(readFileSync(`locales/${lang}.json`, "utf8"))).sort();
const ruKeys = keys("ru");
for (const lang of ["en", "sr"]) {
  const other = keys(lang);
  const missing = ruKeys.filter((k) => !other.includes(k));
  const extra = other.filter((k) => !ruKeys.includes(k));
  if (missing.length) problems.push(`locales/${lang}.json: нет ключей ${missing.join(", ")}`);
  if (extra.length) problems.push(`locales/${lang}.json: лишние ключи ${extra.join(", ")}`);
}

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\n✗ i18n: найдено проблем: ${problems.length}`);
  process.exit(1); // код 1 = ошибка, CI потом остановит деплой
}
console.log("✓ i18n: кириллицы в src нет, ключи языков совпадают");