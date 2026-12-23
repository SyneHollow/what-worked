// Where the photo and PDF readers are served. The versions are in the address, so browsers can keep the files for good.
import { readFileSync } from 'node:fs';

const version = (name) => JSON.parse(readFileSync(new URL(`../node_modules/${name}/package.json`, import.meta.url), 'utf8')).version;
export const READER = `/reader/${version('tesseract.js')}-${version('tesseract.js-core')}-${version('pdfjs-dist')}`;
