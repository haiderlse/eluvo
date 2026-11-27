// "Read this to me" reads with the phone's own voice (the sessions design, section 12): one the browser marks as on the
// phone (localService), Australian English first, then the first English one. Never a voice from the internet: it would
// send their words, their own reasons among them, off the phone. null when the phone has no English voice of its own.
export function pickVoice(voices) {
  const own = (Array.isArray(voices) ? voices : []).filter((v) => v && v.localService === true && typeof v.lang === 'string');
  const lang = (v) => v.lang.replace('_', '-').toLowerCase();
  return own.find((v) => lang(v) === 'en-au') || own.find((v) => lang(v).startsWith('en')) || null;
}
