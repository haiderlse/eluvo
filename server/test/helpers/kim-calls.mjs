// Calls with Kim follow one switch: KIM_CALLS in tools/build-site.mjs (paused by the owner, December 2026). Tests
// about the call page itself test it as it is built with the calls on, whichever way the switch is: quest.html when
// it is the call page, and otherwise the page the build would write (questPage(true); importing the build writes nothing).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KIM_CALLS, questPage } from '../../../tools/build-site.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export { KIM_CALLS, questPage };
export const CALL_HTML = KIM_CALLS ? fs.readFileSync(path.join(ROOT, 'quest.html'), 'utf8') : questPage(true);
