/**
 * Сборка сайта ANEMOS в один автономный HTML-файл.
 *
 * Зачем: Chrome (и некоторые другие браузеры) не загружает относительные
 * ресурсы (css/js/img) со страниц, которые лежат в папке с не-ASCII путём
 * (например «Обучение ИИ ЗЕРО/Северный Кипр»). Собранный файл не имеет
 * внешних зависимостей, поэтому открывается двойным кликом откуда угодно
 * и одинаково работает на хостинге.
 *
 * Запуск:  node build.mjs
 * Вход:    src/index.html, src/css/style.css, src/js/app.js, src/img/*.webp
 * Выход:   index.html  (в корне проекта)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(ROOT, 'src');

const MIME = {
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

const read = (p) => fs.readFileSync(p, 'utf8');
const kb = (n) => (n / 1024).toFixed(1) + ' KB';

let html = read(path.join(SRC, 'index.html'));
const css = read(path.join(SRC, 'css', 'style.css'));
const js = read(path.join(SRC, 'js', 'app.js'));

/* ---------- 1. CSS ---------- */
html = html.replace(
  /<link rel="stylesheet" href="css\/style\.css">/,
  () => '<style>\n' + css.trim() + '\n</style>'
);

/* ---------- 2. JS ---------- */
html = html.replace(
  /<script src="js\/app\.js"><\/script>/,
  () => '<script>\n' + js.trim() + '\n</script>'
);

/* ---------- 3. Изображения -> data URI ---------- */
const used = new Set();
html = html.replace(/(src|href)="img\/([^"]+\.(?:webp|jpg|jpeg|png|svg))"/g, (m, attr, file) => {
  const abs = path.join(SRC, 'img', file);
  if (!fs.existsSync(abs)) {
    console.warn('  ! не найден файл: ' + file);
    return m;
  }
  used.add(file);
  const b64 = fs.readFileSync(abs).toString('base64');
  const mime = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  return `${attr}="data:${mime};base64,${b64}"`;
});

/* ---------- 4. og:image (в автономном файле путь не нужен) ---------- */
html = html.replace(/\s*<meta property="og:image"[^>]*>/g, '');

/* ---------- 5. Запись ---------- */
const outFile = path.join(ROOT, 'index.html');
fs.writeFileSync(outFile, html, 'utf8');

const size = fs.statSync(outFile).size;
const inlinedImgs = [...used].map((f) => {
  const s = fs.statSync(path.join(SRC, 'img', f)).size;
  return `  · ${f} — ${kb(s)}`;
});

console.log('Сборка завершена');
console.log('  CSS:        ' + kb(Buffer.byteLength(css)) + ' (встроен)');
console.log('  JS:         ' + kb(Buffer.byteLength(js)) + ' (встроен)');
console.log('  Изображений: ' + used.size);
inlinedImgs.forEach((l) => console.log(l));
console.log('  Итог:       ' + kb(size) + '  ->  ' + outFile);

/* ---------- 6. Проверка, что внешних ссылок не осталось ---------- */
const leftovers = [
  ...html.matchAll(/(?:src|href)="(?!data:|#|https?:|tel:|mailto:|javascript:)([^"]+)"/g)
].map((m) => m[1]);

if (leftovers.length) {
  console.warn('\n  ВНИМАНИЕ: остались относительные ссылки:');
  [...new Set(leftovers)].forEach((l) => console.warn('    ' + l));
  process.exitCode = 1;
} else {
  console.log('  Внешних зависимостей нет — файл автономен.');
}
