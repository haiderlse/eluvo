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
});
