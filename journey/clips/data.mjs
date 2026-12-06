// The opening clips: where each sound file is and when each word in it is said (journey/clip.mjs).
// Written by tools/clips/make.mjs from her lines: do not change by hand. Record again when a line it says changes.
const frozen = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(frozen); Object.freeze(o); } return o; };

export const CLIPS = frozen({
  pp: { src: "journey/clips/pp.mp3", seconds: 17.76, parts: [
    {"line":0,"text":"Today we’re working on your purpose: why you want to work right now.","times":[[0.37,0.74],[0.74,0.94],[0.94,1.28],[1.28,1.38],[1.38,1.49],[1.49,2.37],[2.47,2.64],[2.64,2.77],[2.77,2.94],[2.94,3.04],[3.04,3.32],[3.32,3.59],[3.59,4.06]]},
    {"line":0,"text":"It comes first, because your why is what keeps you going when things get hard.","times":[[4.54,4.66],[4.66,5.01],[5.01,5.51],[5.56,5.81],[5.81,6.01],[6.01,6.29],[6.29,6.44],[6.44,6.61],[6.61,6.9],[6.9,7.01],[7.01,7.33],[7.33,7.49],[7.49,7.79],[7.79,7.96],[7.96,8.46]]},
    {"line":1,"text":"Lots of people your age don’t know theirs yet, and that’s completely normal.","times":[[9.34,9.6],[9.6,9.69],[9.69,10.04],[10.04,10.24],[10.24,10.59],[10.59,10.82],[10.82,11.02],[11.02,11.34],[11.34,11.92],[12.02,12.14],[12.14,12.42],[12.42,12.97],[12.97,13.46]]},
    {"line":1,"text":"Four short questions, then we’ll put it into one sentence.","times":[[13.98,14.25],[14.25,14.56],[14.56,15.31],[15.38,15.55],[15.55,15.68],[15.68,15.9],[15.9,16],[16,16.26],[16.26,16.5],[16.5,17.26]]},
  ] },
  vl: { src: "journey/clips/vl.mp3", seconds: 48.89, parts: [
    {"line":0,"text":"Your values are the things you believe are important in how you live and work.","times":[[0.38,0.56],[0.56,1.03],[1.03,1.12],[1.12,1.25],[1.25,1.52],[1.52,1.62],[1.62,2.01],[2.01,2.11],[2.11,2.8],[2.8,2.96],[2.96,3.16],[3.16,3.28],[3.28,3.55],[3.55,3.66],[3.66,4.15]]},
    {"line":0,"text":"When what you do matches them, life usually feels right.","times":[[4.63,4.81],[4.81,5.01],[5.01,5.13],[5.13,5.33],[5.33,5.81],[5.81,6.16],[6.27,6.61],[6.61,6.98],[6.98,7.28],[7.28,7.81]]},
    {"line":1,"text":"One important thing.","times":[[8.68,8.93],[8.93,9.51],[9.51,10.09]]},
    {"line":1,"text":"We’re looking for the values you have right now, the ones already steering your choices.","times":[[10.56,10.73],[10.73,11.06],[11.06,11.17],[11.17,11.26],[11.26,11.69],[11.69,11.79],[11.79,11.91],[11.91,12.18],[12.18,12.78],[12.88,12.98],[12.98,13.28],[13.28,13.64],[13.64,14.08],[14.08,14.26],[14.26,15]]},
    {"line":1,"text":"Not the ones you’d like to have one day, and not the ones other people think you should have.","times":[[15.5,15.68],[15.68,15.78],[15.78,16.1],[16.1,16.25],[16.25,16.48],[16.48,16.58],[16.58,16.8],[16.8,17.03],[17.03,17.63],[17.75,17.88],[17.88,18.07],[18.07,18.15],[18.15,18.45],[18.45,18.7],[18.7,19.09],[19.09,19.33],[19.33,19.45],[19.45,19.63],[19.63,20.15]]},
    {"line":2,"text":"There’s no good or bad set of values, and you can’t get this wrong.","times":[[20.98,21.21],[21.21,21.41],[21.41,21.71],[21.71,21.86],[21.86,22.16],[22.16,22.37],[22.37,22.46],[22.46,23.23],[23.33,23.44],[23.44,23.56],[23.56,23.81],[23.81,23.98],[23.98,24.18],[24.18,24.6]]},
    {"line":3,"text":"Three tests for a value that’s really yours","times":[[25.48,25.73],[25.73,26.15],[26.15,26.27],[26.27,26.33],[26.33,26.78],[26.78,27.03],[27.03,27.38],[27.38,27.98]]},
    {"line":4,"text":"You already live it.","times":[[28.86,29.01],[29.01,29.46],[29.46,29.72],[29.72,30.19]]},
    {"line":4,"text":"You act on it now, at least some of the time.","times":[[30.67,30.8],[30.8,31.04],[31.04,31.2],[31.2,31.32],[31.32,31.65],[31.69,31.77],[31.77,32.05],[32.05,32.21],[32.21,32.29],[32.29,32.37],[32.37,32.94]]},
    {"line":4,"text":"Look at where your time and energy really go.","times":[[33.47,33.68],[33.68,33.82],[33.82,34],[34,34.2],[34.2,34.56],[34.56,34.67],[34.67,35.12],[35.12,35.47],[35.47,35.94]]},
    {"line":5,"text":"It hurts when it's missing.","times":[[36.8,36.95],[36.95,37.28],[37.28,37.41],[37.41,37.6],[37.6,38.3]]},
    {"line":5,"text":"You get upset or uneasy when it's ignored or stepped on.","times":[[38.78,38.89],[38.89,39.04],[39.04,39.62],[39.62,39.79],[39.79,40.3],[40.3,40.44],[40.44,40.58],[40.58,41.08],[41.08,41.2],[41.2,41.58],[41.58,41.93]]},
    {"line":6,"text":"You'd keep it at a cost.","times":[[42.81,43.01],[43.01,43.29],[43.29,43.4],[43.4,43.5],[43.5,43.59],[43.59,44.31]]},
    {"line":6,"text":"You'd stick to it even if it cost you something and nobody was watching.","times":[[44.81,44.96],[44.96,45.23],[45.23,45.38],[45.38,45.55],[45.55,45.85],[45.85,45.95],[45.95,46.06],[46.06,46.32],[46.32,46.43],[46.43,47.02],[47.02,47.18],[47.18,47.66],[47.66,47.83],[47.83,48.39]]},
  ] },
  gl: { src: "journey/clips/gl.mp3", seconds: 17.99, parts: [
    {"line":0,"text":"Today we’re working on your career goals for the next three months.","times":[[0.36,0.71],[0.71,0.89],[0.89,1.23],[1.23,1.33],[1.33,1.49],[1.49,1.84],[1.84,2.24],[2.24,2.35],[2.35,2.44],[2.44,2.74],[2.74,2.96],[2.96,3.48]]},
    {"line":0,"text":"Your goals are the smaller steps that connect you to your why","times":[[3.99,4.16],[4.16,4.59],[4.59,4.68],[4.68,4.8],[4.8,5.21],[5.21,5.64],[5.64,5.76],[5.76,6.14],[6.14,6.26],[6.26,6.39],[6.39,6.59],[6.59,7.04]],"own":true},
    {"line":1,"text":"Not your whole life plan.","times":[[10.32,10.57],[10.57,10.77],[10.77,11.02],[11.02,11.32],[11.32,11.94]]},
    {"line":1,"text":"Just what you’d like to be different with work, study or skills","times":[[12.45,12.69],[12.69,12.85],[12.85,12.99],[12.99,13.17],[13.17,13.26],[13.26,13.37],[13.37,13.74],[13.74,13.9],[13.9,14.3],[14.4,14.8],[14.8,14.95],[14.95,15.59]],"own":true,"then":"by around"},
  ] },
  st: { src: "journey/clips/st.mp3", seconds: 16.21, parts: [
    {"line":0,"text":"This part is about what you’re good at.","times":[[0.4,0.6],[0.6,0.98],[0.98,1.13],[1.13,1.48],[1.48,1.68],[1.68,1.83],[1.83,2.09],[2.09,2.52]]},
    {"line":0,"text":"There are two sides to it.","times":[[3.03,3.18],[3.18,3.32],[3.32,3.59],[3.59,4.01],[4.01,4.17],[4.17,4.58]]},
    {"line":1,"text":"Skills are the doing: things you’ve learned to do, like customer service or using a till.","times":[[5.45,5.85],[5.85,5.93],[5.93,6.02],[6.02,6.72],[6.83,7.12],[7.12,7.27],[7.27,7.48],[7.48,7.6],[7.6,7.9],[7.93,8.15],[8.15,8.63],[8.63,9.13],[9.13,9.27],[9.27,9.57],[9.57,9.67],[9.67,10.1]]},
    {"line":1,"text":"Strengths are the being: who you are when you’re at your best, like staying calm or being curious.","times":[[10.62,11.03],[11.03,11.1],[11.1,11.19],[11.19,11.94],[12.04,12.19],[12.19,12.32],[12.32,12.44],[12.44,12.59],[12.59,12.79],[12.79,12.92],[12.92,13.12],[13.12,13.52],[13.55,13.77],[13.77,14.18],[14.18,14.59],[14.59,14.72],[14.72,14.99],[14.99,15.71]]},
  ] },
  sb: { src: "journey/clips/sb.mp3", seconds: 10.68, parts: [
    {"line":0,"text":"Now the being part.","times":[[0.44,0.66],[0.66,0.76],[0.76,1.09],[1.09,1.78]]},
    {"line":0,"text":"In Eluvo, your strengths are the 8 C’s.","times":[[2.29,2.39],[2.39,2.89],[2.96,3.11],[3.11,3.64],[3.64,3.72],[3.72,3.86],[3.86,4.12],[4.12,4.73]]},
    {"line":0,"text":"Six quick moments will show which ones you lean on.","times":[[5.25,5.52],[5.52,5.8],[5.8,6.22],[6.22,6.42],[6.42,6.8],[6.8,7],[7,7.24],[7.24,7.35],[7.35,7.57],[7.57,7.95]]},
    {"line":0,"text":"Pick what you’d usually do.","times":[[8.47,8.74],[8.74,8.97],[8.97,9.19],[9.19,9.64],[9.64,10.18]]},
  ] },
  sx: { src: "journey/clips/sx.mp3", seconds: 27.23, parts: [
    {"line":0,"text":"When something matters, like applying for a job, more than one voice speaks up inside.","times":[[0.37,0.52],[0.52,0.94],[0.94,1.42],[1.45,1.63],[1.63,2.04],[2.04,2.15],[2.15,2.22],[2.22,2.84],[2.97,3.13],[3.13,3.27],[3.27,3.49],[3.49,3.82],[3.82,4.18],[4.18,4.33],[4.33,5.09]]},
    {"line":0,"text":"One says think about it more.","times":[[5.62,5.85],[5.85,6.19],[6.19,6.45],[6.45,6.77],[6.77,6.89],[6.89,7.4]]},
    {"line":0,"text":"Another says you won’t get it.","times":[[7.93,8.28],[8.28,8.58],[8.58,8.7],[8.7,8.93],[8.93,9.19],[9.19,9.58]]},
    {"line":0,"text":"Another says do it later.","times":[[10.11,10.49],[10.49,10.81],[10.81,10.94],[10.94,11.06],[11.06,11.74]]},
    {"line":1,"text":"These voices aren’t your enemies, and they aren’t flaws.","times":[[12.57,12.82],[12.82,13.32],[13.32,13.51],[13.51,13.64],[13.64,14.22],[14.29,14.41],[14.41,14.54],[14.54,14.81],[14.81,15.46]]},
    {"line":1,"text":"Each one formed to protect you.","times":[[15.99,16.29],[16.29,16.55],[16.55,16.94],[16.94,17.04],[17.04,17.46],[17.46,17.86]]},
    {"line":1,"text":"They just sometimes work too hard.","times":[[18.36,18.51],[18.51,18.73],[18.73,19.31],[19.31,19.58],[19.58,19.78],[19.78,20.36]]},
    {"line":1,"text":"Underneath them, everyone also has a calm, steady side that can lead.","times":[[20.82,21.32],[21.32,21.65],[21.75,22.22],[22.22,22.65],[22.65,22.81],[22.81,22.91],[22.91,23.32],[23.37,23.76],[23.76,24.15],[24.15,24.27],[24.27,24.45],[24.45,24.9]]},
    {"line":1,"text":"We call it the Leader.","times":[[25.41,25.54],[25.54,25.81],[25.81,25.94],[25.94,26.04],[26.04,26.73]]},
  ] },
  iv: { src: "journey/clips/iv.mp3", seconds: 10.05, parts: [
    {"line":0,"text":"Interviews are where lots of people feel most nervous.","times":[[0.4,0.97],[0.97,1.1],[1.1,1.3],[1.3,1.57],[1.57,1.65],[1.65,2.04],[2.04,2.33],[2.33,2.6],[2.6,3.24]]},
    {"line":0,"text":"That’s completely normal, and it gets easier with practice.","times":[[3.73,4.01],[4.01,4.56],[4.56,5.11],[5.21,5.32],[5.32,5.41],[5.41,5.67],[5.67,6.07],[6.07,6.23],[6.23,6.98]]},
    {"line":0,"text":"We’ll get you ready one piece at a time.","times":[[7.48,7.63],[7.63,7.83],[7.83,7.96],[7.96,8.28],[8.28,8.51],[8.51,8.82],[8.82,8.92],[8.92,8.98],[8.98,9.55]]},
  ] },
  iw: { src: "journey/clips/iw.mp3", seconds: 7.72, parts: [
    {"line":0,"text":"They’ll often ask why you want this job.","times":[[0.4,0.6],[0.6,0.97],[0.97,1.38],[1.38,1.55],[1.55,1.68],[1.68,1.93],[1.93,2.14],[2.14,2.67]]},
    {"line":0,"text":"A good answer has two parts: why this kind of work, and why this place.","times":[[3.18,3.25],[3.25,3.43],[3.43,3.83],[3.83,4.04],[4.04,4.25],[4.25,5],[5.1,5.28],[5.28,5.48],[5.48,5.66],[5.66,5.75],[5.75,6.1],[6.14,6.25],[6.25,6.45],[6.45,6.65],[6.65,7.22]]},
  ] },
  ir: { src: "journey/clips/ir.mp3", seconds: 11.54, parts: [
    {"line":0,"text":"I’ll ask one question at a time.","times":[[0.4,0.6],[0.6,0.93],[0.93,1.18],[1.18,1.68],[1.68,1.79],[1.79,1.85],[1.85,2.42]]},
    {"line":0,"text":"Answer as if you’re really there.","times":[[2.95,3.48],[3.48,3.65],[3.65,3.8],[3.8,4],[4,4.38],[4.38,4.88]]},
    {"line":0,"text":"After each answer you’ll do a quick self-check.","times":[[5.41,5.71],[5.71,5.94],[5.94,6.34],[6.34,6.49],[6.49,6.62],[6.62,6.69],[6.69,6.94],[6.94,7.79]]},
    {"line":0,"text":"Every practice starts with “Tell me about yourself”.","times":[[8.32,8.62],[8.62,9.04],[9.04,9.47],[9.47,9.72],[9.79,9.96],[9.96,10.08],[10.08,10.36],[10.36,11.04]]},
  ] },
  cf: { src: "journey/clips/cf.mp3", seconds: 25.9, parts: [
    {"line":0,"text":"This is about confidence.","times":[[0.41,0.67],[0.67,0.83],[0.83,1.16],[1.16,2.12]]},
    {"line":0,"text":"Here’s something most people don’t know: confidence isn’t something you either have or you don’t.","times":[[2.62,2.9],[2.9,3.3],[3.3,3.62],[3.62,4],[4,4.25],[4.25,4.82],[4.95,5.55],[5.55,5.82],[5.82,6.2],[6.2,6.32],[6.32,6.62],[6.62,6.9],[6.9,7],[7,7.12],[7.12,7.68]]},
    {"line":0,"text":"It’s already in you, as part of your Leader.","times":[[8.18,8.38],[8.38,8.81],[8.81,8.96],[8.96,9.26],[9.33,9.48],[9.48,9.77],[9.77,9.85],[9.85,10.01],[10.01,10.54]]},
    {"line":0,"text":"Sometimes your voices crowd it out, especially the Doubter, the Comparer and the Alarm Bell.","times":[[11.05,11.56],[11.56,11.68],[11.68,12.13],[12.13,12.36],[12.36,12.48],[12.48,13.08],[13.18,13.75],[13.75,13.85],[13.85,14.38],[14.45,14.55],[14.55,15.13],[15.13,15.24],[15.24,15.35],[15.35,15.73],[15.73,16.13]]},
    {"line":1,"text":"So we’ll do two things.","times":[[17.01,17.19],[17.19,17.34],[17.34,17.55],[17.55,17.79],[17.79,18.5]]},
    {"line":1,"text":"Help those voices settle, and build up proof that you can do the things that feel hard, one small step at a time.","times":[[19.01,19.26],[19.26,19.51],[19.51,19.92],[19.92,20.71],[20.81,20.93],[20.93,21.17],[21.17,21.33],[21.33,21.68],[21.68,21.81],[21.81,21.93],[21.93,22.08],[22.08,22.24],[22.24,22.34],[22.34,22.68],[22.68,22.81],[22.81,23.06],[23.06,23.76],[23.88,24.12],[24.12,24.48],[24.48,24.74],[24.74,24.84],[24.84,24.91],[24.91,25.4]]},
  ] },
  cp: { src: "journey/clips/cp.mp3", seconds: 8.38, parts: [
    {"line":0,"text":"The Doubter is loud, but it’s often wrong.","times":[[0.38,0.48],[0.48,0.88],[0.88,1.03],[1.03,1.46],[1.49,1.62],[1.62,1.76],[1.76,2.11],[2.11,2.61]]},
    {"line":0,"text":"Let’s collect proof that you can do hard things.","times":[[3.14,3.42],[3.42,3.82],[3.82,4.19],[4.19,4.34],[4.34,4.49],[4.49,4.67],[4.67,4.82],[4.82,5.12],[5.12,5.74]]},
    {"line":0,"text":"Proof beats a pep talk.","times":[[6.26,6.58],[6.58,6.87],[6.87,6.93],[6.93,7.18],[7.18,7.88]]},
  ] },
});
