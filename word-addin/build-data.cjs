'use strict';

const fs = require('node:fs');
const path = require('node:path');
const destination = process.argv[2];
const site = fs.readFileSync(path.join(__dirname, '..', 'docs', 'index.html'), 'utf8');
const assets = [...site.matchAll(/<script id="(phonikud-assets|hebrew-readings)" type="application\/json">([\s\S]*?)<\/script>/g)];
if (assets.length !== 2) throw new Error('Build the website before packaging the Word add-in.');
const data = new Map(assets.map(([, id, json]) => [id, json]));
fs.writeFileSync(path.join(destination, 'data.js'),
  'const wordPhonikudAssets = ' + data.get('phonikud-assets') + ';\n' +
  'const wordHebrewReadings = ' + data.get('hebrew-readings') + ';\n');
