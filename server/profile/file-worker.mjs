// The worker thread that reads one uploaded file's text (file-text.mjs) and hands back the result.
// files.mjs starts one per file and stops it at its time limit. It starts no process of its own: the
// PDF tool is run by the server's own thread, and what it printed is given to this worker as bytes.
// Nothing is logged here.
import { parentPort, workerData } from 'node:worker_threads';
import { readText } from './file-text.mjs';

const { bytes, kind } = workerData;
parentPort.postMessage(readText(Buffer.from(bytes), kind));
