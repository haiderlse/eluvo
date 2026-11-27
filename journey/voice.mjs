// "Read this to me" reads with the phone's own voice (the sessions design, section 12): one the browser marks as on the
// phone (localService), Australian English first, then the first English one. Never a voice from the internet: it would
// send their words, their own reasons among them, off the phone. null when the phone has no English voice of its own.
export function pickVoice(voices) {
  const own = (Array.isArray(voices) ? voices : []).filter((v) => v && v.localService === true && typeof v.lang === 'string');
  const lang = (v) => v.lang.replace('_', '-').toLowerCase();
  return own.find((v) => lang(v) === 'en-au') || own.find((v) => lang(v).startsWith('en')) || null;
}

// The phone's own voice, once the browser has listed its voices: some list them only a moment after they are first asked
// for (voiceschanged). Calls got once, with the voice or null: null when the list has no voice of the phone's own or has
// not come in time. Nothing is read without one (fails closed).
//   synth: the browser's speechSynthesis · wait(fn, ms): the page's setTimeout
export function withVoice(synth, wait, got, ms = 3000) {
  if (synth.getVoices().length) { got(pickVoice(synth.getVoices())); return; }
  let done = false;
  const ready = () => {
    if (done) return;
    done = true;
    if (synth.removeEventListener) synth.removeEventListener('voiceschanged', ready);
    got(pickVoice(synth.getVoices()));
  };
  if (synth.addEventListener) synth.addEventListener('voiceschanged', ready);
  wait(ready, ms);
}
