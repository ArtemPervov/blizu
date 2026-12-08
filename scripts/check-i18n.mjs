import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const catalogs = Object.fromEntries(
  ["ru", "en", "me"].map((language) => [
    language,
    JSON.parse(readFileSync(`src/locales/${language}.json`, "utf8")),
  ]),
);
const failures = [];
const parameters = (text) => [...text.matchAll(/\{\d+\}/g)].map(([value]) => value).sort().join();

function checkCatalog(reference, actual, language, path = "") {
  for (const [key, value] of Object.entries(reference)) {
    const name = path ? `${path}.${key}` : key;
    if (name === "desktopCategories" && actual?.[key] === null) continue;
    if (name === "listingCountForms") continue;
    if (typeof value === "string") {
      if (typeof actual?.[key] !== "string" || !actual[key].trim())
        failures.push(`${language}: missing text ${name}`);
      else if (parameters(value) !== parameters(actual[key]))
        failures.push(`${language}: mismatched placeholders in ${name}`);
    } else {
      checkCatalog(value, actual?.[key], language, name);
    }
  }
}

for (const language of ["en", "me"]) checkCatalog(catalogs.ru, catalogs[language], language);

function scan(directory, uiSource = true) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      scan(path, uiSource);
      continue;
    }
    if (!/\.tsx?$/.test(path) || /\.test\./.test(path)) continue;
    const source = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);
    function visit(node) {
      const literal = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
        || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node);
      const report = (message) => {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
        failures.push(`${path}:${line + 1}: ${message}`);
      };
      if (uiSource && literal && /[А-Яа-яЁё]/u.test(node.text))
        report("move Cyrillic text to locales/ru.json or shared API data");
      if (uiSource && ts.isStringLiteral(node) && node.text.startsWith("ui.") && !Object.hasOwn(catalogs.ru.ui, node.text))
        report(`unknown translation key ${node.text}`);
      if (!uiSource && ts.isNewExpression(node) && node.expression.getText(source) === "HttpError") {
        const message = node.arguments?.[1];
        if (message && ts.isStringLiteral(message))
          report("HTTP errors must use the localization dictionary");
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
}

scan("src");
scan("server", false);
if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
} else {
  console.log("i18n checked: UI source, locale coverage and placeholders.");
}
