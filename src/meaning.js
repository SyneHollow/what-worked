// Turns text into a list of numbers that stands for its meaning, in English and Arabic.
// The model (multilingual-e5-small, MIT licence) runs inside this server. No text leaves this computer.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const MODEL_DIR = fileURLToPath(new URL('../models/multilingual-e5-small/', import.meta.url));
const MAX_TOKENS = 256;

// Returns an async function (texts, kind) => vectors, or null when the model is missing or cannot start.
// kind is 'query' for what a person typed and 'passage' for our own pages: the model expects that label.
export async function loadMeaning(dir = MODEL_DIR) {
  try {
    if (!existsSync(`${dir}model.onnx`)) return null;
    const [ort, { Tokenizer }] = await Promise.all([import('onnxruntime-node'), import('@huggingface/tokenizers')]);
    const read = (name) => JSON.parse(readFileSync(dir + name, 'utf8'));
    const tokenizer = new Tokenizer(read('tokenizer.json'), read('tokenizer_config.json'));
    const session = await ort.InferenceSession.create(`${dir}model.onnx`, { intraOpNumThreads: 2 });

    // One text at a time: the compact model gives slightly different numbers when texts are padded together.
    const one = async (text, kind) => {
      let { ids } = tokenizer.encode(`${kind}: ${text}`);
      if (ids.length > MAX_TOKENS) ids = [...ids.slice(0, MAX_TOKENS - 1), ids.at(-1)];
      const row = (value) => new ort.Tensor('int64', BigInt64Array.from(ids, (id) => BigInt(value ?? id)), [1, ids.length]);
      const feeds = { input_ids: row(), attention_mask: row(1), token_type_ids: row(0) };
      const wanted = Object.fromEntries(session.inputNames.map((name) => [name, feeds[name]]));
      const { data, dims } = (await session.run(wanted)).last_hidden_state;
      const size = dims[2];
      const vector = new Float32Array(size);
      for (let i = 0; i < data.length; i++) vector[i % size] += data[i];
      const length = Math.hypot(...vector);
      return vector.map((v) => v / length);
    };
    const embed = async (texts, kind) => {
      const out = [];
      for (const text of texts) out.push(await one(text, kind));
      return out;
    };
    await embed(['ready'], 'query'); // fail now, not on the first visitor
    return embed;
  } catch (error) {
    console.error(`Search by meaning is off, using words only: ${error.message}`);
    return null;
  }
}

export const closeness = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
