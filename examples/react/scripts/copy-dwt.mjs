import fs from 'node:fs';
import path from 'node:path';

const src = path.resolve('node_modules/dwt/dist');
const dest = path.resolve('public/dwt-resources');

if (!fs.existsSync(src)) {
  throw new Error(`Missing ${src}. Run npm install first.`);
}

fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(src, dest, { recursive: true });
console.log(`Copied ${src} -> ${dest}`);
