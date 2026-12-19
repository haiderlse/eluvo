// The opening clips: where each sound file is and when each word in it is said (journey/clip.mjs).
// Written by tools/clips/make.mjs from her lines: do not change by hand. Record again when a line it says changes.
const frozen = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(frozen); Object.freeze(o); } return o; };

export const CLIPS = frozen({
  pp: { src: "journey/clips/pp.mp3", video: {"mp4":"journey/clips/pp.mp4","webm":"journey/clips/pp.webm"}, poster: "journey/clips/kim.jpg", seconds: 17.69, parts: [
    {"line":0,"text":"Today we’re working on your purpose: why you want to work right now.","times":[[0.35,0.65],[0.65,0.96],[0.96,1.36],[1.36,1.51],[1.51,1.76],[1.76,2.22],[2.22,2.42],[2.42,2.62],[2.62,2.87],[2.87,3.02],[3.02,3.27],[3.27,3.58],[3.58,3.83]]},
    {"line":0,"text":"It comes first, because your why is what keeps you going when things get hard.","times":[[4.55,4.7],[4.7,5.01],[5.01,5.37],[5.37,5.78],[5.78,6.03],[6.03,6.24],[6.24,6.39],[6.39,6.65],[6.65,6.95],[6.95,7.16],[7.16,7.46],[7.46,7.72],[7.72,8.08],[8.08,8.28],[8.28,8.59]]},
    {"line":1,"text":"Lots of people your age don’t know theirs yet, and that’s completely normal.","times":[[9.31,9.57],[9.57,9.73],[9.73,10.1],[10.1,10.36],[10.36,10.57],[10.57,10.88],[10.88,11.15],[11.15,11.51],[11.51,11.78],[11.78,11.99],[11.99,12.35],[12.35,12.93],[12.93,13.35]]},
    {"line":1,"text":"Four short questions, then we’ll put it into one sentence.","times":[[13.95,14.23],[14.23,14.56],[14.56,15.16],[15.16,15.43],[15.43,15.76],[15.76,15.98],[15.98,16.15],[16.15,16.42],[16.42,16.64],[16.64,17.19]]},
  ] },
  vl: { src: "journey/clips/vl.mp3", video: {"mp4":"journey/clips/vl.mp4","webm":"journey/clips/vl.webm"}, poster: "journey/clips/kim.jpg", seconds: 49.05, parts: [
    {"line":0,"text":"Your values are the things you believe are important in how you live and work.","times":[[0.35,0.62],[0.62,1.01],[1.01,1.22],[1.22,1.44],[1.44,1.83],[1.83,2.04],[2.04,2.48],[2.48,2.7],[2.7,3.25],[3.25,3.41],[3.41,3.63],[3.63,3.85],[3.85,4.12],[4.12,4.34],[4.34,4.67]]},
    {"line":0,"text":"When what you do matches them, life usually feels right.","times":[[5.31,5.58],[5.58,5.85],[5.85,6.06],[6.06,6.23],[6.23,6.66],[6.66,6.98],[6.98,7.25],[7.25,7.69],[7.69,8.01],[8.01,8.39]]},
    {"line":1,"text":"One important thing.","times":[[8.99,9.24],[9.24,9.87],[9.87,10.31]]},
    {"line":1,"text":"We’re looking for the values you have right now, the ones already steering your choices.","times":[[11.03,11.32],[11.32,11.7],[11.7,11.9],[11.9,12.09],[12.09,12.42],[12.42,12.62],[12.62,12.86],[12.86,13.15],[13.15,13.39],[13.39,13.58],[13.58,13.82],[13.82,14.2],[14.2,14.64],[14.64,14.88],[14.88,15.31]]},
    {"line":1,"text":"Not the ones you’d like to have one day, and not the ones other people think you should have.","times":[[16.07,16.27],[16.27,16.47],[16.47,16.72],[16.72,17.02],[17.02,17.27],[17.27,17.42],[17.42,17.68],[17.68,17.88],[17.88,18.13],[18.13,18.33],[18.33,18.53],[18.53,18.73],[18.73,18.98],[18.98,19.28],[19.28,19.63],[19.63,19.94],[19.94,20.14],[20.14,20.49],[20.49,20.79]]},
    {"line":2,"text":"There’s no good or bad set of values, and you can’t get this wrong.","times":[[21.47,21.91],[21.91,22.07],[22.07,22.34],[22.34,22.51],[22.51,22.73],[22.73,22.95],[22.95,23.11],[23.11,23.55],[23.55,23.77],[23.77,23.99],[23.99,24.31],[24.31,24.53],[24.53,24.81],[24.81,25.19]]},
    {"line":3,"text":"Three tests for a value that’s really yours","times":[[25.83,26.15],[26.15,26.47],[26.47,26.69],[26.69,26.79],[26.79,27.12],[27.12,27.49],[27.49,27.87],[27.87,28.19]]},
    {"line":4,"text":"You already live it.","times":[[28.75,28.98],[28.98,29.43],[29.43,29.72],[29.72,29.95]]},
    {"line":4,"text":"You act on it now, at least some of the time.","times":[[30.59,30.81],[30.81,31.02],[31.02,31.18],[31.18,31.34],[31.34,31.61],[31.61,31.78],[31.78,32.1],[32.1,32.37],[32.37,32.53],[32.53,32.75],[32.75,33.07]]},
    {"line":4,"text":"Look at where your time and energy really go.","times":[[33.71,33.96],[33.96,34.11],[34.11,34.41],[34.41,34.65],[34.65,34.9],[34.9,35.1],[35.1,35.45],[35.45,35.79],[35.79,35.99]]},
    {"line":5,"text":"It hurts when it's missing.","times":[[36.59,36.74],[36.74,37.05],[37.05,37.31],[37.31,37.57],[37.57,38.03]]},
    {"line":5,"text":"You get upset or uneasy when it's ignored or stepped on.","times":[[38.71,38.94],[38.94,39.16],[39.16,39.5],[39.5,39.67],[39.67,40.06],[40.06,40.34],[40.34,40.62],[40.62,41.07],[41.07,41.24],[41.24,41.68],[41.68,41.91]]},
    {"line":6,"text":"You'd keep it at a cost.","times":[[42.55,42.91],[42.91,43.2],[43.2,43.38],[43.38,43.56],[43.56,43.67],[43.67,44.03]]},
    {"line":6,"text":"You'd stick to it even if it cost you something and nobody was watching.","times":[[44.75,45.06],[45.06,45.38],[45.38,45.53],[45.53,45.69],[45.69,45.95],[45.95,46.1],[46.1,46.26],[46.26,46.52],[46.52,46.73],[46.73,47.25],[47.25,47.46],[47.46,47.82],[47.82,48.03],[48.03,48.55]]},
  ] },
  gl: { src: "journey/clips/gl.mp3", video: {"mp4":"journey/clips/gl.mp4","webm":"journey/clips/gl.webm"}, poster: "journey/clips/kim.jpg", seconds: 19.33, parts: [
    {"line":0,"text":"Today we’re working on your career goals for the next three months.","times":[[0.35,0.65],[0.65,0.95],[0.95,1.35],[1.35,1.5],[1.5,1.75],[1.75,2.1],[2.1,2.4],[2.4,2.6],[2.6,2.8],[2.8,3.05],[3.05,3.35],[3.35,3.75]]},
    {"line":0,"text":"Your goals are the smaller steps that connect you to your why","times":[[4.43,4.7],[4.7,5.01],[5.01,5.22],[5.22,5.44],[5.44,5.86],[5.86,6.18],[6.18,6.44],[6.44,6.86],[6.86,7.07],[7.07,7.23],[7.23,7.5],[7.5,7.71]],"own":true},
    {"line":1,"text":"Not your whole life plan.","times":[[11.47,11.7],[11.7,11.98],[11.98,12.32],[12.32,12.61],[12.61,12.95]]},
    {"line":1,"text":"Just what you’d like to be different with work, study or skills","times":[[13.63,13.89],[13.89,14.15],[14.15,14.46],[14.46,14.72],[14.72,14.88],[14.88,15.03],[15.03,15.55],[15.55,15.81],[15.81,16.12],[16.12,16.43],[16.43,16.59],[16.59,16.95]],"own":true,"then":"by around"},
  ] },
  st: { src: "journey/clips/st.mp3", video: {"mp4":"journey/clips/st.mp4","webm":"journey/clips/st.webm"}, poster: "journey/clips/kim.jpg", seconds: 16.77, parts: [
    {"line":0,"text":"This part is about what you’re good at.","times":[[0.35,0.6],[0.6,0.85],[0.85,1],[1,1.3],[1.3,1.55],[1.55,1.9],[1.9,2.15],[2.15,2.35]]},
    {"line":0,"text":"There are two sides to it.","times":[[2.95,3.25],[3.25,3.45],[3.45,3.65],[3.65,3.96],[3.96,4.11],[4.11,4.31]]},
    {"line":1,"text":"Skills are the doing: things you’ve learned to do, like customer service or using a till.","times":[[5.07,5.47],[5.47,5.7],[5.7,5.94],[5.94,6.34],[6.34,6.74],[6.74,7.15],[7.15,7.61],[7.61,7.78],[7.78,8.02],[8.02,8.3],[8.3,8.82],[8.82,9.29],[9.29,9.46],[9.46,9.81],[9.81,9.92],[9.92,10.27]]},
    {"line":1,"text":"Strengths are the being: who you are when you’re at your best, like staying calm or being curious.","times":[[11.07,11.59],[11.59,11.8],[11.8,12.01],[12.01,12.38],[12.38,12.59],[12.59,12.8],[12.8,13.01],[13.01,13.28],[13.28,13.64],[13.64,13.8],[13.8,14.06],[14.06,14.38],[14.38,14.64],[14.64,15.06],[15.06,15.32],[15.32,15.48],[15.48,15.8],[15.8,16.27]]},
  ] },
  sb: { src: "journey/clips/sb.mp3", video: {"mp4":"journey/clips/sb.mp4","webm":"journey/clips/sb.webm"}, poster: "journey/clips/kim.jpg", seconds: 10.93, parts: [
    {"line":0,"text":"Now the being part.","times":[[0.35,0.6],[0.6,0.85],[0.85,1.22],[1.22,1.59]]},
    {"line":0,"text":"In Eluvo, your strengths are the 8 C’s.","times":[[2.31,2.5],[2.5,2.93],[2.93,3.24],[3.24,3.86],[3.86,4.11],[4.11,4.36],[4.36,4.48],[4.48,4.79]]},
    {"line":0,"text":"Six quick moments will show which ones you lean on.","times":[[5.43,5.64],[5.64,5.95],[5.95,6.37],[6.37,6.63],[6.63,6.89],[6.89,7.21],[7.21,7.47],[7.47,7.68],[7.68,7.94],[7.94,8.15]]},
    {"line":0,"text":"Pick what you’d usually do.","times":[[8.83,9.12],[9.12,9.4],[9.4,9.74],[9.74,10.2],[10.2,10.43]]},
  ] },
  sx: { src: "journey/clips/sx.mp3", video: {"mp4":"journey/clips/sx.mp4","webm":"journey/clips/sx.webm"}, poster: "journey/clips/kim.jpg", seconds: 27, parts: [
    {"line":0,"text":"When something matters, like applying for a job, more than one voice speaks up inside.","times":[[0.35,0.62],[0.62,1.15],[1.15,1.63],[1.63,1.9],[1.9,2.38],[2.38,2.59],[2.59,2.7],[2.7,2.96],[2.96,3.23],[3.23,3.5],[3.5,3.71],[3.71,4.03],[4.03,4.4],[4.4,4.56],[4.56,4.99]]},
    {"line":0,"text":"One says think about it more.","times":[[5.63,5.85],[5.85,6.12],[6.12,6.45],[6.45,6.78],[6.78,6.94],[6.94,7.27]]},
    {"line":0,"text":"Another says you won’t get it.","times":[[7.87,8.27],[8.27,8.52],[8.52,8.72],[8.72,9.03],[9.03,9.23],[9.23,9.43]]},
    {"line":0,"text":"Another says do it later.","times":[[10.03,10.48],[10.48,10.77],[10.77,10.94],[10.94,11.11],[11.11,11.51]]},
    {"line":1,"text":"These voices aren’t your enemies, and they aren’t flaws.","times":[[12.15,12.46],[12.46,12.81],[12.81,13.17],[13.17,13.43],[13.43,13.89],[13.89,14.09],[14.09,14.35],[14.35,14.71],[14.71,15.07]]},
    {"line":1,"text":"Each one formed to protect you.","times":[[15.75,16.03],[16.03,16.25],[16.25,16.63],[16.63,16.79],[16.79,17.23],[17.23,17.51]]},
    {"line":1,"text":"They just sometimes work too hard.","times":[[18.11,18.37],[18.37,18.62],[18.62,19.14],[19.14,19.39],[19.39,19.6],[19.6,19.91]]},
    {"line":1,"text":"Underneath them, everyone also has a calm, steady side that can lead.","times":[[20.63,21.28],[21.28,21.64],[21.64,22.17],[22.17,22.47],[22.47,22.71],[22.71,22.83],[22.83,23.18],[23.18,23.6],[23.6,23.9],[23.9,24.19],[24.19,24.43],[24.43,24.79]]},
    {"line":1,"text":"We call it the Leader.","times":[[25.35,25.5],[25.5,25.75],[25.75,25.9],[25.9,26.11],[26.11,26.51]]},
  ] },
  iv: { src: "journey/clips/iv.mp3", video: {"mp4":"journey/clips/iv.mp4","webm":"journey/clips/iv.webm"}, poster: "journey/clips/kim.jpg", seconds: 10.45, parts: [
    {"line":0,"text":"Interviews are where lots of people feel most nervous.","times":[[0.35,0.95],[0.95,1.17],[1.17,1.49],[1.49,1.77],[1.77,1.93],[1.93,2.31],[2.31,2.59],[2.59,2.86],[2.86,3.35]]},
    {"line":0,"text":"That’s completely normal, and it gets easier with practice.","times":[[3.99,4.39],[4.39,5.01],[5.01,5.46],[5.46,5.69],[5.69,5.86],[5.86,6.14],[6.14,6.54],[6.54,6.82],[6.82,7.39]]},
    {"line":0,"text":"We’ll get you ready one piece at a time.","times":[[7.99,8.28],[8.28,8.47],[8.47,8.66],[8.66,8.95],[8.95,9.14],[9.14,9.42],[9.42,9.57],[9.57,9.66],[9.66,9.95]]},
  ] },
  iw: { src: "journey/clips/iw.mp3", video: {"mp4":"journey/clips/iw.mp4","webm":"journey/clips/iw.webm"}, poster: "journey/clips/kim.jpg", seconds: 7.69, parts: [
    {"line":0,"text":"They’ll often ask why you want this job.","times":[[0.35,0.76],[0.76,1.06],[1.06,1.26],[1.26,1.47],[1.47,1.67],[1.67,1.92],[1.92,2.17],[2.17,2.43]]},
    {"line":0,"text":"A good answer has two parts: why this kind of work, and why this place.","times":[[3.15,3.26],[3.26,3.54],[3.54,3.94],[3.94,4.16],[4.16,4.38],[4.38,4.78],[4.78,5],[5,5.28],[5.28,5.56],[5.56,5.73],[5.73,6.07],[6.07,6.29],[6.29,6.52],[6.52,6.8],[6.8,7.19]]},
  ] },
  ir: { src: "journey/clips/ir.mp3", video: {"mp4":"journey/clips/ir.mp4","webm":"journey/clips/ir.webm"}, poster: "journey/clips/kim.jpg", seconds: 11.85, parts: [
    {"line":0,"text":"I’ll ask one question at a time.","times":[[0.35,0.63],[0.63,0.86],[0.86,1.09],[1.09,1.6],[1.6,1.77],[1.77,1.89],[1.89,2.23]]},
    {"line":0,"text":"Answer as if you’re really there.","times":[[2.95,3.34],[3.34,3.51],[3.51,3.67],[3.67,4.06],[4.06,4.44],[4.44,4.83]]},
    {"line":0,"text":"After each answer you’ll do a quick self-check.","times":[[5.47,5.77],[5.77,6.03],[6.03,6.38],[6.38,6.74],[6.74,6.89],[6.89,6.99],[6.99,7.3],[7.3,7.91]]},
    {"line":0,"text":"Every practice starts with “Tell me about yourself”.","times":[[8.59,8.9],[8.9,9.37],[9.37,9.74],[9.74,10],[10,10.31],[10.31,10.47],[10.47,10.78],[10.78,11.35]]},
  ] },
  cf: { src: "journey/clips/cf.mp3", video: {"mp4":"journey/clips/cf.mp4","webm":"journey/clips/cf.webm"}, poster: "journey/clips/kim.jpg", seconds: 26.52, parts: [
    {"line":0,"text":"This is about confidence.","times":[[0.35,0.66],[0.66,0.84],[0.84,1.21],[1.21,1.95]]},
    {"line":0,"text":"Here’s something most people don’t know: confidence isn’t something you either have or you don’t.","times":[[2.67,3.04],[3.04,3.57],[3.57,3.84],[3.84,4.21],[4.21,4.53],[4.53,4.85],[4.85,5.43],[5.43,5.75],[5.75,6.28],[6.28,6.49],[6.49,6.86],[6.86,7.13],[7.13,7.29],[7.29,7.5],[7.5,7.87]]},
    {"line":0,"text":"It’s already in you, as part of your Leader.","times":[[8.51,8.77],[8.77,9.18],[9.18,9.33],[9.33,9.59],[9.59,9.75],[9.75,10],[10,10.16],[10.16,10.42],[10.42,10.83]]},
    {"line":0,"text":"Sometimes your voices crowd it out, especially the Doubter, the Comparer and the Alarm Bell.","times":[[11.59,12.14],[12.14,12.42],[12.42,12.8],[12.8,13.13],[13.13,13.3],[13.3,13.57],[13.57,14.18],[14.18,14.4],[14.4,14.89],[14.89,15.11],[15.11,15.61],[15.61,15.83],[15.83,16.05],[16.05,16.38],[16.38,16.71]]},
    {"line":1,"text":"So we’ll do two things.","times":[[17.27,17.44],[17.44,17.78],[17.78,17.95],[17.95,18.18],[18.18,18.63]]},
    {"line":1,"text":"Help those voices settle, and build up proof that you can do the things that feel hard, one small step at a time.","times":[[19.47,19.76],[19.76,20.1],[20.1,20.5],[20.5,20.97],[20.97,21.2],[21.2,21.54],[21.54,21.71],[21.71,22.06],[22.06,22.35],[22.35,22.58],[22.58,22.81],[22.81,22.98],[22.98,23.21],[23.21,23.61],[23.61,23.9],[23.9,24.19],[24.19,24.53],[24.53,24.76],[24.76,25.11],[25.11,25.4],[25.4,25.57],[25.57,25.68],[25.68,26.03]]},
  ] },
  cp: { src: "journey/clips/cp.mp3", video: {"mp4":"journey/clips/cp.mp4","webm":"journey/clips/cp.webm"}, poster: "journey/clips/kim.jpg", seconds: 8.41, parts: [
    {"line":0,"text":"The Doubter is loud, but it’s often wrong.","times":[[0.35,0.57],[0.57,1],[1,1.16],[1.16,1.48],[1.48,1.7],[1.7,1.96],[1.96,2.29],[2.29,2.66]]},
    {"line":0,"text":"Let’s collect proof that you can do hard things.","times":[[3.31,3.62],[3.62,4.04],[4.04,4.35],[4.35,4.61],[4.61,4.82],[4.82,5.03],[5.03,5.19],[5.19,5.45],[5.45,5.87]]},
    {"line":0,"text":"Proof beats a pep talk.","times":[[6.43,6.8],[6.8,7.17],[7.17,7.29],[7.29,7.54],[7.54,7.91]]},
  ] },
  cc: { src: "journey/clips/cc.mp3", video: {"mp4":"journey/clips/cc.mp4","webm":"journey/clips/cc.webm"}, poster: "journey/clips/roo.jpg", who: "roo", seconds: 16.58, parts: [
    {"line":0,"text":"Next, let’s get a quick picture of where you’re at.","times":[[0.44,0.79],[0.84,1.12],[1.12,1.28],[1.28,1.34],[1.34,1.62],[1.62,2.02],[2.02,2.14],[2.14,2.32],[2.32,2.54],[2.54,2.94]]},
    {"line":0,"text":"You’ll rate the same six areas we’ll work on together on your map, from 1 to 10.","times":[[3.44,3.59],[3.59,3.8],[3.8,3.93],[3.93,4.28],[4.28,4.59],[4.59,5.05],[5.05,5.19],[5.19,5.4],[5.4,5.59],[5.59,5.95],[5.95,6.06],[6.06,6.24],[6.24,6.79],[6.89,7.06],[7.06,7.29],[7.29,7.41],[7.41,7.86]]},
    {"line":1,"text":"No right or wrong scores, and it takes about two minutes.","times":[[8.75,8.95],[8.95,9.32],[9.32,9.47],[9.47,9.76],[9.76,10.37],[10.45,10.56],[10.56,10.65],[10.65,10.91],[10.91,11.21],[11.21,11.42],[11.42,12.02]]},
    {"line":1,"text":"It works whether you’re working, studying, looking or not sure yet.","times":[[12.48,12.6],[12.6,12.89],[12.89,13.13],[13.13,13.33],[13.33,13.93],[14.03,14.55],[14.6,15],[15,15.13],[15.13,15.37],[15.37,15.63],[15.63,16.08]]},
  ] },
});
