'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sourceDirectory = path.join(__dirname, 'src');
const vendorDirectory = path.join(__dirname, '..', 'shared', 'phonikud');
const readSource = name => fs.readFileSync(path.join(sourceDirectory, name), 'utf8');
const readVendor = name => fs.readFileSync(path.join(vendorDirectory, name));
const pins = JSON.parse(readVendor('pins.json'));
const tokenizer = JSON.parse(readVendor('tokenizer.json'));
const tokenizerRevision = readVendor('tokenizer-revision.txt').toString('utf8').trim();
const lexicon = fs.readFileSync(path.join(__dirname, '..', 'shared', 'hebrew-lexicon', 'readings.json'),'utf8');
const assets = {
  vocab: tokenizer.model.vocab,
  model: {
    url: 'https://huggingface.co/Phonikud/phonikud-onnx/resolve/' + pins.revision + '/phonikud-1.0.int8.onnx',
    sha256: pins.sha256,
    size: pins.size
  },
  runtime: readVendor('ort.wasm.min.js').toString('base64'),
  loader: readVendor('ort-wasm-simd-threaded.mjs').toString('base64'),
  wasm: readVendor('ort-wasm-simd-threaded.wasm').toString('base64')
};

const inline = name => '<script>\n' + readSource(name).replace(/<\/script/gi, '<\\/script') + '\n</script>';
const notices = [
  'Phonikud by Yakov Kolani, Maxim Melichov, Cobi Calev and Morris Alper.',
  'https://github.com/phonikud/phonikud/tree/' + pins.source,
  readVendor('PHONIKUD-LICENSE.txt').toString('utf8'),
  'Model (MIT): ' + assets.model.url,
  'DictaBERT tokenizer: https://huggingface.co/dicta-il/dictabert-large-char-menaked/tree/' + tokenizerRevision,
  'ONNX Runtime Web 1.22.0, https://github.com/microsoft/onnxruntime',
  readVendor('ORT-LICENSE.txt').toString('utf8'),
  'Hebrew readings and inflections adapted from English Wiktionary contributors via Kaikki/Wiktextract (2026-10-01 Wiktionary dump): https://kaikki.org/dictionary/Hebrew/ and https://en.wiktionary.org/wiki/Category:Hebrew_lemmas',
  'The embedded Hebrew readings data is licensed under CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/',
  'Adaptations: filtered single-word readings, normalized Unicode, added full-spelling aliases, and generated missing plural possessive forms from attested construct forms. Source page and contributor history can be found by looking up a reading at https://en.wiktionary.org/.'
].join('\n\n');

const html = readSource('index.html')
  .replace('<script id="phonikud-assets" type="application/json">{}</script>', () =>
    '<script id="phonikud-assets" type="application/json">' +
    JSON.stringify(assets).replace(/</g, '\\u003c') + '</script>')
  .replace('<script id="hebrew-readings" type="application/json">{}</script>', () =>
    '<script id="hebrew-readings" type="application/json">' +
    lexicon.replace(/</g,'\\u003c') + '</script>')
  .replace('<script src="phonikud.js"></script>', () => inline('phonikud.js'))
  .replace('<script src="app.js"></script>', () => inline('app.js'))
  .replace(/<\/html>\s*$/i, () => '\n<!--\n' + notices.replace(/-->/g, '-- >') + '\n-->\n</html>');

const scripts = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)];
if (scripts.length !== 4 || !scripts[0][1].includes('id="phonikud-assets"') ||
    !scripts[1][1].includes('id="hebrew-readings"')) {
  throw new Error('Standalone document must contain the runtime assets and both application scripts');
}
for (const [, , script] of scripts.slice(2)) new vm.Script(script);

fs.writeFileSync(path.join(__dirname, '..', 'docs', 'index.html'), html);
