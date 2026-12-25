/**
 * Where troops can go by sea, by the regions on both ends. The pipeline picks the stretches of coast that are closest to each
 * other, so this only says which waters are open. Everybody can cross a strait against an enemy, the rest takes landing ships.
 */
export type Lane = readonly [a: string, b: string];

export const straits: readonly Lane[] = [
  ['denmark', 'oslo'], ['denmark', 'malmo'], ['sicily', 'calabria'], ['gibraltar', 'tangier'], ['bari', 'tirana'],
  ['wellington', 'christchurch'], ['osaka', 'fukuoka'], ['sendai', 'sapporo'], ['singapore', 'medan'],
];

export const lanes: readonly Lane[] = [
  // The Channel and the North Sea
  ['london', 'calais'], ['southampton', 'caen'], ['plymouth', 'brest'], ['plymouth', 'nantes'], ['belfast', 'scotland'], ['belfast', 'manchester'],
  ['scotland', 'oslo'], ['scotland', 'trondheim'], ['scotland', 'narvik'], ['helsinki', 'tallinn'], ['stockholm', 'helsinki'],
  // The Atlantic
  ['scotland', 'reykjavik'], ['reykjavik', 'stjohns'],
  ['stjohns', 'halifax'], ['halifax', 'plymouth'], ['newyork', 'plymouth'], ['newyork', 'bermuda'], ['bermuda', 'azores'], ['bermuda', 'miami'],
  ['azores', 'lisbon'], ['azores', 'casablanca'], ['newyork', 'casablanca'], ['plymouth', 'lisbon'], ['plymouth', 'gibraltar'],
  ['gibraltar', 'casablanca'], ['gibraltar', 'freetown'], ['freetown', 'recife'], ['dakar', 'recife'], ['freetown', 'lagos'],
  ['lagos', 'capetown'], ['trinidad', 'belem'], ['trinidad', 'sanjuan'], ['sanjuan', 'miami'], ['sanjuan', 'bermuda'],
  ['kingston', 'havana'], ['kingston', 'panama'], ['kingston', 'sanjuan'], ['havana', 'miami'], ['panama', 'neworleans'], ['panama', 'losangeles'],
  // The Mediterranean
  ['algiers', 'sardinia'], ['tunis', 'sardinia'], ['tunis', 'sicily'], ['tripoli', 'sicily'], ['sardinia', 'corsica'], ['corsica', 'marseille'],
  ['corsica', 'florence'], ['bari', 'salonika'], ['athens', 'crete'], ['crete', 'tobruk'], ['crete', 'alexandria'],
  ['gibraltar', 'algiers'], ['gibraltar', 'malta'], ['malta', 'sicily'], ['malta', 'tunis'], ['malta', 'tripoli'], ['malta', 'alexandria'],
  ['marseille', 'algiers'], ['bari', 'athens'], ['athens', 'izmir'], ['naples', 'sicily'], ['naples', 'sardinia'], ['damascus', 'alexandria'],
  // The Indian Ocean
  ['suez', 'aden'], ['aden', 'berbera'], ['aden', 'bombay'], ['aden', 'nairobi'], ['nairobi', 'tananarive'], ['tananarive', 'durban'],
  ['lourenco', 'tananarive'], ['asmara', 'aden'], ['tananarive', 'colombo'], ['colombo', 'madras'], ['colombo', 'singapore'], ['colombo', 'perth'],
  ['calcutta', 'rangoon'], ['shiraz', 'karachi'], ['baku', 'ashgabat'],
  // Around the East Indies
  ['palembang', 'singapore'], ['palembang', 'batavia'], ['singapore', 'saigon'], ['singapore', 'kuching'], ['kuching', 'manila'],
  ['manila', 'davao'], ['manila', 'taihoku'], ['manila', 'saigon'], ['canton', 'saigon'], ['davao', 'palau'], ['davao', 'makassar'], ['davao', 'kuching'],
  ['balikpapan', 'makassar'], ['batavia', 'balikpapan'], ['batavia', 'timor'], ['makassar', 'timor'], ['makassar', 'ambon'],
  ['ambon', 'hollandia'], ['ambon', 'palau'], ['ambon', 'timor'], ['timor', 'darwin'], ['batavia', 'perth'],
  ['moresby', 'townsville'], ['moresby', 'rabaul'], ['rabaul', 'guadalcanal'], ['darwin', 'moresby'],
  // The Pacific
  ['rabaul', 'truk'], ['truk', 'saipan'], ['truk', 'palau'], ['truk', 'kwajalein'], ['kwajalein', 'wake'], ['wake', 'midway'],
  ['wake', 'saipan'], ['saipan', 'iwojima'], ['saipan', 'palau'], ['iwojima', 'tokyo'], ['iwojima', 'okinawa'], ['okinawa', 'fukuoka'],
  ['okinawa', 'taihoku'], ['okinawa', 'shanghai'], ['taihoku', 'foochow'], ['taihoku', 'canton'], ['taihoku', 'fukuoka'],
  ['fukuoka', 'seoul'], ['fukuoka', 'shanghai'], ['osaka', 'seoul'], ['sapporo', 'khabarovsk'], ['sendai', 'vladivostok'],
  ['midway', 'hawaii'], ['hawaii', 'losangeles'], ['hawaii', 'sanfrancisco'], ['hawaii', 'fiji'], ['hawaii', 'kwajalein'],
  ['kwajalein', 'guadalcanal'], ['fiji', 'noumea'], ['fiji', 'wellington'], ['fiji', 'guadalcanal'], ['noumea', 'guadalcanal'],
  ['noumea', 'brisbane'], ['wellington', 'sydney'], ['seattle', 'anchorage'], ['vancouver', 'anchorage'],
];
