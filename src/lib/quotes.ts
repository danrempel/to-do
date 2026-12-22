/**
 * The daily quote in My Day. Every line here was checked word for word against a published source
 * (Wikiquote, or several independent sources for the Expedition 33 mottos and Goku's line):
 * don't add one from memory. Keep them short and say who said them.
 */
export interface Quote {
  text: string;
  who: string;
  from: string;
}

export const QUOTES: readonly Quote[] = [
  { text: 'Now is the time to shape your stories! Your fate is in your hands!', who: 'Auron', from: 'Final Fantasy X' },
  { text: "Don't look to others for knowledge. This is your story.", who: 'Auron', from: 'Final Fantasy X' },
  { text: 'No matter how dark the night, morning always comes, and our journey begins anew.', who: 'Lulu', from: 'Final Fantasy X' },
  { text: 'I want my journey to be full of laughter.', who: 'Yuna', from: 'Final Fantasy X' },
  { text: "This is my story. It'll go the way I want it...or I'll end it here!", who: 'Tidus', from: 'Final Fantasy X' },
  {
    text: 'Anyone may claim that he will act in the direst times, yet only a brave man acts in times great and small.',
    who: 'Cloud',
    from: 'Final Fantasy VII',
  },
  { text: 'You gotta do it then. You gotta live true to yourself.', who: 'Yuffie', from: 'Final Fantasy VII' },
  {
    text: "As long as I'm with you... As long as you're by my side... I won't give up even if I'm scared.",
    who: 'Tifa',
    from: 'Final Fantasy VII',
  },
  { text: "I know I have a stuffed animal body, but I'll work really hard!", who: 'Cait Sith', from: 'Final Fantasy VII' },
  { text: "You don't need a reason to help people.", who: 'Zidane', from: 'Final Fantasy IX' },
  { text: "What's important is being true to oneself.", who: 'Zidane', from: 'Final Fantasy IX' },
  { text: 'Through our memories, future generations will see that we can overcome any fear!', who: 'Zidane', from: 'Final Fantasy IX' },
  { text: "We may be weak, but that's what makes us work together and help one another!", who: 'Garnet', from: 'Final Fantasy IX' },
  { text: 'A true man never gives up in a fight!', who: 'Steiner', from: 'Final Fantasy IX' },
  { text: "Attaining one's dream requires a stern will and unfailing determination.", who: 'Nyx Avatar', from: 'Persona 3' },
  { text: 'Only courage in the face of doubt can lead one to the answer.', who: 'Nyx Avatar', from: 'Persona 3' },
  { text: "It requires great courage to look at oneself honestly and forge one's own path.", who: 'Nyx Avatar', from: 'Persona 3' },
  { text: 'In the face of disaster lies opportunity for renewal.', who: 'Nyx Avatar', from: 'Persona 3' },
  { text: "One of life's greatest blessings is the freedom to pursue one's goal.", who: 'Nyx Avatar', from: 'Persona 3' },
  { text: 'We have promised to never lose hope, no matter what tomorrow may bring!', who: 'Mitsuru', from: 'Persona 3' },
  {
    text: "Not a single thing in this world isn't in the process of becoming something else. Likewise you.",
    who: 'Skye',
    from: 'Cyberpunk 2077',
  },
  {
    text: "You've never backed down from anything in your life, even when you maybe should've.",
    who: 'Skye',
    from: 'Cyberpunk 2077',
  },
  { text: 'Never look back.', who: 'Skye', from: 'Cyberpunk 2077' },
  { text: 'For those who come after.', who: 'Expedition motto', from: 'Clair Obscur: Expedition 33' },
  { text: 'When one falls, we continue.', who: 'Expedition motto', from: 'Clair Obscur: Expedition 33' },
  { text: 'Power comes in response to a need, not a desire.', who: 'Goku', from: 'Dragon Ball Z' },
];

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}

/** A step through the list that visits every quote once per cycle and jumps around (series don't bunch up). */
function stepFor(n: number): number {
  let step = Math.max(1, Math.round(n * 0.618));
  while (n > 1 && gcd(step, n) !== 1) step++;
  return step;
}

/**
 * The quote for a local date (YYYY-MM-DD). It depends only on the date, so every device shows the same
 * one, it changes at midnight, and no two days in a row repeat.
 */
export function quoteFor(date: string, quotes: readonly Quote[] = QUOTES): Quote {
  const [y, m, d] = date.split('-').map(Number);
  const day = Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
  const n = quotes.length;
  const i = (((day * stepFor(n)) % n) + n) % n;
  return quotes[i];
}

/** A web search for the quote, by its exact words and where it's from. */
export function quoteSearchUrl(q: Quote): string {
  return `https://www.google.com/search?q=${encodeURIComponent(`"${q.text}" ${q.who} ${q.from}`)}`;
}
