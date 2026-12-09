
'use strict';

// Phonikud's ONNX output tables and the Dicta character tokenizer are used
// here without the speech-specific stress, meteg, and prefix annotations.
function runPhonikudWorker(runtime, channel) {
  const vowelClasses = [
    '', '', 'ּ', 'ְ', 'ֱ', 'ֲ', 'ֳ', 'ִ', 'ֵ', 'ֶ', 'ַ', 'ָ', 'ֹ', 'ֺ', 'ֻ',
    'ְּ', 'ֱּ', 'ֲּ', 'ֳּ', 'ִּ', 'ֵּ', 'ֶּ', 'ַּ', 'ָּ', 'ֹּ', 'ֺּ', 'ֻּ', 'ׇ', 'ׇּ'
  ];
  const shinClasses = ['ׁ','ׂ'];
  let session;
  let vocab;
  function cache() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('line-letter-phonikud', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('models');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function getWeights(config, id, modelFile) {
    const db = await cache().catch(() => null);
    try {
      const key = config.sha256;
      const cached = db && !modelFile ? await new Promise(resolve => {
        const request = db.transaction('models').objectStore('models').get(key);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
      }) : null;
      if (cached?.byteLength === config.size) return cached;
      if (config.cachedOnly) throw new Error('No cached Phonikud model');
      let data;
      if (modelFile) {
        if (modelFile.size !== config.size) throw new Error('Unexpected Phonikud model size');
        data = new Uint8Array(await modelFile.arrayBuffer());
      } else {
        channel.postMessage({id, progress:0});
        const response = await fetch(config.url, {credentials:'omit'});
        if (!response.ok || !response.body) throw new Error('The Phonikud model download failed');
        data = new Uint8Array(config.size);
        const reader = response.body.getReader();
        let offset = 0;
        let progress = 0;
        for (;;) {
          const {done, value} = await reader.read();
          if (done) break;
          if (offset + value.length > data.length) {
            await reader.cancel();
            throw new Error('Unexpected Phonikud model size');
          }
          data.set(value, offset);
          offset += value.length;
          const percent = Math.floor(100 * offset / data.length);
          if (percent >= progress + 2) {
            progress = percent;
            channel.postMessage({id, progress:percent});
          }
        }
        if (offset !== data.length) throw new Error('Incomplete Phonikud model download');
      }
      if (globalThis.crypto?.subtle) {
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
        const hash = Array.from(digest, byte => byte.toString(16).padStart(2,'0')).join('');
        if (hash !== key) throw new Error('Phonikud model checksum mismatch');
      }
      if (db) {
        try {
          db.transaction('models', 'readwrite').objectStore('models').put(data.buffer, key);
        } catch {
          // The model can run for this session even if local storage is full.
        }
      }
      return data.buffer;
    } finally {
      db?.close();
    }
  }

  function argmax(tensor, position) {
    const width = tensor.dims.at(-1);
    const start = position * width;
    let best = 0;
    for (let i = 1; i < width; i++) {
      if (tensor.data[start+i] > tensor.data[start+best]) best = i;
    }
    return best;
  }
  async function pointWindow(text) {
    const characters = Array.from(text);
    const ids = [BigInt(vocab['[CLS]'])];
    const positions = [null];
    for (const [position, character] of characters.entries()) {
      const normalized = character.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '');
      for (const token of normalized) {
        ids.push(BigInt(Object.hasOwn(vocab, token) ? vocab[token] : vocab['[UNK]']));
        positions.push(/^[א-ת]$/u.test(character) && normalized === character ? position : null);
      }
    }
    ids.push(BigInt(vocab['[SEP]']));
    positions.push(null);
    const shape = [1,ids.length];
    const data = {
      input_ids:new runtime.Tensor('int64',BigInt64Array.from(ids),shape),
      attention_mask:new runtime.Tensor('int64',new BigInt64Array(ids.length).fill(1n),shape),
      token_type_ids:new runtime.Tensor('int64',new BigInt64Array(ids.length),shape)
    };
    const output = await session.run(data, ['nikud_logits','shin_logits']);
    for (const [token, position] of positions.entries()) {
      if (position === null) continue;
      const vowel = vowelClasses[argmax(output.nikud_logits,token)] || '';
      const consonant = characters[position];
      const shin = consonant === 'ש' ? shinClasses[argmax(output.shin_logits,token)] || '' : '';
      characters[position] = (consonant + shin + vowel).normalize('NFD');
    }
    for (const tensor of Object.values(output)) tensor.dispose();
    for (const tensor of Object.values(data)) tensor.dispose();
    return characters.join('');
  }
  async function point(text) {
    const characters = Array.from(text);
    let result = '';
    for (let start = 0; start < characters.length;) {
      let end = Math.min(start + 320, characters.length);
      if (end < characters.length) {
        const gap = characters.slice(end - 64, end).lastIndexOf(' ');
        if (gap >= 0) end += gap - 63;
      }
      result += await pointWindow(characters.slice(start,end).join(''));
      start = end;
    }
    return result;
  }
  channel.onmessage = async ({data}) => {
    const {id} = data;
    try {
      if (data.operation === 'load') {
        vocab = data.vocab;
        runtime.env.wasm.numThreads = 1;
        runtime.env.wasm.wasmPaths = {mjs:data.loaderUrl};
        runtime.env.wasm.wasmBinary = data.wasm;
        const model = data.modelBytes || await getWeights(data.model,id,data.modelFile);
        channel.postMessage({id, stage:'starting'});
        session = await runtime.InferenceSession.create(new Uint8Array(model), {
          executionProviders:['wasm'],
          graphOptimizationLevel:'all'
        });
        channel.postMessage({id});
      } else if (data.operation === 'point') {
        const texts = [];
        for (const text of data.texts) texts.push(await point(text));
        channel.postMessage({id,texts});
      }
    } catch (error) {
      channel.postMessage({id,error:error.message});
    }
  };
}

