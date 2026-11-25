// The More page: the button that clears this phone's answers.
import { wireClear } from './clear.mjs';

let storage = null;
try { storage = window.localStorage; } catch (e) { storage = null; }
const box = document.getElementById('clearPhone');
if (box && storage) wireClear(document, box, storage);
