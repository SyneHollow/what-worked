// Sets or changes the admin password. Only a scrambled form is stored.
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { openDb } from '../src/db.js';
import { hashPassword } from '../src/routes/admin.js';

let hideTyping = false;
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
const write = rl._writeToOutput?.bind(rl);
rl._writeToOutput = (s) => { if (!hideTyping) write?.(s); };
const lines = rl[Symbol.asyncIterator]();

async function ask(question) {
  process.stdout.write(question);
  hideTyping = true;
  const { value = '' } = await lines.next();
  hideTyping = false;
  process.stdout.write('\n');
  return value;
}

const first = await ask('New admin password (at least 10 characters, typing is hidden): ');
const second = await ask('Type it again: ');
rl.close();

if (first.length < 10 || first !== second) {
  console.error(first !== second ? 'The two did not match. Nothing changed.' : 'Too short. Nothing changed.');
  process.exit(1);
}
const db = openDb(fileURLToPath(new URL('../data/app.db', import.meta.url)));
db.setMeta('admin_password', hashPassword(first));
db.run('DELETE FROM admin_sessions');
db.audit('admin', 'admin.password_set');
db.close();
console.log('Password saved.');
