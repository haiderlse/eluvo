// Her Roadmap lists, copied whole from the trial (version 1794966428-ef0b, lines 970 to 983, 1158 and 1177, and the
// fit check and checklist inside 1198 to 1208). Her wording: change nothing here without an entry in
// journey/wording-changes.json.
const frozen = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(frozen); Object.freeze(o); } return o; };

export const INDUSTRIES = frozen({
  'Hospitality and food': ['Barista', 'Kitchen hand', 'Front of house', 'Bar staff'],
  'Retail and customer service': ['Retail assistant', 'Checkout operator', 'Customer service'],
  'Health, aged care and disability support': ['Support worker', 'Aged care assistant', 'Ward assistant'],
  'Early childhood and education': ['Educator', 'OSHC assistant', 'Teacher’s aide'],
  'Construction, trades and labouring': ['Labourer', 'Trades assistant', 'Traffic controller', 'Apprentice'],
  'Warehousing, logistics and driving': ['Picker and packer', 'Forklift operator', 'Delivery driver'],
  'Office and administration': ['Admin assistant', 'Receptionist', 'Data entry'],
  'Animal care, outdoor and land work': ['Pet care', 'Kennel hand', 'Gardener', 'Land management'],
  'Creative, media and events': ['Event crew', 'Media assistant', 'Stage crew'],
  'Technology and IT': ['IT support', 'Help desk', 'Junior developer'],
});
export const C_PLAIN = frozen({ Calm: ['Stays calm in busy situations', 'Patient and steady'], Curiosity: ['Eager to learn', 'Asks good questions'], Clarity: ['Well organised', 'Good at prioritising'], Compassion: ['Kind and understanding', 'Supportive of others'], Confidence: ['Confident with customers', 'Takes initiative'], Courage: ['Open to new challenges', 'Speaks up when needed'], Creativity: ['Finds new ways to do things', 'Creative thinker'], Connectedness: ['Works well in a team', 'Builds good relationships'] });
export const V_PLAIN = frozen({ Reliability: 'Reliable and punctual', Honesty: 'Honest and trustworthy', 'Hard work': 'Hardworking', Carefulness: 'Strong commitment to safety', Safety: 'Strong commitment to safety', Kindness: 'Kind and respectful', Respect: 'Respectful of others', Teamwork: 'Works well in a team' });
export const TIME_RANGE = frozen({ '1 to 2 hours': ['1 to 2', '1 to 2'], '3 to 5 hours': ['2 to 3', '2 to 3'], '6 to 10 hours': ['3 to 5', '4 to 6'], 'More': ['5 or more', '6 to 10'] });
export const STATUSES = frozen(['Saved', 'Applied', 'Heard back', 'Interview', 'Offer', 'Not this time']);
export const FIT = frozen(['Fits my values', 'Uses my strengths', 'I can get there']);
export const CHECKLIST = frozen(['Find three things the ad asks for', 'Match an SER example to each', 'Change the first line of your cover letter', 'Check the employer’s name is right']);
