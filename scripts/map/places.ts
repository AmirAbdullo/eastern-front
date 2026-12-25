/**
 * Every region of the world, by the place it is run from: its name in Natural Earth, or coordinates where that has
 * none. The second pair is a spot further inside the region, from which it grows as well, so that a region with its city at the
 * edge still gets the land behind it. It also tells two cities with the same name apart.
 */
export type Place = readonly [city: string | readonly [lon: number, lat: number], lon: number, lat: number];

export const places: Readonly<Record<string, Place>> = {
  berlin: ['Berlin', 13.4, 52.6], posen: ['Poznan', 17, 52.5], breslau: ['Wroclaw', 17, 50.9], danzig: ['Gdansk', 18, 53.9],
  konigsberg: ['Kaliningrad', 21, 54.1], warsaw: ['Warsaw', 20.5, 52.1], cracow: ['Krakow', 20.8, 50], prague: ['Prague', 14.3, 50],
  vienna: ['Vienna', 15.4, 47.6], budapest: ['Budapest', 19.3, 47.4], belgrade: ['Belgrade', 21, 44.6],
  transylvania: ['Brasov', 24.5, 45.9], bucharest: ['Bucharest', 25.9, 44.6], moldavia: ['Iasi', 26.7, 47],
  hamburg: ['Hamburg', 10.1, 53.6], hannover: ['Hanover', 9.7, 52.1], cologne: ['Cologne', 7.1, 51.2], frankfurt: ['Frankfurt', 8.8, 50],
  stuttgart: ['Stuttgart', 9.1, 48.5], munich: ['Munich', 11.8, 48.3], leipzig: ['Leipzig', 12.4, 51], innsbruck: ['Innsbruck', 12.6, 47.3],
  helsinki: ['Helsinki', 24, 61], viipuri: [[28.75, 60.71], 30.6, 61.6], kaunas: ['Kaunas', 23.3, 55.5], riga: ['Riga', 25.2, 56.9],
  tallinn: ['Tallinn', 25.7, 58.8], pskov: ['Pskov', 28.6, 57.5], leningrad: ['St. Petersburg', 30.6, 59.6],
  novgorod: ['Novgorod', 32.2, 58.3], bialystok: ['Bialystok', 23.4, 53.1], pinsk: ['Pinsk', 25.6, 52.2], minsk: ['Minsk', 27.7, 53.9],
  vitebsk: ['Vitsyebsk', 30, 55.4], lvov: ['Lvov', 24.6, 49.3], zhitomir: ['Zhytomyr', 27.7, 50.4], vinnitsa: ['Vinnytsya', 28.4, 48.7],
  kishinev: ['Chisinau', 28.7, 46.9], odessa: ['Odessa', 31.4, 47.4], kiev: ['Kiev', 30.8, 50.2], gomel: ['Homyel', 30.9, 52.4],
  smolensk: ['Smolensk', 32.6, 54.4], rzhev: ['Rzhev', 34, 56.4], bryansk: ['Bryansk', 34.4, 53], poltava: ['Poltava', 33.7, 50.1],
  dnepropetrovsk: ['Dnipro', 34.5, 48.4], melitopol: ['Melitopol', 35.4, 46.9], sevastopol: ['Sevastopol', 34.2, 45.2],
  kharkov: ['Kharkiv', 36.6, 49.9], kursk: ['Kursk', 36.8, 51.8], tula: ['Tula', 37.8, 53.9], moscow: ['Moscow', 37.5, 55.8],
  vologda: ['Vologda', 38, 59.4], yaroslavl: ['Yaroslavl', 40, 57.6], gorky: ['Nizhny Novgorod', 43.9, 56.2], ryazan: ['Ryazan', 41, 54.6],
  voronezh: ['Voronezh', 39.8, 51.5], tambov: ['Tambov', 42.6, 52.7], stalino: ['Donetsk', 38.2, 48.1], rostov: ['Rostov', 40.3, 47.1],
  krasnodar: ['Krasnodar', 39.4, 45.2], stavropol: ['Stavropol', 43, 45.2], stalingrad: ['Volgograd', 44, 48.8],
  saratov: ['Saratov', 45.8, 51.4], scotland: ['Edinburgh', -3.9, 56.6], york: ['York', -1.5, 54.3], manchester: ['Manchester', -2.4, 53.1],
  birmingham: ['Birmingham', -1.4, 52.3], plymouth: ['Plymouth', -3.9, 50.8], southampton: ['Southampton', -1.6, 51.1],
  london: ['London', 0.4, 51.6], calais: ['Calais', 2.4, 50.4], caen: ['Caen', -0.3, 48.8], brest: ['Brest', -3.4, 48.2],
  paris: ['Paris', 2.3, 48.6], reims: ['Reims', 4.5, 49.2], metz: ['Metz', 7.4, 48.6], nantes: ['Nantes', -0.9, 47],
  bourges: ['Bourges', 2.4, 46.9], dijon: ['Dijon', 5, 47.2], bordeaux: ['Bordeaux', -0.4, 44.9], toulouse: ['Toulouse', 1.7, 43.8],
  lyon: ['Lyon', 4.4, 45.4], marseille: ['Marseille', 5.6, 43.9], brussels: ['Brussels', 4.6, 50.8], amsterdam: ['Amsterdam', 5.6, 52.3],
  denmark: ['Aarhus', 9.6, 56], milan: ['Milan', 9.2, 45.3], venice: ['Venice', 11.9, 45.4], florence: ['Florence', 11.3, 43.6],
  rome: ['Rome', 12.9, 42.1], naples: ['Naples', 14.8, 41.1], bari: ['Bari', 16.6, 40.8], calabria: ['Reggio di Calabria', 16.6, 38.95],
  sicily: ['Palermo', 14.3, 37.4], sardinia: ['Cagliari', 9, 40.3], corsica: ['Ajaccio', 9.1, 42.4], zagreb: ['Zagreb', 16.4, 45.6],
  sarajevo: ['Sarajevo', 18, 43.8], skopje: ['Skopje', 21.9, 41.7], sofia: ['Sofia', 24.4, 42.7], salonika: ['Thessaloniki', 22, 40],
  athens: ['Athens', 22.9, 38.3], crete: ['Iraklio', 24.9, 35.2], algiers: ['Algiers', 3.4, 35.9], tunis: ['Tunis', 9.4, 35.8],
  tripoli: ['Tripoli', 13.6, 31.9], benghazi: ['Benghazi', 21, 31.8], tobruk: ['Tubruq', 24.6, 31.3],
  alexandria: ['Alexandria', 29.6, 30.4], oslo: ['Oslo', 9.8, 60.4], trondheim: ['Trondheim', 11.2, 63.8], narvik: ['Narvik', 18, 68.3],
  malmo: ['Malmö', 14.3, 56.8], stockholm: ['Stockholm', 16.2, 59.6], umea: ['Umeå', 17.6, 64.3], oulu: ['Oulu', 27, 65.4],
  murmansk: ['Murmansk', 34, 67.6], petrozavodsk: ['Petrozavodsk', 34, 62.9], arkhangelsk: ['Archangel', 42.5, 63.3],
  reykjavik: ['Reykjavik', -19, 65], lisbon: ['Lisbon', -8.2, 39.6], madrid: ['Madrid', -3.8, 40.2], seville: ['Seville', -5.2, 37.9],
  barcelona: ['Barcelona', 0.6, 41.5], bilbao: ['Bilbao', -4.6, 42.8], gibraltar: ['Gibraltar', -5.35, 36.17], bern: ['Bern', 8.1, 46.8],
  tirana: ['Tirana', 19.9, 40.7], malta: ['Valletta', 14.5, 35.6], azores: ['Ponta Delgada', -28, 38.5], istanbul: ['Istanbul', 28.1, 41.4],
  izmir: ['Izmir', 28.8, 38.4], ankara: ['Ankara', 33, 39.6], erzurum: ['Erzurum', 40.6, 39.6], damascus: ['Damascus', 37.5, 34.8],
  jerusalem: ['Jerusalem', 35.6, 31.2], suez: ['Suez', 32.6, 29.4], baghdad: ['Baghdad', 44, 32.8], aden: ['Aden', 47, 14.8],
  tabriz: ['Tabriz', 47, 37], tehran: ['Tehran', 52, 35], shiraz: ['Shiraz', 53.5, 30], mashhad: ['Mashhad', 58.8, 34.5],
  tbilisi: ['Tbilisi', 43.6, 42.2], baku: ['Baku', 48, 40.6], astrakhan: ['Astrakhan', 48.2, 47.6], kuibyshev: ['Samara', 50.5, 53.2],
  kazan: ['Kazan', 49.6, 56.2], syktyvkar: ['Syktyvkar', 51.5, 61.5], perm: ['Perm', 56.8, 58.6], sverdlovsk: ['Sverdlovsk', 62, 57.4],
  ufa: ['Ufa', 56, 54.4], chelyabinsk: ['Chelyabinsk', 62, 54], uralsk: ['Oral', 54, 49.5], karaganda: ['Qaraghandy', 71, 49],
  ashgabat: ['Ashgabat', 60, 39.5], tashkent: ['Tashkent', 68, 41.5], almaata: ['Almaty', 77, 45], omsk: ['Omsk', 72, 56],
  novosibirsk: ['Novosibirsk', 83, 55], krasnoyarsk: ['Krasnoyarsk', 94, 56.5], irkutsk: ['Irkutsk', 104.5, 54],
  chita: ['Chita', 114.5, 53], yakutsk: ['Yakutsk', 127, 61], blagoveshchensk: ['Blagoveshchensk', 128, 52.6],
  khabarovsk: ['Khabarovsk', 135.5, 49.8], vladivostok: ['Vladivostok', 133.6, 45.4], khovd: ['Dund-Us', 94, 47.5],
  ulanbator: ['Ulaanbaatar', 105.5, 47.2], urumqi: ['Urumqi', 86, 42.5], lanchow: ['Lanzhou', 102.5, 36.6], suiyuan: ['Hohhot', 109, 41],
  sian: ['Xian', 108.6, 34.4], chengtu: ['Chengdu', 102.8, 31], chungking: ['Chongqing', 107, 30.2], kunming: ['Kunming', 102, 25.3],
  kweiyang: ['Guiyang', 107, 26.8], nanning: ['Nanning', 108.2, 23.6], canton: ['Guangzhou', 113.2, 23.9],
  changsha: ['Changsha', 111.8, 27.8], hankow: ['Wuhan', 113.8, 30.8], nanchang: ['Nanchang', 116, 27.8],
  foochow: [[119.3, 26.08], 118.6, 26], shanghai: ['Shanghai', 120.2, 30.6], nanking: ['Nanjing', 118.4, 32.8],
  suchow: ['Xuzhou', 116.6, 34.8], chengchow: ['Zhengzhou', 113, 34.8], tsinan: ['Jinan', 118.2, 36.8], peking: ['Beijing', 115.6, 40.2],
  taiyuan: ['Taiyuan', 112.2, 37.8], mukden: ['Shenyeng', 122.6, 41.7], harbin: ['Harbin', 127, 46.6], hsinking: ['Changchun', 124.6, 44.2],
  hailar: ['Hailar', 120, 48.6], seoul: ['Seoul', 127.4, 37.6], taihoku: ['Taipei', 121, 23.8], tokyo: ['Tokyo', 139, 36.4],
  osaka: ['Osaka', 135, 34.9], fukuoka: ['Fukuoka', 131, 32.6], sendai: ['Sendai', 140.7, 39.2], sapporo: ['Sapporo', 142.8, 43.4],
  okinawa: ['Naha', 127.9, 26.5], iwojima: [[141.32, 24.78], 141.4, 24.9], saipan: ['Capitol Hill', 145.7, 15.2],
  truk: [[151.85, 7.43], 151.8, 7.4], palau: ['Koror', 134.5, 7.5], kwajalein: [[167.73, 8.72], 167.6, 8.8], hanoi: ['Hanoi', 104.8, 20.8],
  hue: ['Hue', 106, 16.4], saigon: ['Ho Chi Minh City', 106, 12.4], bangkok: ['Bangkok', 100.6, 14.6], singapore: ['Singapore', 101.9, 4.8],
  rangoon: ['Rangoon', 96.2, 18], mandalay: ['Mandalay', 96.4, 23], manila: ['Manila', 121.2, 16.2], davao: ['Davao', 125, 7.8],
  medan: ['Medan', 98.8, 2.6], palembang: ['Palembang', 103.8, -3], batavia: ['Jakarta', 109.6, -7.2], kuching: ['Kuching', 114, 3.6],
  balikpapan: ['Balikpapan', 114.6, -1.2], makassar: ['Makassar', 120.4, -3.4], ambon: ['Ambon', 129.4, -3.4], timor: ['Dili', 126, -8.8],
  hollandia: [[140.72, -2.53], 137.6, -4.2], moresby: ['Port Moresby', 145.4, -7.2], rabaul: ['Rabaul', 150.8, -5.4],
  guadalcanal: ['Honiara', 159.4, -9.2], darwin: ['Darwin', 132.6, -15.5], townsville: ['Townsville', 144.6, -20.5],
  brisbane: ['Brisbane', 149.6, -26.6], sydney: ['Sydney', 148.4, -32.6], melbourne: ['Melbourne', 144.6, -37],
  adelaide: ['Adelaide', 136.4, -30.6], perth: ['Perth', 118.4, -30.4], wellington: ['Wellington', 175.4, -39],
  christchurch: ['Christchurch', 171, -43.3], noumea: ['Nouméa', 165.5, -21.3], fiji: ['Suva', 178.4, -17.5],
  wake: [[166.63, 19.29], 166.6, 19.3], midway: [[-177.37, 28.21], -177.4, 28.2], hawaii: ['Honolulu', -156.4, 20.4],
  karachi: ['Karachi', 68.6, 27], lahore: ['Lahore', 73.6, 31.4], delhi: ['Delhi', 78.4, 27.6], bombay: ['Mumbai', 75, 19.8],
  nagpur: ['Nagpur', 81, 22], hyderabad: ['Hyderabad', 78.6, 16.6], madras: ['Chennai', 78.2, 11.8], calcutta: ['Calcutta', 87, 23.6],
  imphal: ['Imphal', 92.6, 25.2], colombo: ['Colombo', 80.7, 7.5], casablanca: ['Casablanca', -6.6, 32.4], tangier: ['Tangier', -5.2, 35.2],
  oran: ['Oran', -0.6, 34.6], dakar: ['Dakar', -14.2, 14.6], bamako: ['Bamako', -6, 14.4], freetown: ['Freetown', -11.4, 8.6],
  abidjan: ['Abidjan', -5.6, 7.6], accra: ['Accra', -0.8, 7.8], lagos: ['Lagos', 7.4, 9], fortlamy: ["N'Djamena", 17.6, 13],
  bangui: ['Bangui', 20.6, 6.4], brazzaville: ['Brazzaville', 13, 0.6], leopoldville: ['Kinshasa', 19.6, -4],
  stanleyville: ['Kisangani', 26, 1.4], elisabethville: ['Lubumbashi', 25, -9.4], luanda: ['Luanda', 16.4, -11.8],
  lusaka: ['Lusaka', 28, -14.2], salisbury: ['Harare', 29.6, -19], lourenco: ['Maputo', 35.4, -17], windhoek: ['Windhoek', 17, -21.8],
  capetown: ['Cape Town', 21, -32], johannesburg: ['Johannesburg', 26.6, -27], durban: ['Durban', 30, -30.4],
  daressalaam: ['Dar es Salaam', 35.6, -6.4], nairobi: ['Nairobi', 37.4, 0.4], tananarive: ['Antananarivo', 46.7, -19],
  khartoum: ['Khartoum', 31.6, 14.6], aswan: ['Aswan', 31.6, 24], addisababa: ['Addis Ababa', 38.6, 8.6], harar: ['Harar', 43.2, 7.6],
  asmara: ['Asmara', 38.4, 15], mogadishu: ['Mogadishu', 45, 4], berbera: ['Berbera', 47.4, 10], fezzan: ['Sabha', 15, 26.6],
  anchorage: ['Anchorage', -151, 62.8], vancouver: ['Vancouver', -122.6, 53], calgary: ['Calgary', -111.6, 52.8],
  winnipeg: ['Winnipeg', -98, 51.8], toronto: ['Toronto', -79.6, 46.4], quebec: ['Quebec', -71.4, 48], halifax: ['Halifax', -64, 45.8],
  stjohns: ["St. John's", -56, 48.8], seattle: ['Seattle', -120, 46.2], butte: ['Butte', -109, 46], minneapolis: ['Minneapolis', -96, 45.4],
  sanfrancisco: ['San Francisco', -120.4, 39], losangeles: ['Los Angeles', -116.4, 34.8], phoenix: ['Phoenix', -109.4, 33.6],
  denver: ['Denver', -104.4, 39.6], dallas: ['Dallas', -98.4, 32.4], stlouis: ['St. Louis', -93, 38.4], chicago: ['Chicago', -88.8, 41],
  detroit: ['Detroit', -84.4, 42.4], atlanta: ['Atlanta', -84, 33.8], neworleans: ['New Orleans', -90.4, 32.6], miami: ['Miami', -81.6, 28],
  washington: ['Washington,  D.C.', -78.4, 37.8], newyork: ['New York', -75, 42.2], hermosillo: ['Hermosillo', -109, 28.6],
  monterrey: ['Monterrey', -102, 26], mexicocity: ['Mexico City', -99.6, 20], merida: ['Mérida', -90.4, 18.6],
  panama: ['Panama', -80.6, 8.7], havana: ['Havana', -79.4, 22], kingston: ['Kingston', -77.3, 18.1], sanjuan: ['San Juan', -66.4, 18.2],
  trinidad: ['Port-of-Spain', -61.4, 10.4], bermuda: [[-64.78, 32.3], -64.8, 32.3], belem: ['Belém', -51, -4.4], recife: ['Recife', -38.4, -8],
  bahia: ['Salvador', -42.4, -13.6], rio: ['Rio de Janeiro', -43.6, -20.4], saopaulo: ['São Paulo', -49.6, -22.6],
  portoalegre: ['Porto Alegre', -53, -29], matogrosso: ['Cuiabá', -55.4, -15], manaus: ['Manaus', -61, -4.6],
  // Regions that some borders of the time need
  stettin: ['Szczecin', 16, 54], sudetenland: [[12.87, 50.23], 13.4, 50.4], bratislava: ['Bratislava', 19.3, 48.8], kosice: ['Kosice', 22.8, 48.3],
  cluj: ['Cluj-Napoca', 24.5, 47], dobruja: [[27.26, 44.12], 27.6, 43.7], kavala: [[24.41, 40.94], 25.3, 41.1], ljubljana: ['Ljubljana', 14.8, 46.1],
  podgorica: ['Podgorica', 19.1, 42.8], vilnius: ['Vilnius', 25.6, 55], lublin: ['Lublin', 22.6, 51], kuopio: ['Kuopio', 27, 62.8],
  nancy: ['Nancy', 5.8, 48.4], liege: ['Liège', 5.4, 50.2], luxembourg: ['Luxembourg', 6.1, 49.7], belfast: ['Belfast', -6.8, 54.6],
};

