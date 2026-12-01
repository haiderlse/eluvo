// The opening clips: where each sound file is and when each word in it is said (journey/clip.mjs).
// Written by tools/clips/make.mjs from her lines: do not change by hand. Record again when a line it says changes.
const frozen = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(frozen); Object.freeze(o); } return o; };

export const CLIPS = frozen({
  pp: { src: "journey/clips/pp.mp3", seconds: 17.87, parts: [
    {"line":0,"text":"Today we’re working on your purpose: why you want to work right now.","times":[[0.37,0.74],[0.74,0.89],[0.89,1.23],[1.23,1.33],[1.33,1.44],[1.44,2.32],[2.46,2.69],[2.69,2.79],[2.79,2.96],[2.96,3.04],[3.04,3.29],[3.29,3.54],[3.54,3.95]]},
    {"line":0,"text":"It comes first, because your why is what keeps you going when things get hard.","times":[[4.4,4.52],[4.52,4.87],[4.87,5.52],[5.62,5.97],[5.97,6.16],[6.16,6.44],[6.44,6.59],[6.59,6.77],[6.77,7.03],[7.03,7.12],[7.12,7.46],[7.46,7.62],[7.62,7.89],[7.89,8.07],[8.07,8.59]]},
    {"line":1,"text":"Lots of people your age don’t know theirs yet, and that’s completely normal.","times":[[9.47,9.75],[9.75,9.84],[9.84,10.17],[10.17,10.35],[10.35,10.75],[10.75,10.95],[10.95,11.12],[11.12,11.42],[11.42,11.99],[12.09,12.2],[12.2,12.47],[12.47,13.07],[13.07,13.56]]},
    {"line":1,"text":"Four short questions, then we’ll put it into one sentence.","times":[[14.09,14.35],[14.35,14.64],[14.64,15.54],[15.64,15.78],[15.78,15.89],[15.89,16.08],[16.08,16.15],[16.15,16.4],[16.4,16.68],[16.68,17.37]]},
  ] },
  vl: { src: "journey/clips/vl.mp3", seconds: 50.18, parts: [
    {"line":0,"text":"Your values are the things you believe are important in how you live and work.","times":[[0.36,0.48],[0.48,1.29],[1.29,1.43],[1.43,1.58],[1.58,1.91],[1.91,2.01],[2.01,2.51],[2.51,2.63],[2.63,3.46],[3.46,3.63],[3.63,3.87],[3.87,4.07],[4.07,4.38],[4.38,4.51],[4.51,4.94]]},
    {"line":0,"text":"When what you do matches them, life usually feels right.","times":[[5.4,5.52],[5.52,5.67],[5.67,5.82],[5.82,6],[6,6.47],[6.47,6.95],[7.11,7.51],[7.51,7.95],[7.95,8.27],[8.27,8.76]]},
    {"line":1,"text":"One important thing.","times":[[9.64,9.87],[9.87,10.42],[10.42,10.9]]},
    {"line":1,"text":"We’re looking for the values you have right now, the ones already steering your choices.","times":[[11.37,11.55],[11.55,11.87],[11.87,11.98],[11.98,12.07],[12.07,12.57],[12.57,12.66],[12.66,12.8],[12.8,13.05],[13.05,13.62],[13.75,13.85],[13.85,14.15],[14.15,14.53],[14.53,14.93],[14.93,15.05],[15.05,15.77]]},
    {"line":1,"text":"Not the ones you’d like to have one day, and not the ones other people think you should have.","times":[[16.27,16.5],[16.5,16.6],[16.6,16.95],[16.95,17.15],[17.15,17.37],[17.37,17.47],[17.47,17.74],[17.74,18],[18,18.62],[18.79,18.92],[18.92,19.11],[19.11,19.2],[19.2,19.5],[19.5,19.8],[19.8,20.19],[20.19,20.42],[20.42,20.55],[20.55,20.7],[20.7,21.19]]},
    {"line":2,"text":"There’s no good or bad set of values, and you can’t get this wrong.","times":[[22.01,22.25],[22.25,22.52],[22.52,22.91],[22.91,23.06],[23.06,23.39],[23.39,23.52],[23.52,23.61],[23.61,24.49],[24.59,24.7],[24.7,24.81],[24.81,25.09],[25.09,25.26],[25.26,25.46],[25.46,25.91]]},
    {"line":3,"text":"Three tests for a value that’s really yours","times":[[26.75,26.97],[26.97,27.42],[27.42,27.53],[27.53,27.6],[27.6,28],[28,28.25],[28.25,28.52],[28.52,29.11]]},
    {"line":4,"text":"You already live it.","times":[[29.97,30.14],[30.14,30.52],[30.52,30.78],[30.78,31.1]]},
    {"line":4,"text":"You act on it now, at least some of the time.","times":[[31.6,31.8],[31.8,32.09],[32.09,32.22],[32.22,32.33],[32.33,32.78],[32.92,33.05],[33.05,33.28],[33.28,33.42],[33.42,33.49],[33.49,33.58],[33.58,34.15]]},
    {"line":4,"text":"Look at where your time and energy really go.","times":[[34.63,34.83],[34.83,34.92],[34.92,35.06],[35.06,35.22],[35.22,35.66],[35.66,35.78],[35.78,36.27],[36.27,36.58],[36.58,36.99]]},
    {"line":5,"text":"It hurts when it's missing.","times":[[37.82,37.94],[37.94,38.25],[38.25,38.38],[38.38,38.54],[38.54,39.15]]},
    {"line":5,"text":"You get upset or uneasy when it's ignored or stepped on.","times":[[39.62,39.72],[39.72,39.85],[39.85,40.4],[40.4,40.57],[40.57,41.34],[41.34,41.48],[41.48,41.62],[41.62,42.17],[42.17,42.29],[42.29,42.62],[42.62,43.01]]},
    {"line":6,"text":"You'd keep it at a cost.","times":[[43.87,44.09],[44.09,44.37],[44.37,44.47],[44.47,44.55],[44.55,44.62],[44.62,45.26]]},
    {"line":6,"text":"You'd stick to it even if it cost you something and nobody was watching.","times":[[45.73,45.91],[45.91,46.18],[46.18,46.33],[46.33,46.52],[46.52,46.83],[46.83,46.94],[46.94,47.03],[47.03,47.37],[47.37,47.48],[47.48,48.34],[48.34,48.53],[48.53,48.87],[48.87,49.03],[49.03,49.68]]},
  ] },
  gl: { src: "journey/clips/gl.mp3", seconds: 18.48, parts: [
    {"line":0,"text":"Today we’re working on your career goals for the next three months.","times":[[0.37,0.79],[0.79,0.94],[0.94,1.28],[1.28,1.38],[1.38,1.52],[1.52,1.89],[1.89,2.58],[2.58,2.7],[2.7,2.79],[2.79,3.09],[3.09,3.32],[3.32,3.8]]},
    {"line":0,"text":"Your goals are the smaller steps that connect you to your why","times":[[4.28,4.45],[4.45,4.9],[4.9,4.99],[4.99,5.13],[5.13,5.58],[5.58,6.19],[6.19,6.35],[6.35,6.73],[6.73,6.88],[6.88,6.98],[6.98,7.15],[7.15,7.58]],"own":true},
    {"line":1,"text":"Not your whole life plan.","times":[[10.85,11.06],[11.06,11.17],[11.17,11.42],[11.42,11.7],[11.7,12.23]]},
    {"line":1,"text":"Just what you’d like to be different with work, study or skills","times":[[12.74,12.97],[12.97,13.11],[13.11,13.22],[13.22,13.41],[13.41,13.5],[13.5,13.64],[13.64,14],[14,14.16],[14.16,14.66],[14.8,15.25],[15.25,15.42],[15.42,16.08]],"own":true},
  ] },
});
