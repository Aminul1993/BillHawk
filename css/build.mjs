// Run: node css/build.mjs — compiles css/styles.css and writes the result into index.html.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = execSync('npx -y tailwindcss@3.4.17 -c tailwind.config.js -i styles.css --minify',
  { cwd: fileURLToPath(new URL('.', import.meta.url)), encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const page = new URL('../index.html', import.meta.url);
const html = readFileSync(page, 'utf8');
const slot = /(<style id="app-css">)[^]*?(<\/style>)/;
if (!css || !slot.test(html)) throw new Error('No CSS was built, or index.html has no <style id="app-css">.');
writeFileSync(page, html.replace(slot, (_, open, close) => open + css + close));
console.log('index.html updated, ' + (css.length / 1024).toFixed(1) + ' KB of CSS');
