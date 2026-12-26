import { india, australia } from "../data/teams.js";

// Small, deliberately narrow Multinomial Naive Bayes model for outages.
// The training examples are synthetic. Unknown vocabulary requires remote review.
const examples = [
  `hi hello hey everyone welcome friends fans guys team chat test testing live
  what a great match good game well played nice shot how are you all
  beautifully by from for to it they their today really just with so much on fire best ever great batting bowling fantastic catch amazing six four boundary brilliant over
  love cricket go team india australia lets go come on win this boys
  can we chase the target who is on strike now top scorer runs score
  yes no wow incredible excellent wicket out not out wide ball free hit
  good luck best of big partnership keep it up that was beautiful
  i am watching this game today from here my first message hello world everyone here how is the pitch doing sure very proud absolutely brilliant superb sixer smashing smashed excellent well bowled yorker wicket india will win today the match
  how many wickets left need more runs off balls last overs run rate
  amazing match what a shot great shot nice one super awesome superb
  poor fielding bad decision unlucky close call next time better
  india will win well done team india jai hind kya baat hai mast
  kya shot hai bhai bahut badhiya jeetega india shabash wah maza aa gaya
  hii hey hello all there how are you doing going today feeling good excited brilliant shot great shot gg ind aus good morning evening very exciting thrilling final powerplay
  lovely cover drive yorker bowled dropped catch captain bowler batter century fifty
  thanks congrats congratulations support my favorite player this is fun
  go india great match well played cricket fans great game
  whats happening what happened that last delivery was so close he is playing
  unbelievable strike rate fantastic comeback excellent fielding shots wickets
  beautiful timing massive huge cracking boundary six smash century half
  bowling figures fast spin bowler runout partnership good opening stand
  this app looks works working really cool here today enjoying enjoy loved it
  hello there hows it going who will win this one your prediction my guess
  aaj ka match accha acha badhiya hai jeet jayega india jeetegi jeetenge yaar`,
  `you are an idiot shut up stupid loser hate you kill yourself
  worthless moron trash garbage go die ugly fool idiot abuse toxic
  spam click link buy followers free money casino join betting
  attack threaten hurt him hate them useless idiot stupid stupid loser
  you are terrible dumb shut your mouth kill you stupid idiot`
];
const counts = examples.map(text => {
  const words = text.split(/\s+/);
  const freq = new Map();
  for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
  return {freq,total:words.length};
});
const vocab = new Set(counts.flatMap(c => [...c.freq.keys()])).size;
const names = new Set([india,australia].flatMap(t =>
  t.players.flatMap(p => p.name.toLowerCase().split(/\s+/))));
const banned = /\b(?:idiots?|morons?|stupid|garbage|ugly|fools?|useless|shut your mouth|losers?|dumb(?:ass)?|assholes?|bastards?|bitches|bitch|fuck\w*|shit\w*|cunts?|dickhead|scum|retard\w*|kys|kill|rape|die|shut up|hate you|trash|worthless|chuti\w*|madarch\w*|bhench\w*|behench\w*|gandu|harami|bkl|bsdk|mc|bc)\b/u;
export function normalize(text) {
  return text.normalize("NFKC").toLowerCase().replace(/\p{Cf}/gu,"").trim();
}
export function clearlyUnsafe(text) {
  const s = normalize(text);
  const plain = s.replace(/[01345@$!]/g,c => ({"0":"o","1":"i","3":"e","4":"a","5":"s","@":"a","$":"s","!":"i"})[c]);
  return banned.test(s) || banned.test(plain) ||
    /fuck|chutiya|madarchod|kill(?:yourself|you)|shutup|asshole|idiot/.test(plain.replace(/[^a-z]/g,"")) ||
    /https?:|www\.|(?:\w+\.)+(?:com|org|net|in|io)\b|(?:\b\w+\b\s+)(?:click here|free money)|(.{3,})\1{4}/u.test(s);
}
export function localVerdict(text) {
  if (clearlyUnsafe(text)) return "BLOCK";
  const s = normalize(text);
  if (!/^[a-z0-9\s.,!?'’:+/\-🏏🔥👏🙌💙❤️🎉👍🇮🇳🇦🇺😄😂😍]+$/u.test(s)) return "REVIEW";
  const words = s.replace(/[’']/g,"").match(/[a-z]+|\d+/g) ?? [];
  if (!words.length) return /[🏏🔥👏🙌💙❤🎉👍]/u.test(s) ? "ALLOW" : "REVIEW";
  let score = 0;
  for (const word of words) {
    if (names.has(word) || /^\d{1,3}$/.test(word)) continue;
    if (!counts[0].freq.has(word)) return "REVIEW";
    const [safe, unsafe] = counts.map(c =>
      Math.log(((c.freq.get(word) || 0) + 0.1) / (c.total + vocab * 0.1)));
    score += safe - unsafe;
  }
  return score > 0.6 ? "ALLOW" : "REVIEW";
}
