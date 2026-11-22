// The worker thread that reads one uploaded file's text (file-text.mjs) and hands back the result.
// files.mjs starts one per file and stops it at its time limit. Nothing is logged here.
import { parentPort, workerData } from 'node:worker_threads';
import { readText } from './file-text.mjs';

const { bytes, kind, pdftotext, toolTimeoutMs } = workerData;
parentPort.postMessage(await readText(Buffer.from(bytes), kind, { pdftotext, toolTimeoutMs }));
