// Uploading a CV or a LinkedIn "Save to PDF", having it back, and removing it.
//   POST   /api/files?kind=cv|linkedin   the raw bytes as the body
//   GET    /api/files/:id                the person whose file it is, and nobody else: the site owner
//                                        never gets the file itself, only its words as plain text
//                                        (admin-routes.mjs GET /api/admin/files/:id/text)
//   DELETE /api/files/:id                the person whose file it is; { "removeValues": true } also clears what was read from it
// The file's text is data, never instructions: it goes through the same summary step as a session
// (summary.mjs summarizeDocument), limited to the CV fields, with the uploader's own model, and
// every value it proposes is checked like any other. Nothing of a file is logged: not its name, not
// its text. The one log line this file can print has a code only.
import { validateField } from './validate.mjs';
import { fieldOf } from './schema.mjs';
import { sniff, extractText, MIME, MAX_FILE_BYTES, MAX_FILES_PER_USER } from './files.mjs';
import { createWorkGate } from '../auth/limits.mjs';

const KINDS = new Set(['cv', 'linkedin']);
const FILE_ID = /^[0-9a-f-]{36}$/;
const CV_FIELDS = ['work_history', 'highest_qualification', 'field_of_study', 'tickets_licences'];
const UNREADABLE = "We couldn't read this file. You can still add your work history by hand.";
const QUIET_REASONS = new Set(['not_configured', 'daily_limit', 'busy', 'already_processing']); // not faults: nothing to log
const REASON_MESSAGES = {
  daily_limit: 'Your file is saved. We have read as many files as we can for you today. Upload it again tomorrow and we will fill in your profile from it.',
  busy: 'Your file is saved, but we are too busy to read it right now. Upload it again in a little while.',
  already_processing: 'Your file is saved, but we are still reading the one before it. Upload it again when that is done.',
};
const STILL_READING = 'We are still reading the file you sent a moment ago. Wait for that to finish, then send this one.';
const NOT_PLAIN = 'This Word file has macros, content from outside the file, or parts we do not take, so we cannot keep it. Save it as a plain .docx or as a PDF and try again.';
const KEPT = 'The file is removed. What we read from it is still in your profile. To remove that as well, remove the file with removeValues: true, or clear the values in Your profile.';
const CLEARED = 'The file is removed, and so is what we read from it.';
const TOO_BUSY = 'The server is busy reading other files. Try again in a moment.';
const MAX_READS = 2; // files whose text is being read at one time (each is a worker thread, and for a PDF a tool)
const MAX_READS_WAITING = 4; // and how many more may wait their turn; one more is answered 503
const WAIT_MS = 120_000; // how long an upload waits for its text to be read before it answers

