/**
 * The countries and colonies on the maps of OpenHistoricalMap, each with a short name and all the names it goes by on the four
 * days. A border between two of them is a border between regions, on whichever day it was there. Those of a line that
 * starts with a plus have no region of their own, and count as a part of the line's first one.
 */
const list = `
germany German Reich
poland Poland
+ danzig Free City of Danzig
czechoslovakia Czechoslovakia
slovakia Slovak Republic
austria Austria
hungary Kingdom of Hungary
romania Kingdom of Romania
bulgaria Tsardom of Bulgaria
yugoslavia Kingdom of Yugoslavia
serbia Territory of the Military Commander in Serbia
croatia Independent State of Croatia
albania Albanian Kingdom|Italian protectorate of Albania
greece Greece
italy Italy
+ sanmarino San Marino
+ vatican Vatican City
france French Republic|French State
+ monaco Monaco
+ andorra Andorra
belgium Belgium
north Military Administration in Belgium and Northern France
luxembourg Luxembourg
netherlands Kingdom of the Netherlands
switzerland Switzerland
+ liechtenstein Liechtenstein
denmark Denmark
iceland Kingdom of Iceland
norway Norway
sweden Sweden
finland Finland
estonia Estonia
latvia Latvia
lithuania Lithuania
ussr Soviet Union
+ tuva Tuvan People's Republic
uk United Kingdom
+ man Isle of Man
+ jersey Jersey
+ guernsey Guernsey
ireland Irish Free State|Ireland
gibraltar Gibraltar
malta Crown Colony of Malta
spain Spain
portugal Portugal
turkey Turkey
persia Iran
syria Syrian Republic
+ lebanon Lebanese Republic
+ alawites Alawite State
+ druze Jabal al-Druze
+ hatay Hatay State
palestine Palestine Mandate
+ transjordan Emirate of Transjordan
iraq Hashemite Kingdom of Iraq
+ kuwait Protectorate of Kuwait
aden Aden Protectorate
+ adencolony Aden Colony
egypt Kingdom of Egypt
libya Italian Libya
tunisia French protectorate of Tunisia
morocco French protectorate in Morocco
tangier Tangier International Zone
sudan Anglo-Egyptian Sudan
ethiopia Ethiopian Empire
eritrea Italian Eritrea
somalia Italian Somaliland
eastafrica Italian East Africa
somaliland British Somaliland|British Military Administration of Somaliland
djibouti French Somaliland
kenya Protectorate of Kenya
+ kenyacolony British Kenya
+ uganda Protectorate of Uganda
tanganyika Tanganyika Territory
+ zanzibar Zanzibar Protectorate
northrhodesia Northern Rhodesia
+ nyasaland Nyasaland Protectorate
southrhodesia Southern Rhodesia
+ bechuanaland Bechuanaland Protectorate
southafrica Union of South Africa
+ basutoland Colony of Basutoland
+ swaziland Swaziland Protectorate
mozambique Colony of Mozambique
angola Portuguese Angola
+ cabinda Protectorate of the Portuguese Congo
congo Belgian Congo
+ ruanda Ruanda-Urundi
equatorial French Equatorial Africa
+ cameroun French Cameroon
westafrica French West Africa
+ sine Kingdom of Sine
nigeria Colony and Protectorate of Nigeria
+ cameroons British Cameroons
goldcoast Gold Coast Colony
+ ashanti Ashanti Colony
+ northern Northern Territories
+ togoland British Togoland
sierraleone Sierra Leone Protectorate
liberia Liberia
gambia Gambia Colony and Protectorate
guinea Portuguese Guinea
madagascar Colony of Madagascar and Dependencies
mongolia Mongolian People's Republic
china China
+ kwangchowan Kwangchowan
+ liugong British Leased Liugong Island
+ tianjin British concession in Tianjin
tibet Tibet
manchuria Manchukuo
japan Empire of Japan
hongkong British Hong Kong
macau Portuguese Macau
indochina Indochinese Union|Indochinese Federation
siam Siam|Thailand
india British Raj
+ frenchindia French Settlements in India
+ goa Portuguese India
burma British Burma
ceylon British Ceylon
malaya Federated Malay States
+ johore Johore Protectorate
+ kelantan Kelantan Protectorate
+ trengganu Trengganu Protectorate
+ kedah Kedah Protectorate
+ perlis Perlis Protectorate
+ straits Colony of the Straits Settlement
sarawak British Protectorate of Sarawak
+ brunei British Protectorate of Brunei
+ northborneo North Borneo
indies Dutch East Indies
timor Portuguese Timor
philippines Commonwealth of the Philippines
australia Australia
newzealand Dominion of New Zealand
newcaledonia New Caledonia
hebrides New Hebrides / Nouvelles-Hébrides
solomons British Solomon Islands Protectorate
fiji Colony of Fiji
canada Canada
newfoundland Commission Government of Newfoundland|Dominion of Newfoundland
usa United States
mexico Mexico
cuba Cuba
jamaica Colony of Jamaica
bahamas Colony of the Bahamas
trinidad Trinidad and Tobago Colony
bermuda Colony of Bermuda
panama Panama
brazil Brazil
guatemala Guatemala
honduras Honduras
salvador El Salvador
nicaragua Nicaragua
costarica Costa Rica
belize British Honduras Colony
haiti Haiti
dominicana Dominican Republic
venezuela United States of Venezuela
colombia Colombia
ecuador Ecuador
peru Peru
bolivia Bolivia
chile Chile
argentina Argentina
paraguay Paraguay
uruguay Uruguay
britishguiana British Guiana
frenchguiana Colony of French Guiana
afghanistan Kingdom of Afghanistan
nepal Nepal
bhutan Bhutan
arabia Saudi Arabia
yemen Kingdom of Yemen
oman Sultanate of Muscat and Oman
trucial Trucial States
+ qatar Protectorate of Qatar
+ bahrain Protectorate of Bahrain
`;

interface Country {
  readonly id: string;
  /** Where it counts as a part of another one. */
  readonly partOf: string;
}

/** From a name on OpenHistoricalMap to the country. */
export const countries: ReadonlyMap<string, Country> = (() => {
  const found = new Map<string, Country>();
  let first = '';
  for (const line of list.trim().split('\n')) {
    const [, plus, id, names] = /^(\+ )?(\w+) (.*)$/.exec(line)!;
    if (!plus) first = id!;
    for (const name of names!.split('|')) found.set(name, { id: id!, partOf: first });
  }
  return found;
})();

/**
 * Occupied in June 1941, but still a country of its own: its borders from before the war stay borders, and those that the
 * occupiers drew do not count, except where they took land for good.
 */
export const occupied: Readonly<Record<string, readonly string[]>> = {
  france: ['germany'], belgium: [], netherlands: [], luxembourg: [], denmark: [], norway: [],
  greece: ['bulgaria'], yugoslavia: ['bulgaria'], albania: [], iceland: [], indochina: [], syria: [],
};