/**
 * Cities at a wide river that stand on the other bank than the source says, by the name of their region or their own name in it: the
 * rivers there are a kilometer or two off. Each with a spot on its own bank.
 */
export const ownBanks: Readonly<Record<string, readonly [lon: number, lat: number]>> = {
  dnepropetrovsk: [34.95, 48.35], gorky: [44, 56.2], chungking: [106.45, 29.65], 'Novi Sad': [19.8, 45.35], Linz: [14.3, 48.2], Ingolstadt: [11.4, 48.85], Louangphrabang: [102.25, 19.85],
};

/**
 * Towns that always get a province of their own, because players look for their battles: by their name in the source, or their key in
 * data/map/towns.ts. They come on top of the provinces that their region has by its size.
 */
export const ownProvinces: readonly string[] = [
  'Tver', 'grozny', 'dunkirk', 'antwerp', 'cassino', 'elalamein', 'birhakeim', 'nagasaki', 'Agana',
];

/** Ways through the desert that armies did take, though nothing on the map shows them. */
export const roads: readonly (readonly [string, string])[] = [['baghdad', 'jerusalem'], ['fezzan', 'tripoli']];

/** Rocks in the sea that are steeper than the coarse grid can tell. */
export const steepSpecks: readonly string[] = ['gibraltar', 'iwojima', 'saipan', 'truk', 'palau'];

/** Cities so big that a battle for the region is a battle in the streets. */
export const bigCities: readonly string[] = [
  'berlin', 'cologne', 'leningrad', 'kiev', 'moscow', 'sevastopol', 'stalingrad', 'london', 'paris', 'rome', 'malta', 'tokyo', 'shanghai',
  'newyork', 'chicago',
];

/** Swamps that have been drained since, as west, south, east and north edges: the Pripet marshes. */
export const swamps: readonly (readonly [number, number, number, number])[] = [[25.2, 51.4, 29.6, 52.5]];
