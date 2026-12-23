// Adds the drafted official routes to your review list. Safe to run again: nothing is added twice.
import { fileURLToPath } from 'node:url';
import { openDb } from '../src/db.js';
import { addDrafts } from '../src/official.js';
import { addMoves } from '../src/play.js';

const db = openDb(fileURLToPath(new URL('../data/app.db', import.meta.url)));
const { problems, offices } = addDrafts(db);
const messages = addMoves(db);
console.log(`Added to your review list: ${problems} official routes, ${offices} offices and ${messages} messages. Nothing is public until you approve it.`);
db.close();
