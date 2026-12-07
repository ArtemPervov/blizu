// Проверка i18n: 1) в src нет кириллицы, 2) во всех языках одинаковые ключи.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const CYRILLIC = /[\u0400-\u04FF]/; // диапазон русских (и вообще кириллических) букв
const problems = [];

// Обходим папку src рекурсивно (и отдельные файлы) и проверяем .ts/.tsx/.html
function walk(target) {
  const paths = statSync(target).isDirectory()
    ? readdirSync(target).map((name) => join(target, name))
    : [target];
  for (const path of paths) {
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(tsx?|html)$/.test(path)) {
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
walk("index.html");

// Сверяем ключи языков с ru.json, включая вложенные разделы ("operator.title")
const flatten = (obj, prefix = "") =>
  Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? flatten(v, `${prefix}${k}.`)
      : [`${prefix}${k}`],
  );
const keys = (lang) =>
  flatten(JSON.parse(readFileSync(`locales/${lang}.json`, "utf8"))).sort();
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