let phonikudSession;
let phonikudReady = false;

function phonikudBytes(base64) {
  if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(base64);
  return Uint8Array.from(atob(base64), character => character.charCodeAt(0));
}

async function startPhonikud(status, modelFile, cachedOnly = false) {
  status(modelFile ? 'Opening the local Phonikud model…' : 'Loading Phonikud…', true);
  const assets = wordPhonikudAssets;
  const decoder = new TextDecoder();
  const loader = URL.createObjectURL(new Blob([phonikudBytes(assets.loader)], {type:'text/javascript'}));
  const runtime = decoder.decode(phonikudBytes(assets.runtime));
  const script = URL.createObjectURL(new Blob([runtime,'\n;(',runPhonikudWorker.toString(),')(ort,self);'], {type:'text/javascript'}));
  let worker;
  const pending = new Map();
  let id = 0;
  let stopped;
  function stop(error) {
    if (stopped) return;
    stopped = error;
    phonikudReady = false;
    worker?.terminate();
    for (const request of pending.values()) {
      clearTimeout(request.timeout);
      request.reject(error);
    }
    pending.clear();
  }
  function ask(operation, params, transfer) {
    if (stopped) return Promise.reject(stopped);
    const current = ++id;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => stop(new Error('Phonikud did not respond')), operation === 'load' ? 300000 : 30000);
      pending.set(current,{resolve,reject,timeout});
      try {
        worker.postMessage({id:current,operation,...params},transfer);
      } catch (error) {
        stop(error);
      }
    });
  }
  try {
    worker = new Worker(script);
    worker.addEventListener('message', ({data}) => {
      const request = pending.get(data.id);
      if (!request) return;
      if (typeof data.progress === 'number') {
        status('Downloading Phonikud model (' + data.progress + '% of 308 MB)…', true);
        return;
      }
      if (data.stage === 'starting') {
        status('Starting Phonikud…', true);
        return;
      }
      clearTimeout(request.timeout);
      pending.delete(data.id);
      if (data.error) request.reject(new Error(data.error));
      else request.resolve(data);
    });
    worker.addEventListener('error', () => stop(new Error('Phonikud worker failed')));
    const wasm = phonikudBytes(assets.wasm);
    await ask('load',{vocab:assets.vocab,model:{...assets.model,cachedOnly},loaderUrl:loader,wasm,modelFile},[wasm.buffer]);
    phonikudReady = true;
    status('Phonikud is ready.');
    return async texts => (await ask('point',{texts},[])).texts;
  } catch (error) {
    stop(error);
    status('Phonikud could not load. Built-in niqqud is available.');
    throw error;
  } finally {
    URL.revokeObjectURL(script);
    URL.revokeObjectURL(loader);
  }
}

function preparePhonikud(status) {
  phonikudSession ??= startPhonikud(status);
  return phonikudSession;
}

function loadLocalPhonikud(modelFile, status) {
  phonikudSession = startPhonikud(status, modelFile);
  return phonikudSession;
}

async function pointWithPhonikud(texts, status) {
  if (!texts.length) return [];
  return (await preparePhonikud(status))(texts);
}

