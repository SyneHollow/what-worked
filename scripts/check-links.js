// Checks every official link now, instead of waiting for the monthly check. Changed pages appear in your review list.
import { fileURLToPath } from 'node:url';
import { openDb } from '../src/db.js';
import { checkLinks } from '../src/links.js';

const db = openDb(fileURLToPath(new URL('../data/app.db', import.meta.url)));
const { checked, changed, unreachable } = await checkLinks(db, { everyDays: 0 });
console.log(`${checked} quotes checked. Changed: ${changed}. Pages that could not be opened: ${unreachable}.`);
db.close();
