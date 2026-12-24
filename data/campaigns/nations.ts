/**
 * Minor nations: too small for a tank or aircraft industry of their own, so their cities only train
 * these units. Which side a country is on is fixed in each campaign (`nations` in its setup), and
 * nobody changes sides while it is played.
 */
export const minorNations: Readonly<Record<string, readonly string[]>> = {
  finland: ['infantry', 'artillery'],
  hungary: ['infantry', 'artillery'],
  romania: ['infantry', 'artillery'],
  bulgaria: ['infantry', 'artillery'],
  poland: ['infantry', 'artillery'],
  czechoslovakia: ['infantry', 'artillery'],
  yugoslavia: ['infantry', 'artillery'],
  greece: ['infantry', 'artillery'],
  belgium: ['infantry', 'artillery'],
  netherlands: ['infantry', 'artillery'],
  denmark: ['infantry', 'artillery'],
};