export function createFileRoutes({
  store, files, summarizer, worker, HttpError, readBody, send, limit, requireUser, requireOrigin, ownerEmail, now = Date.now,
  extract = extractText, waitMs = WAIT_MS, log = console.error, extractionsPerDay = 5,
  sandbox = null, // files.mjs detectSandbox(): what holds the PDF tool in on this machine
  reads = createWorkGate({ max: MAX_READS, queue: MAX_READS_WAITING }), // how many files have their text read at once
}) {
  const notFound = () => new HttpError(404, 'not_found', 'That was not found.');
  // The account is gone (deleted while an upload was on its way): its folder, which the upload may
  // have made again after the deletion emptied it, goes too. The answer is "sign in".
  const gone = (user) => {
    try { files?.removeUser(user.id); } catch { /* nothing of theirs is left to remove */ }
    return new HttpError(401, 'need_signin', 'Sign in first.');
  };
  const shown = ({ id, kind, name, mime, size, createdAt }) => ({ id, kind, name, mime, size, createdAt });

  // One try at reading a file with a model, counted in the database for this person and this day
  // (UTC). Removing a file does not give it back. The try is taken BEFORE the job joins the worker's
  // line, so someone over their count never takes a place in it; it is given back only when the job
  // failed before any model was asked. The id of the try, or null when today's are used up.
  const claim = (userId) => store.claimExtraction(userId, { since: `${new Date(now()).toISOString().slice(0, 10)}T00:00:00.000Z`, max: extractionsPerDay });
  const failedAs = (code) => ({ saved: 0, extracted: false, reason: code, ...(REASON_MESSAGES[code] ? { message: REASON_MESSAGES[code] } : {}) });

  // The CV fields are read out of the text, on the worker's line for documents (behind every
  // summary), with the uploader's own model. { saved } | { saved: 0, extracted: false, reason } | { saved: null, pending: true }.
  async function readInto(user, kind, fileId, paragraphs) {
    const fixed = kind === 'cv' ? { has_resume: fieldOf('has_resume').values[0] } : {};
    let reserved;
    try {
      reserved = claim(user.id);
    } catch (error) {
      if (error?.message === 'no_user') return failedAs('error'); // the account went meanwhile
      throw error;
    }
    if (reserved === null) return failedAs('daily_limit');
    let asked = false; // whether a model was asked: from then on the try is spent, whatever happens
    // One document per person in the line (worker.run refuses a second), behind every summary.
    const job = worker.run(() => summarizer.summarizeDocument({ userId: user.id, fileId, paragraphs, only: CV_FIELDS, fixed, onModel: () => { asked = true; } }), { key: user.id });
    job.catch(() => { // also when the answer below was not waited for
      if (!asked) { try { store.releaseExtraction(user.id, reserved); } catch { /* the try stays counted */ } }
    });
    let timer;
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve('late'), waitMs); timer.unref?.(); });
    try {
      const result = await Promise.race([job, late]);
      if (result === 'late') return { saved: null, pending: true };
      return { saved: result.saved };
    } catch (error) {
      const code = typeof error?.code === 'string' && /^[a-z_]{1,40}$/.test(error.code) ? error.code : 'error';
      if (!QUIET_REASONS.has(code)) log(`[profile] a file could not be read into the profile: ${code}`);
      return failedAs(code);
    } finally {
      clearTimeout(timer);
    }
  }

  async function upload(req, res, user, query) {
    limit(req, 'upload', { daily: true }); // an upload can cost a model call: it counts toward the day's total, like a message
    if (!files) throw new HttpError(503, 'not_configured', 'File upload is not set up on this server yet.');
    // One file of a person's is read at a time: while one is waiting or being read, the next is not taken.
    if (worker.documentFor(user.id)) throw new HttpError(409, 'already_processing', STILL_READING);
    // Two files are read at a time and a few wait. With no place left the answer is "try again", before anything is taken or kept.
    if (reads.full()) throw new HttpError(503, 'busy', TOO_BUSY);
    const kind = query.get('kind');
    if (!KINDS.has(kind)) throw new HttpError(400, 'bad_request', 'Say what the file is: a CV, or a LinkedIn PDF.');
    if (Number(req.headers['content-length']) > MAX_FILE_BYTES) throw new HttpError(413, 'too_large', 'That file is too big. The limit is 5 MB.');
    const bytes = await readBody(req, MAX_FILE_BYTES);
    const type = sniff(bytes); // by its bytes: its name and what the browser called it decide nothing
    if (!type || (kind === 'linkedin' && type !== 'pdf')) throw new HttpError(415, 'bad_file', kind === 'linkedin' ? "Upload LinkedIn's own Save to PDF file." : 'Upload a PDF or a Word (.docx) file.');
    if (store.filesOf(user.id).length >= MAX_FILES_PER_USER) throw new HttpError(409, 'too_many_files', 'You have the most files you can keep. Remove one first.');

    // The text is read first, before anything is kept: a Word file the reader refuses, and a server
    // with no place left to read it, both end here with nothing saved.
    let text;
    try {
      text = await reads.run(() => extract(bytes, type, { sandbox }));
    } catch (error) {
      if (error?.code === 'busy') throw new HttpError(503, 'busy', TOO_BUSY);
      throw error;
    }
    if (text.refused) throw new HttpError(415, 'bad_file', NOT_PLAIN);
    if (!store.userById(user.id)) throw gone(user); // the account went while the text was being read

    const name = `${kind}.${type}`; // a name of ours: the person's own file name is never kept
    const stored = files.save(user.id, bytes);
    let fileId;
    try {
      fileId = store.transaction(() => {
        const id = store.addFile(user.id, { kind, name, mime: MIME[type], size: bytes.length, path: stored });
        if (kind === 'cv') {
          const value = validateField('resume_file', { fileId: id, name, uploadedAt: new Date(now()).toISOString() });
          if (value.ok) store.setField(user.id, 'resume_file', value.value, { source: 'upload' });
        } else {
          store.setField(user.id, 'has_linkedin', 'Yes', { source: 'upload', fileId: id });
        }
        return id;
      });
    } catch (error) {
      files.remove(stored); // no row for it: no file either
      if (error?.message === 'no_user') throw gone(user); // the account was deleted while this was on its way
      throw error;
    }
    const linked = kind === 'linkedin' ? 1 : 0; // has_linkedin was set above
    if (!text.paragraphs) return send(res, 201, { fileId, saved: linked, unreadable: true, message: UNREADABLE });
    const read = await readInto(user, kind, fileId, text.paragraphs);
    if (!store.userById(user.id)) throw gone(user);
    return send(res, 201, { fileId, ...read, saved: read.saved === null ? null : read.saved + linked });
  }

  function download(req, res, user, id) {
    const file = FILE_ID.test(id) ? store.fileById(id) : null;
    // The file itself goes back to the person who uploaded it and to nobody else, the site owner
    // included: for anyone else it does not exist. This is the boundary that keeps a crafted file
    // from ever being opened by someone other than its author (the checks on a file's insides are
    // only hygiene: file-text.mjs docxProblem).
    if (!file || file.userId !== user.id) throw notFound();
    if (!files) throw new HttpError(503, 'not_configured', 'File upload is not set up on this server yet.');
    let bytes;
    try {
      bytes = files.read(file.path);
    } catch {
      throw notFound();
    }
    res.writeHead(200, {
      'content-type': file.mime === MIME.pdf ? MIME.pdf : MIME.docx, 'content-length': bytes.length, 'content-disposition': `attachment; filename="${file.kind === 'linkedin' ? 'linkedin' : 'cv'}.${file.mime === MIME.pdf ? 'pdf' : 'docx'}"`,
      'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", // if a browser ever shows it instead of saving it, nothing in it runs or loads
    });
    return res.end(bytes);
  }

  // Whether the person also wants what was read from the file removed: { "removeValues": true } as
  // the body, or ?removeValues=true. Anything else that is sent must be a JSON object with a boolean.
  async function wantsValuesRemoved(req, query) {
    const raw = await readBody(req, 2000);
    if (!raw?.length) return query.get('removeValues') === 'true';
    let data;
    try {
      data = JSON.parse(raw.toString('utf8'));
    } catch {
      data = undefined;
    }
    const plain = data !== null && typeof data === 'object' && !Array.isArray(data);
    if (!plain || (data.removeValues !== undefined && typeof data.removeValues !== 'boolean')) throw new HttpError(400, 'bad_request', 'Send { "removeValues": true } or nothing.');
    return data.removeValues === true;
  }

  // Removing a file removes the file. The values that were read from it are the person's profile
  // now and stay, unless they ask for them to go too (removeValues): then every value and record
  // still marked as read from this file is removed, and nothing else. (Each one carries its file's
  // id; one the person has since edited is theirs and stays.) Nothing is marked as "cleared": a new
  // CV may fill those fields again.
  async function remove(req, res, user, id, query) {
    const file = FILE_ID.test(id) ? store.fileById(id) : null;
    if (!file || file.userId !== user.id) throw notFound();
    const removeValues = await wantsValuesRemoved(req, query);
    try { files?.remove(file.path); } catch { /* not one of ours: the row still goes */ }
    const result = store.transaction(() => {
      store.deleteFile(file.id);
      if (store.getFields(user.id).resume_file?.value?.fileId === file.id) store.clearField(user.id, 'resume_file');
      return removeValues ? { removed: store.removeValuesFromFile(user.id, file.id) } : { fromThisFile: store.valuesFromFile(user.id, file.id) };
    });
    return send(res, 200, { ok: true, files: store.filesOf(user.id).map(shown), valuesKept: !removeValues, ...result, message: removeValues ? CLEARED : KEPT });
  }

  // True when the path is one of ours (and it has been answered); false for every other path.
  async function route(req, res, pathname, query = new URLSearchParams()) {
    if (pathname !== '/api/files' && !pathname.startsWith('/api/files/')) return false;
    const user = requireUser(req);
    if (req.method !== 'GET') requireOrigin(req);
    if (pathname === '/api/files') {
      if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' }), true;
      await upload(req, res, user, query);
      return true;
    }
    const id = pathname.slice('/api/files/'.length);
    limit(req, 'files', { daily: false }); // having a file back, or removing one: each reads or changes the disk
    if (req.method === 'GET') download(req, res, user, id);
    else if (req.method === 'DELETE') await remove(req, res, user, id, query);
    else send(res, 405, { error: 'method_not_allowed' });
    return true;
  }

  return { route };
}
