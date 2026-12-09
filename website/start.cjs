'use strict';
const {homedir}=require('node:os');
const {join}=require('node:path');
const {existsSync}=require('node:fs');

const file=process.env.LINE_LETTER_ENV_FILE||join(homedir(),'.config','line-and-letter.env');
if(existsSync(file))process.loadEnvFile(file);
else if(process.env.LINE_LETTER_ENV_FILE)throw new Error('Line & Letter settings file was not found: '+file);
require('./server.cjs');
