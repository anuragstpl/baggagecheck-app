// What travellers say. Picked by each traveller's seed, so a day plays the same each time.
const pick = (a: string[], seed: number) => a[Math.abs(seed) % a.length];

export const hello = [
  "Morning! Busy today?", "Hi! Here you go.", "Hello! First time flying alone.", "Hi there. Am I in the right line?",
  "Good morning, officer.", "Hey! Love your desk plant.", "Here's everything, I think.", "Hello! My gate closes soon.",
  "Hi! Do I need to take my shoes off?", "Morning. Coffee hasn't kicked in yet.", "Hello! Off on holiday!",
  "Hi. My grandma packed my bag.", "Is this where I show my passport?", "Hey! Long line, huh?", "Hello, hello!",
  "Hi. Going home at last.", "Morning! I packed really carefully.", "Hi! Is it always this cold in here?",
];

export const cleared = [
  "Thank you! Have a great day!", "Great, thanks!", "Cheers!", "Thanks, officer!", "Wonderful. Off I go!",
  "Thank you so much!", "Have a lovely shift!", "Yes! I'll make my flight.", "Bye now!",
];

export const caught: Record<string, string[]> = {
  knife: ["Oh! I forgot that was in there.", "It's just for apples, honestly."],
  scissors: ["My craft scissors! Fine, fine.", "Oops. Those are my good scissors."],
  big_bottle: ["But I'm thirsty!", "I'll drink it now? No? Okay."],
  perfume: ["That was a present!", "But it smells so nice..."],
  lighter: ["Right, sorry. Old habit.", "Oops. Forgot about that."],
  aerosol: ["My hairspray! My poor hair.", "Ah. The spray. Sorry."],
  fireworks: ["It's for a party! A small party.", "Okay, okay. No fireworks."],
  hammer: ["I'm a carpenter, you know.", "You never know when you need a hammer."],
  wrench: ["It's my lucky wrench!", "Fair enough."],
  crab: ["That's Gerald! He's very calm.", "He was going to see the sea!"],
  snow_globe: ["But it's from Paris!", "It's only a little bit of water..."],
  durian: ["But it's the king of fruits!", "Smells fine to me."],
};

export const wrongFlag: Record<string, string[]> = {
  default: ["That's... totally normal?", "Why did you take that?", "Seriously? That's allowed.", "Hey! I need that!"],
  teddy: ["That's Mr Buttons! Give him back!", "Hey! He's harmless!"],
  banana: ["It's a banana.", "A banana. Really."],
  power_bank: ["Power banks are fine in cabin bags!", "I need that for my phone!"],
  laptop: ["That's my work laptop!", "Careful with that!"],
  small_bottle: ["That's under 100 ml!", "It's a tiny bottle!"],
  spoon: ["It's a spoon.", "I like to bring my own spoon."],
  durian: ["Durians are fine today!", "It's not banned today!"],
  snow_globe: ["Snow globes are allowed today!", "But it's allowed!"],
};

export const refusedRight = [
  "Oh no... I'll sort it out.", "Really? Okay, I'll go to the desk.", "Hmm. I'll call the airline.", "Ugh. Fine.",
  "But my holiday!", "Okay, okay. I'll fix it.",
];

export const refusedWrong = [
  "What? Everything's in order!", "Excuse me? Check again!", "I'll miss my flight!", "This is ridiculous!",
  "I want to see your supervisor!",
];

export const letThrough = ["See you!", "Thanks! Bye!", "Lucky me!"];

export function line(list: string[], seed: number): string {
  return pick(list, seed);
}
export function caughtLine(kind: string, seed: number): string {
  return pick(caught[kind] ?? ["Sorry about that."], seed);
}
export function wrongLine(kind: string, seed: number): string {
  return pick(wrongFlag[kind] ?? wrongFlag.default, seed);
}
