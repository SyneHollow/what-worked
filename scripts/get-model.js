// Downloads the free search model (multilingual-e5-small, MIT licence) once, and checks that each file is exactly the one tested.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { MODEL_DIR } from '../src/meaning.js';

const FROM = 'https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78/';
const FILES = [
  ['model.onnx', 'onnx/model_quantized.onnx', 'f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193'],
  ['tokenizer.json', 'tokenizer.json', '0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39'],
  ['tokenizer_config.json', 'tokenizer_config.json', 'a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b'],
];
const isRight = (bytes, sum) => createHash('sha256').update(bytes).digest('hex') === sum;

mkdirSync(MODEL_DIR, { recursive: true });
for (const [name, path, sum] of FILES) {
  if (existsSync(MODEL_DIR + name) && isRight(readFileSync(MODEL_DIR + name), sum)) {
    console.log(`${name}: already here`);
    continue;
  }
  const answer = await fetch(FROM + path);
  if (!answer.ok) throw new Error(`${name}: the download failed (${answer.status})`);
  const bytes = Buffer.from(await answer.arrayBuffer());
  if (!isRight(bytes, sum)) throw new Error(`${name}: not the file that was tested, so it was not saved`);
  writeFileSync(MODEL_DIR + name, bytes);
  console.log(`${name}: downloaded`);
}
