/*
 * The officers on the army cards. They are nobody: common family names of their country, and faces that src/render/portraits.ts
 * makes up. No real officer is meant, and nothing in the rules depends on them.
 */

export type Cap = 'peaked' | 'side' | 'kepi' | 'fur' | 'soft';

export interface Officers {
  readonly names: readonly string[];
  /** The first is worn most often. */
  readonly caps: readonly Cap[];
  /** Skin in the light. */
  readonly skin: string;
  readonly hair: readonly string[];
}

const [fair, tan, olive, brown] = ['#d9ae8c', '#cfa07a', '#c4946c', '#8f6345'];
const [dark, mixed, light] = [['#2b2420', '#3b3029', '#6e6a66'], ['#3f3024', '#5a4330', '#77716a', '#2f2925'], ['#6d5434', '#8a6d44', '#5a4634', '#8a857e']];

const of = (names: string, caps: readonly Cap[] = ['peaked', 'side'], skin = fair, hair: readonly string[] = mixed): Officers =>
  ({ names: names.split(' '), caps, skin, hair });

const officers: Readonly<Record<string, Officers>> = {
  germany: of('Lindner Brandt Kessel Voss Arnold Reuter Hagen Seidel Winter Albers Jansen Kolb Thiele Marten'),
  austria: of('Gruber Huber Steiner Pichler Moser Wagner'),
  ussr: of('Smirnov Orlov Belov Sokolov Morozov Lebedev Zaitsev Komarov Gusev Titov Baranov Frolov Kalinov Sorokin', ['peaked', 'fur', 'side'], fair, light),
  uk: of('Harding Whitmore Ashby Fletcher Pemberton Doyle Marsh Holloway Barrett Langley Crowe Thornton', ['peaked', 'soft'], fair, light),
  allies: of('Harding Miller Whitmore Dupont Ashby Sullivan Fletcher Moreau Carter Langley Barrett Hughes', ['peaked', 'side'], fair, light),
  usa: of('Miller Carter Sullivan Hughes Bennett Walker Reed Coleman Foster Hayes Turner Parker', ['peaked', 'side']),
  france: of('Moreau Dupont Laurent Girard Mercier Fournier Lambert Rousseau Chevalier Garnier', ['kepi'], fair, mixed),
  italy: of('Rossi Ferrari Conti Marino Greco Bruni Galli Moretti Fontana Rinaldi', ['peaked', 'side'], tan, dark),
  japan: of('Tanaka Suzuki Watanabe Kobayashi Nakamura Matsumoto Inoue Kimura Hayashi Shimizu', ['peaked', 'soft'], tan, dark),
  china: of('Wang Li Zhang Liu Chen Yang Zhao Huang Zhou Wu', ['peaked', 'soft'], tan, dark),
  mongolia: of('Bold Dorj Ganbold Batbayar', ['fur', 'peaked'], olive, dark),
  siam: of('Somchai Prasert Sombat Wichai', ['peaked'], olive, dark),
  poland: of('Kowalski Nowak Zielinski Wojcik Kaminski Lis', ['peaked', 'side'], fair, light),
  czechoslovakia: of('Novak Dvorak Svoboda Cerny Prochazka', ['peaked', 'side']),
  slovakia: of('Horvath Kovac Varga Toth', ['side', 'peaked']),
  hungary: of('Nagy Kovacs Szabo Horvath Kiss Molnar', ['side', 'peaked']),
  romania: of('Popescu Ionescu Dumitru Stan Radu', ['peaked', 'side'], tan, dark),
  bulgaria: of('Ivanov Georgiev Dimitrov Petrov Todorov', ['peaked'], tan, dark),
  yugoslavia: of('Jovanovic Petrovic Nikolic Markovic Horvat', ['side', 'peaked'], tan, dark),
  greece: of('Papadakis Nikolaidis Georgiou Vlachos', ['peaked', 'side'], tan, dark),
  albania: of('Hoxhaj Shehu Leka Prifti', ['side'], tan, dark),
  finland: of('Virtanen Korhonen Nieminen Laine Heikkinen Koskinen', ['fur', 'peaked'], fair, light),
  sweden: of('Lindgren Berg Nystrom Holm Sandberg', ['side', 'peaked'], fair, light),
  norway: of('Hansen Berg Larsen Haugen', ['side', 'peaked'], fair, light),
  denmark: of('Jensen Nielsen Holm Lund', ['peaked', 'side'], fair, light),
  netherlands: of('Visser Bakker Mulder Smit', ['kepi', 'peaked'], fair, light),
  belgium: of('Peeters Lambert Claes Dubois', ['kepi', 'side']),
  luxembourg: of('Weber Muller Hoffmann', ['kepi']),
  estonia: of('Tamm Saar Kask Sepp', ['peaked'], fair, light),
  latvia: of('Berzins Kalnins Ozols Liepa', ['peaked'], fair, light),
  lithuania: of('Kazlauskas Petrauskas Balsys', ['peaked'], fair, light),
  switzerland: of('Meier Keller Baumann Frei', ['kepi', 'side']),
  spain: of('Garcia Lopez Navarro Ortega Vega', ['side', 'peaked'], tan, dark),
  portugal: of('Silva Costa Pereira Santos', ['peaked'], tan, dark),
  turkey: of('Yilmaz Demir Kaya Aydin', ['peaked'], tan, dark),
  persia: of('Karimi Hosseini Rahimi Moradi', ['kepi'], olive, dark),
  ethiopia: of('Tesfaye Bekele Haile Desta', ['peaked', 'soft'], brown, dark),
  brazil: of('Silva Oliveira Souza Barbosa', ['peaked', 'side'], olive, dark),
  mexico: of('Hernandez Ramirez Torres Flores', ['peaked'], olive, dark),
};

/** The same officers for the same army, every time. */
export function officerOf(side: string, number: number): { readonly name: string; readonly look: Officers } {
  const look = officers[side] ?? officers.allies!;
  return { name: look.names[(number * 5 + side.length) % look.names.length]!, look };
}

/** Countries that have officers of their own here. A test asks for all that can be played. */
export const hasOfficers = (side: string): boolean => Object.hasOwn(officers, side);
