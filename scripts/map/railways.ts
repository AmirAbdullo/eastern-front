/*
 * The railways of about 1943, written down by hand as rows of stations: rails.mjs finds the way between them. Nobody's map was
 * copied for it. A station is a town of Natural Earth by its name there, by the name of the time (thenCalled.ts), or by a name of
 * its own with its place behind it (longitude,latitude), which other lines of the same area can use as well. Of several towns
 * with the same name, the one that makes the line shortest counts.
 *
 * What was built later is left out where it is known: high-speed lines, the Baikal-Amur line, the tunnel under the Channel, and the
 * lines to Lhasa, Urumqi, Ulan Bator, Bodø or Alice Springs from the north. What the war itself built is in: Kandalaksha,
 * Vorkuta, the line along the Volga, the one from Siam to Burma.
 */
export const railways: Readonly<Record<string, string>> = {
  germany: `
Berlin - Nauen@12.88,52.60 - Wittenberge@11.75,52.99 - Ludwigslust@11.50,53.32 - Büchen@10.62,53.48 - Hamburg
Berlin - Rathenow@12.34,52.60 - Stendal@11.85,52.60 - Gardelegen@11.40,52.53 - Lehrte@9.98,52.37 - Hanover
Berlin - Potsdam - Brandenburg@12.55,52.41 - Magdeburg - Helmstedt@11.01,52.23 - Braunschweig - Lehrte - Hanover
Berlin - Luckenwalde@13.17,52.09 - Jüterbog@13.08,51.99 - Wittenberg@12.65,51.87 - Bitterfeld@12.32,51.62 - Leipzig
Bitterfeld - Halle@11.97,51.48 - Naumburg@11.80,51.15 - Weimar@11.32,50.98 - Erfurt - Gotha@10.70,50.95 - Eisenach@10.32,50.98 - Bebra@9.79,50.97 - Fulda@9.68,50.55 - Hanau@8.92,50.13 - Frankfurt
Berlin - Elsterwerda@13.52,51.46 - Dresden
Berlin - Lübben@13.90,51.94 - Cottbus - Görlitz@14.99,51.15
Berlin - Frankfurt on the Oder@14.55,52.34 - Guben@14.72,51.95 - Sommerfeld@14.97,51.79 - Sagan@15.32,51.62 - Liegnitz@16.16,51.21 - Wroclaw
Frankfurt on the Oder - Reppen@14.79,52.35 - Schwiebus@15.53,52.25 - Bentschen@15.92,52.25 - Poznan
Berlin - Küstrin@14.65,52.58 - Landsberg@15.23,52.73 - Kreuz@16.00,52.88 - Schneidemühl@16.74,53.15 - Konitz@17.56,53.70 - Dirschau@18.80,54.09 - Marienburg@19.03,54.04 - Elblag - Kaliningrad - Chernyakhovsk - Gumbinnen@22.20,54.59 - Eydtkuhnen@22.77,54.64 - Kaunas - Vilnius
Berlin - Eberswalde@13.82,52.83 - Angermünde@14.00,53.02 - Szczecin - Stargard@15.05,53.34 - Koszalin - Stolp@17.03,54.46 - Lauenburg@17.75,54.55 - Gdynia - Gdansk - Dirschau
Angermünde - Prenzlau@13.86,53.32 - Pasewalk@13.99,53.51 - Greifswald@13.38,54.09 - Stralsund - Sassnitz@13.64,54.52
Berlin - Neustrelitz@13.07,53.36 - Güstrow@12.18,53.79 - Rostock - Warnemünde@12.09,54.17
Neustrelitz - Neubrandenburg@13.26,53.56 - Demmin@13.03,53.91 - Stralsund
Stralsund - Rostock - Bad Kleinen@11.47,53.77 - Lübeck
Bad Kleinen - Schwerin - Ludwigslust
Szczecin - Pasewalk - Neubrandenburg - Güstrow - Bad Kleinen
Hamburg - Lübeck - Kiel
Hamburg - Neumünster@9.98,54.07 - Rendsburg@9.66,54.30 - Schleswig@9.55,54.51 - Flensburg - Padborg@9.36,54.82
Neumünster - Kiel
Hamburg - Itzehoe@9.51,53.92 - Heide@9.09,54.20 - Husum@9.05,54.48 - Niebüll@8.83,54.79 - Tønder@8.86,54.94
Hamburg - Lüneburg@10.41,53.25 - Uelzen@10.56,52.97 - Celle@10.08,52.62 - Hanover
Uelzen - Stendal
Hamburg - Rotenburg@9.40,53.11 - Bremen - Osnabrück - Münster - Hamm@7.81,51.68
Münster - Recklinghausen@7.19,51.61 - Essen
Hamburg - Stade@9.47,53.60 - Cuxhaven@8.69,53.86
Bremen - Bremerhaven
Bremen - Oldenburg - Leer@7.45,53.23 - Emden - Norddeich@7.16,53.60
Oldenburg - Wilhelmshaven@8.11,53.52
Oldenburg - Cloppenburg@8.05,52.85 - Osnabrück
Leer - Groningen
Leer - Lingen@7.32,52.52 - Rheine@7.44,52.28 - Münster
Bremen - Verden@9.23,52.92 - Hanover
Hanover - Minden@8.92,52.29 - Bielefeld - Hamm - Dortmund - Essen - Duisburg - Düsseldorf - Cologne
Minden - Osnabrück - Rheine - Bentheim@7.16,52.30 - Hengelo@6.79,52.26
Hamm - Soest@8.11,51.57 - Paderborn@8.75,51.72 - Warburg@9.15,51.49 - Kassel - Bebra
Paderborn - Holzminden@9.45,51.83 - Kreiensen@9.96,51.85 - Braunschweig
Cologne - Wuppertal - Hagen@7.46,51.36 - Dortmund
Hagen - Siegen@8.02,50.88 - Gießen
Hagen - Arnsberg@8.06,51.39 - Warburg
Cologne - Siegen
Hanover - Kreiensen - Göttingen - Bebra
Göttingen - Kassel - Marburg@8.77,50.81 - Gießen - Friedberg@8.75,50.33 - Frankfurt
Gießen - Koblenz
Braunschweig - Halberstadt@11.05,51.90 - Halle
Magdeburg - Halberstadt
Magdeburg - Köthen@11.97,51.75 - Halle
Magdeburg - Dessau@12.24,51.83 - Wittenberg - Falkenberg@13.24,51.58 - Cottbus
Köthen - Dessau - Bitterfeld
Magdeburg - Stendal - Wittenberge
Halle - Nordhausen@10.79,51.50 - Leinefelde@10.33,51.39 - Kassel
Nordhausen - Erfurt
Leinefelde - Göttingen
Cologne - Bonn - Koblenz - Mainz - Frankfurt
Mainz - Worms@8.36,49.63 - Mannheim
Frankfurt - Darmstadt@8.65,49.87 - Mannheim - Karlsruhe - Offenburg@7.95,48.47 - Freiburg - Basel
Darmstadt - Heidelberg - Bruchsal@8.60,49.12 - Karlsruhe
Mannheim - Heidelberg - Heilbronn@9.22,49.14
Koblenz - Trier@6.64,49.76 - Luxembourg
Trier - Saarbrücken
Cologne - Euskirchen@6.79,50.66 - Gerolstein@6.66,50.22 - Trier
Cologne - Düren@6.48,50.80 - Aachen@6.08,50.78 - Liege
Aachen - Mönchengladbach@6.44,51.19 - Krefeld@6.56,51.33 - Duisburg
Mönchengladbach - Düsseldorf
Cologne - Krefeld - Kleve@6.14,51.79 - Nijmegen@5.86,51.84
Mönchengladbach - Venlo@6.17,51.37
Duisburg - Wesel@6.62,51.66 - Emmerich@6.25,51.83 - Arnhem
Mainz - Bad Kreuznach@7.86,49.84 - Neunkirchen@7.18,49.35 - Saarbrücken
Mannheim - Kaiserslautern@7.77,49.44 - Neunkirchen
Kaiserslautern - Bad Kreuznach
Mannheim - Landau@8.12,49.20 - Weissenburg@7.95,49.04 - Hagenau@7.79,48.82 - Strasbourg
Karlsruhe - Landau - Zweibrücken@7.36,49.25 - Saarbrücken
Karlsruhe - Pforzheim@8.70,48.89 - Stuttgart
Bruchsal - Stuttgart
Stuttgart - Göppingen@9.65,48.70 - Ulm - Augsburg - Munich
Ulm - Friedrichshafen@9.48,47.65 - Lindau@9.69,47.55 - Bregenz
Stuttgart - Heilbronn - Würzburg
Stuttgart - Aalen@10.09,48.84 - Crailsheim@10.07,49.13 - Ansbach@10.57,49.30 - Nürnberg
Aalen - Ulm
Aalen - Donauwörth@10.78,48.72
Crailsheim - Würzburg
Crailsheim - Heilbronn
Stuttgart - Horb@8.69,48.44 - Rottweil@8.62,48.17 - Singen@8.84,47.76 - Schaffhausen
Offenburg - Villingen@8.46,48.06 - Donaueschingen@8.50,47.95 - Singen - Konstanz@9.18,47.67
Freiburg - Donaueschingen - Sigmaringen@9.22,48.09 - Ulm
Frankfurt - Aschaffenburg@9.15,49.97 - Gemünden@9.70,50.05 - Würzburg - Fürth - Nürnberg - Regensburg - Straubing@12.57,48.88 - Passau - Linz
Fulda - Gemünden
Regensburg - Landshut@12.15,48.54 - Munich
Gemünden - Schweinfurt@10.23,50.05 - Bamberg@10.89,49.89
Würzburg - Schweinfurt - Meiningen@10.42,50.57 - Erfurt
Würzburg - Ansbach - Treuchtlingen@10.91,48.95
Nürnberg - Bamberg - Lichtenfels@11.06,50.14 - Saalfeld@11.36,50.65 - Jena - Naumburg
Lichtenfels - Coburg - Meiningen - Eisenach
Saalfeld - Erfurt
Lichtenfels - Hof
Nürnberg - Treuchtlingen - Donauwörth - Augsburg
Treuchtlingen - Ingolstadt - Munich
Donauwörth - Ingolstadt - Regensburg
Nürnberg - Bayreuth@11.58,49.94 - Hof - Plauen@12.13,50.49 - Zwickau@12.49,50.72 - Chemnitz - Dresden
Nürnberg - Marktredwitz@12.09,50.00 - Hof
Regensburg - Schwandorf@12.11,49.33 - Weiden@12.16,49.68 - Marktredwitz - Eger@12.37,50.08
Nürnberg - Schwandorf - Furth@12.84,49.31 - Pizen
Leipzig - Altenburg@12.43,50.99 - Plauen - Eger
Altenburg - Zwickau
Leipzig - Riesa@13.29,51.30 - Dresden
Leipzig - Döbeln@13.12,51.12 - Chemnitz
Riesa - Chemnitz
Riesa - Elsterwerda - Cottbus
Jüterbog - Falkenberg - Riesa
Leipzig - Gera - Saalfeld
Chemnitz - Gera - Jena - Weimar
Leipzig - Naumburg
Halle - Leipzig - Eilenburg@12.64,51.46 - Torgau@13.00,51.56 - Falkenberg
Cottbus - Sorau@15.14,51.63 - Sagan
Cottbus - Guben
Cottbus - Frankfurt on the Oder - Küstrin
Dresden - Bautzen@14.42,51.18 - Görlitz - Bunzlau@15.57,51.26 - Liegnitz
Wroclaw - Brieg@17.47,50.86 - Opole - Gliwice - Katowice
Görlitz - Hirschberg@15.73,50.90 - Waldenburg@16.28,50.77 - Wroclaw
Waldenburg - Glatz@16.66,50.44 - Wroclaw
Glatz - Neisse@17.33,50.47 - Kandrzin@18.21,50.35 - Gliwice
Neisse - Brieg
Opole - Kandrzin - Ratibor@18.22,50.09 - Oderberg@18.33,49.91
Liegnitz - Schweidnitz@16.49,50.84 - Neisse
Munich - Rosenheim - Kufstein@12.17,47.58 - Wörgl@12.07,47.49 - Innsbruck
Rosenheim - Traunstein@12.64,47.87 - Salzburg
Munich - Mühldorf@12.52,48.25 - Braunau@13.04,48.25 - Wels@14.03,48.16
Munich - Garmisch@11.10,47.49 - Innsbruck
Munich - Buchloe@10.72,48.04 - Memmingen@10.18,47.98 - Lindau
Augsburg - Buchloe - Kempten@10.31,47.73 - Lindau
Ulm - Memmingen - Kempten
Szczecin - Küstrin - Reppen - Zielona Gora - Glogau@16.09,51.66 - Wroclaw
Bentschen - Zielona Gora
Glogau - Lissa@16.57,51.84
Glogau - Sagan
Stargard - Ruhnow@15.64,53.60 - Neustettin@16.69,53.71 - Konitz
Ruhnow - Koszalin
Stargard - Kreuz - Poznan
Schneidemühl - Neustettin - Stolp
Schneidemühl - Bydgoszcz - Thorn@18.60,53.01
Schneidemühl - Poznan
Bydgoszcz - Dirschau
Thorn - Deutsch Eylau@19.56,53.59 - Osterode@19.96,53.70 - Olsztyn - Korschen@21.15,54.10 - Chernyakhovsk
Thorn - Grudziadz - Marienburg - Osterode
Grudziadz - Konitz
Marienburg - Deutsch Eylau - Soldau@20.18,53.23 - Mlawa@20.38,53.11 - Warsaw
Olsztyn - Soldau
Olsztyn - Elblag
Olsztyn - Johannisburg@21.81,53.63 - Elk
Kaliningrad - Korschen - Elk - Grajewo@22.45,53.65 - Bialystok
Elk - Goldap@22.31,54.31 - Chernyakhovsk
Kaliningrad - Sovetsk - Klaipeda
Chernyakhovsk - Sovetsk - Tauroggen@22.29,55.25 - Siauliai`,

  poland: `
Poznan - Gnesen@17.60,52.53 - Inowroclaw - Thorn@18.60,53.01
Poznan - Konin@18.25,52.22 - Kutno@19.36,52.23 - Lowicz@19.94,52.11 - Warsaw
Thorn - Wloclawek@19.07,52.65 - Kutno - Lodz
Poznan - Lissa@16.57,51.84 - Wroclaw
Poznan - Ostrowo@17.81,51.65 - Kreuzburg@18.21,50.97 - Tarnowitz@18.86,50.44 - Katowice
Lissa - Ostrowo - Kalisch@18.09,51.76 - Lodz - Skierniewice@20.15,51.95 - Warsaw
Wroclaw - Oels@17.38,51.21 - Ostrowo
Oels - Kreuzburg - Czestochowa@19.12,50.80
Gdynia - Berent@17.98,54.12 - Bydgoszcz - Inowroclaw - Zdunska Wola@18.94,51.60 - Herby@18.83,50.75 - Tarnowitz
Lowicz - Skierniewice - Petrikau@19.70,51.41 - Czestochowa - Katowice - Trzebinia@19.47,50.16 - Krakow
Trzebinia - Dzieditz@19.00,49.91 - Oderberg@18.33,49.91
Katowice - Dzieditz - Bielitz@19.05,49.82 - Zilina
Warsaw - Radom@21.15,51.40 - Skarzysko@20.87,51.11 - Kielce - Miechow@20.03,50.36 - Krakow
Kielce - Czestochowa
Warsaw - Deblin@21.85,51.56 - Lublin - Chelm@23.47,51.13 - Kovel
Radom - Deblin - Lukow@22.38,51.93
Lublin - Rozwadow@22.04,50.58 - Przeworsk@22.49,50.06
Skarzysko - Sandomierz@21.75,50.68 - Rozwadow - Tarnobrzeg@21.68,50.58 - Debica@21.41,50.05
Skarzysko - Tomaszow@20.01,51.53 - Lodz
Krakow - Tarnow@20.99,50.01 - Debica - Rzeszow - Przeworsk - Przemysl@22.77,49.78 - Lviv
Tarnow - Nowy Sacz@20.69,49.62 - Presov
Nowy Sacz - Jaslo@21.47,49.75 - Sanok@22.21,49.56 - Sambor@23.20,49.52 - Drohobych - Stryi@23.85,49.26
Rzeszow - Jaslo
Przemysl - Sambor - Lviv
Krakow - Nowy Targ@20.03,49.48 - Nowy Sacz
Lublin - Zamosc@23.25,50.72 - Rava Ruska@23.62,50.23 - Lviv
Przeworsk - Rava Ruska
Chelm - Zamosc
Warsaw - Siedlce@22.29,52.17 - Lukow - Brest
Siedlce - Czeremcha@23.35,52.52 - Volkovysk@24.45,53.16
Warsaw - Malkinia@22.03,52.69 - Bialystok - Hrodna - Vilnius
Siedlce - Malkinia - Ostroleka@21.57,53.08 - Ortelsburg@20.99,53.56 - Olsztyn
Warsaw - Ostroleka
Bialystok - Czeremcha - Brest
Bialystok - Volkovysk - Baranavichy
Hrodna - Suwalki@22.93,54.10 - Olita@24.05,54.40
Suwalki - Goldap@22.31,54.31
Hrodna - Mosty@24.54,53.41 - Lida - Maladzyechna
Volkovysk - Mosty`,

  baltic: `
Vilnius - Daugavpils - Rezekne - Pskov
Kaunas - Radviliskis@23.55,55.82 - Siauliai - Jelgava - Riga
Siauliai - Klaipeda
Siauliai - Mazeikiai@22.33,56.31 - Liepaga
Jelgava - Mazeikiai
Radviliskis - Panevezys - Daugavpils
Riga - Krustpils@25.86,56.51 - Daugavpils - Polatsk - Vitsyebsk - Smolensk
Krustpils - Rezekne - Velikiye Luki
Jelgava - Krustpils
Riga - Valka@26.02,57.77 - Tartu - Tapa@25.96,59.26 - Tallinn
Valka - Pskov
Tartu - Petseri@27.60,57.82 - Pskov
Tapa - Kohtla-Järve - Narva - Gatchina
Tallinn - Haapsalu
Tallinn - Viljandi - Parnu
Riga - Tukums@23.16,56.97 - Ventspils
Jelgava - Tukums
Jelgava - Liepaga
Riga - Gulbene@26.75,57.18 - Pskov`,

  russia: `
Brest - Baranavichy - Minsk - Barysaw - Orsha - Smolensk - Safonovo - Vyazma - Mozhaisk@36.02,55.50 - Moscow
Vilnius - Maladzyechna - Minsk
Vilnius - Lida - Baranavichy - Luninets@26.80,52.25 - Sarny@26.60,51.34 - Rivne
Maladzyechna - Polatsk - Nevel@29.93,56.02 - Velikiye Luki
Brest - Pinsk - Luninets - Mazyr - Homyel - Novozybkov - Klintsy - Unecha@32.68,52.84 - Bryansk
Brest - Kovel - Sarny - Korosten - Kiev
Minsk - Osipovichi@28.64,53.30 - Babruysk - Zhlobin@30.02,52.89 - Homyel - Bakhmach@32.83,51.18 - Romny@33.47,50.75 - Romodan@33.33,50.00 - Kremenchuk
Osipovichi - Mahilyow
Minsk - Slutsk@27.55,53.02
St. Petersburg - Gatchina - Dno@29.97,57.83 - Novosokolniki@30.15,56.34 - Nevel - Vitsyebsk - Orsha - Mahilyow - Zhlobin - Mazyr - Korosten - Zhytomyr - Berdychiv@28.58,49.90
Smolensk - Roslavl - Bryansk - Orel - Yelets
Mahilyow - Krichev@31.71,53.71 - Roslavl - Sukhinichi@35.34,54.10
Orsha - Krichev - Unecha - Shostka - Vorozhba@34.23,51.47
St. Petersburg - Gatchina - Luga - Pskov - Dno - Staraya Russa - Valdai@33.25,57.98 - Bologoye
St. Petersburg - Chudovo@31.66,59.12 - Malaya Vishera@32.22,58.85 - Bologoye - Vyshnniy Volochek - Likhoslavl@35.47,57.12 - Tver - Klin - Moscow
Chudovo - Velikiy Novgorod
Bologoye - Bezhetsk - Sonkovo@37.15,57.78 - Rybinsk - Yaroslavl
Bologoye - Ostashkov@33.11,57.15 - Toropets@31.63,56.50 - Velikiye Luki
Sonkovo - Kimry - Moscow
Sonkovo - Uglich
Likhoslavl - Torzhok - Rzhev - Vyazma
Likhoslavl - Bezhetsk - Pestovo@35.80,58.60 - Volkhov
Riga - Rezekne - Velikiye Luki - Nelidovo - Rzhev - Volokolamsk@35.96,56.03 - Moscow
Novosokolniki - Velikiye Luki
Vyazma - Kirov@34.30,54.08 - Bryansk
Smolensk - Yelnya@33.18,54.57 - Sukhinichi - Kaluga
Vyazma - Kaluga - Aleksin - Tula - Uzlovaya@38.17,53.98 - Skopin@39.55,53.82 - Ryazhsk@40.07,53.70 - Morshansk - Penza - Kuznetsk - Syzran - Samara
St. Petersburg - Mga@31.07,59.76 - Volkhov - Tikhvin - Babayevo@35.93,59.39 - Cherepovets - Vologda - Buy - Sharya - Kotelnich - Kirov@49.65,58.60 - Glazov - Perm
Volkhov - Chudovo
Volkhov - Lodeynoye Pole@33.55,60.73 - Petrozavodsk - Kondopoga - Medvezhyegorsk@34.47,62.92 - Segezha - Belomorsk - Kem - Kandalaksha - Apatity - Murmansk
Petrozavodsk - Suoyarvi@32.35,62.08 - Sortavala@30.69,61.70
Belomorsk - Onega - Obozerskaya@40.32,63.45
Moscow - Sergiyev Posad - Aleksandrov@38.72,56.40 - Rostov@39.41,57.19 - Yaroslavl - Danilov@40.17,58.19 - Vologda - Konosha@40.25,60.97 - Nyandoma@40.21,61.67 - Obozerskaya - Archangel
Archangel - Severodvinsk
Danilov - Buy - Kostroma
Konosha - Velsk - Kotlas - Mikun@50.07,62.36 - Ukhta - Pechora - Inta - Vorkuta
Kotlas - Kirov@49.65,58.60
Yaroslavl - Kostroma
Yaroslavl - Nerekhta@40.57,57.45 - Ivanovo - Shuya - Kovrov
Ivanovo - Vichuga - Kineshma
Aleksandrov - Ivanovo
Aleksandrov - Orekhovo-Zuevo - Kolomna
Moscow - Noginsk@38.44,55.86 - Orekhovo-Zuevo - Vladimir - Kovrov - Dzerzhinsk - Nizhny Novgorod - Kotelnich
Moscow - Cherusti@40.00,55.55 - Murom - Arzamas - Shumerlya - Kanash - Zelenodolsk - Kazan - Agryz@53.00,56.52 - Sarapul - Krasnoufimsk - Yekaterinburg
Kovrov - Murom
Nizhny Novgorod - Arzamas - Saransk - Ruzayevka - Penza - Serdobsk - Rtishchevo@43.79,52.26 - Balashov - Povorino@42.25,51.20 - Liski@39.52,50.98 - Alekseyevka - Valuyki - Kupyansk - Kharkiv
Moscow - Podolsk - Serpukhov - Tula - Orel - Zolotukhino@36.38,52.08 - Kursk - Belgorod - Kharkiv - Lozova@36.32,48.89 - Pavlohrad@35.87,48.52 - Synelnykove@35.52,48.32 - Zaporizhzhya - Melitopol - Dzhankoy - Simferopol - Sevastopol
Moscow - Kolomna - Ryazan - Ryazhsk - Michurinsk - Gryazi - Voronezh - Liski - Rossosh@39.57,50.20 - Millerovo - Kamensk Shakhtinskiy - Likhaya@40.17,48.15 - Shakhty - Novocherkassk - Rostov
Ryazan - Sasovo - Ruzayevka - Inza@46.35,53.85 - Syzran
Ruzayevka - Alatyr - Kanash - Cheboksary
Inza - Ulyanovsk - Dimitrovgrad - Bugulma - Tuymazy - Ufa
Michurinsk - Tambov - Kirsanov - Rtishchevo - Atkarsk - Saratov - Engels - Krasny Kut@46.97,50.95 - Baskunchak - Astrakhan
Tambov - Balashov - Kamyshin
Atkarsk - Krasny Yar@44.76,51.60 - Balashov
Krasny Kut - Oral - Aqsay - Sol-lletsk
Engels - Pugachev - Buzuluk
Volgograd - Kamyshin - Saratov - Volsk - Syzran - Ulyanovsk - Kazan
Zelenodolsk - Yoshkar Ola
Volgograd - Akhtubinsk - Baskunchak@46.73,48.22
Gryazi - Borisoglebsk - Povorino - Mikhaylovka - Frolovo - Volgograd
Volgograd - Kotelnikovo@43.15,47.63 - Salsk - Tikhoretsk - Krasnodar - Krymsk@37.99,44.93 - Novorossiysk
Volgograd - Surovikino@42.85,48.61 - Morozovsk@41.83,48.35 - Likhaya
Salsk - Bataysk
Yelets - Lipetsk - Gryazi
Moscow - Kashira@38.15,54.83 - Uzlovaya - Yefremov - Yelets - Kastornoye@38.13,51.83 - Starsy Oskol - Valuyki
Kashira - Ryazan
Gorbachevo@36.95,53.53 - Yefremov
Tula - Gorbachevo - Mtsensk - Orel
Kursk - Kastornoye - Voronezh
Yelets - Dankov@39.15,53.25 - Ryazhsk
Valuyki - Kupyansk - Lyman@37.80,48.99
Belgorod - Kupyansk
Moscow - Maloyaroslavets@36.46,55.01 - Sukhinichi - Bryansk - Konotop - Bakhmach - Nizhyn - Kiev
Kaluga - Maloyaroslavets
Bryansk - Navlya@34.50,52.83 - Lgov - Sumy
Kursk - Lgov - Vorozhba - Konotop
Vorozhba - Sumy - Kharkiv
St. Petersburg - Vyborg
St. Petersburg - Priozersk@30.12,61.03 - Sortavala`,

  ukraine: `
Kharkiv - Poltava - Kremenchuk - Znamyanka@32.66,48.72 - Kirovohrad - Pomichna@31.42,48.23 - Rudnytsia@29.00,48.25
Pomichna - Voznesensk - Kolosivka@30.99,47.32 - Odessa
Poltava - Romodan@33.33,50.00 - Hrebinka@32.43,50.12 - Kiev
Hrebinka - Cherkasy - Smila@31.88,49.23
Bakhmach@32.83,51.18 - Hrebinka
Poltava - Lozova@36.32,48.89
Kiev - Fastiv@29.92,50.08 - Bila Tserkva - Smila - Znamyanka - Pyatykhatky@33.70,48.41 - Dnipro - Synelnykove@35.52,48.32 - Pokrovsk@37.18,48.28 - Donetsk
Fastiv - Zhytomyr
Kiev - Fastiv - Koziatyn@28.83,49.72 - Vinnytsya - Zhmerynka@28.11,49.04 - Vapniarka@28.76,48.53 - Rudnytsia - Slobidka@29.20,47.93 - Rozdilna@30.08,46.85 - Odessa
Rozdilna - Tiraspol - Chisinau - Ungheni@27.79,47.21 - Iasi
Zhmerynka - Khmelnytskyy - Ternopil - Lviv
Zhmerynka - Mohyliv@27.80,48.45 - Balti - Ungheni
Koziatyn - Berdychiv@28.58,49.90 - Shepetivka@27.06,50.18 - Rivne - Lutsk - Kovel
Rivne - Brody@25.15,50.08 - Lviv
Korosten - Shepetivka - Khmelnytskyy - Kamyanets-Podilskyy
Shepetivka - Ternopil
Koziatyn - Khrystynivka@29.97,48.81 - Uman
Vapniarka - Khrystynivka - Smila
Kovel - Volodymyr@24.32,50.85 - Lviv
Mykolayiv - Dolynska@32.77,48.11 - Znamyanka
Dolynska - Kryvyy Rih - Apostolove@33.72,47.66 - Nikopol - Zaporizhzhya
Kryvyy Rih - Pyatykhatky
Apostolove - Kherson - Mykolayiv - Kolosivka
Apostolove - Dnipro
Zaporizhzhya - Polohy@36.25,47.48 - Volnovakha@37.49,47.60 - Donetsk
Volnovakha - Mariupol
Polohy - Berdyansk
Polohy - Synelnykove
Lozova - Slovyansk@37.62,48.85 - Kramatorsk - Horlivka - Ilovaysk@38.20,47.92 - Taganrog - Rostov
Kharkiv - Izyum@37.26,49.20 - Lyman@37.80,48.99 - Slovyansk
Lyman - Lysychansk - Luhansk - Likhaya@40.17,48.15
Horlivka - Debaltseve@38.41,48.34 - Luhansk - Millerovo
Donetsk - Ilovaysk - Debaltseve
Dzhankoy - Feodosiya@35.38,45.05 - Kerch
Simferopol - Yevpatoriya
Nizhyn - Chernihiv - Homyel
Chernihiv - Ovruch@28.81,51.32 - Korosten
Lviv - Stryi@23.85,49.26 - Mukachevo@22.72,48.44 - Chop@22.20,48.43
Lviv - Ivano-Frankivsk - Kolomyia@25.04,48.53 - Chernivtsi - Suceava
Stryi - Ivano-Frankivsk - Ternopil
Ivano-Frankivsk - Rakhiv@24.20,48.05 - Sighet@23.89,47.93
Tiraspol - Basarabeasca@28.96,46.33 - Reni@28.28,45.46 - Galati
Balti - Slobidka
Chernivtsi - Mohyliv`,

  caucasus: `
Rostov@39.71,47.23 - Bataysk - Tikhoretsk - Kropotkin - Armavir - Nevinnomyssk - Mineralnye Vody@43.13,44.21 - Georgievsk - Prokhladny@44.03,43.76 - Beslan@44.54,43.19 - Grozny - Gudermes@46.10,43.35 - Makhachkala - Derbent - Sumqayt - Baku
Prokhladny - Mozdok - Gudermes
Beslan - Vladikavkaz
Prokhladny - Nalchik
Mineralnye Vody - Pyatigorsk - Kislovodsk
Krasnodar - Kropotkin - Stavropol
Armavir - Maykop - Tuapse - Sochi - Sukhumi - Samtredia@42.34,42.16
Krasnodar - Timashevsk - Starominskaya@39.05,46.53 - Bataysk
Starominskaya - Yeysk
Gudermes - Kizlyar@46.71,43.85 - Astrakhan
Batumi - Samtredia - Kutaisi - Khashuri@43.60,41.99 - Gori@44.11,41.98 - Tbilisi - Ganca - Yevlax - Alat@49.40,39.95 - Baku
Poti - Samtredia
Tbilisi - Vanadzor - Gyumri - Yerevan - Naxcivan - Julfa@45.63,38.96 - Mincivan@46.70,39.03 - Alat
Gyumri - Kars - Sarikamis@42.59,40.33 - Erzurum
Alat - Lankaran
Julfa - Tabriz`,

  siberia: `
Samara - Kinel@50.63,53.22 - Buzuluk - Orenburg - Sol-lletsk - Aqtobe - Oktyabrsk - Embi - Shalqar - Aral - Qazaly - Qyzylorda - Turkistan - Arys - Tashkent
Kinel - Buguruslan - Abdulino@53.65,53.68 - Ufa - Asha - Zlatoust - Miass - Chelyabinsk - Kurgan - Petropavlovsk - Isikul - Omsk
Perm - Kungur - Pervouralsk - Yekaterinburg - Tyumen - Yalutorovsk - Ishim - Nazyvayevsk - Omsk
Perm - Chusovoy - Nizhny Tagil - Nevyansk - Yekaterinburg
Chusovoy - Kizel - Berezniki - Solikamsk
Nizhny Tagil - Serov - Ivdel
Nizhny Tagil - Alapayevsk - Artemovskiy
Yekaterinburg - Artemovskiy - Irbit@63.06,57.68 - Tavda
Yekaterinburg - Kamensk Uralskiy - Shadrinsk - Kurgan
Yekaterinburg - Kyshtym - Chelyabinsk
Chelyabinsk - Troitsk - Kartaly - Orsk
Kartaly - Magnitogorsk
Kartaly - Tobol - Esil - Atbasar - Nur-Sultan
Troitsk - Oostanay - Tobol
Orenburg - Mednogorsk - Orsk - Oktyabrsk - Qulsary - Atyrau
Agryz@53.00,56.52 - Izhevsk - Votkinsk
Omsk - Tatarsk - Barabinsk - Novosibirsk - Yurga - Tayga@85.62,56.06 - Anzhero Sudzhensk - Mariinsk - Bogotol - Achinsk - Krasnoyarsk - Kansk - Tayshet - Nizhneudinsk - Tulun - Zima - Cheremkhovo - Angarsk - Irkutsk - Slyudyanka - Babushkin@105.87,51.72 - Ulan-Ude - Petrovsk Zabaykalskiy - Khilok - Chita - Karymskaya@114.35,51.62 - Shilka - Chernyshevsk@117.00,52.52 - Mogocha - Yerofey Pavlovich@121.95,53.97 - Skovorodino - Magdagachi - Shimanovsk - Svobodnyy - Belogorsk - Bureya@129.82,49.80 - Obluchye - Birobidzhan - Khabarovsk - Vyazemskiy - Bikin - Dalnerechensk - Lesozavodsk - Spassk Dalniy - Ussuriysk - Vladivostok
Tayga - Tomsk - Asino
Tatarsk - Slavgorod - Kulunda - Pavlodar
Yurga - Topki - Kemerovo
Topki - Leninsk Kuznetsky - Prokopyevsk - Novokuznetsk - Mundybash - Tashtagol
Novosibirsk - Barnaul - Aleysk - Rubtsovsk - Semey - Ayakoz - Aqtoghay@79.67,46.95 - Ushtobe - Almaty - Otar - Shu - Qulan - Taraz - Shymkent - Arys
Barnaul - Biysk
Rubtsovsk - Oskemen - Ridder
Achinsk - Uzhur - Shira - Abakan
Ulan-Ude - Gusinoozyorsk - Kyakhta
Karymskaya - Borzya - Zabaykalsk@117.33,49.65 - Manzhouli
Borzya - Choybalsan@114.52,48.07
Belogorsk - Blagoveshchensk
Khabarovsk - Komsomolsk na Amure
Ussuriysk - Pogranichny@131.38,44.40 - Suifenhe@131.15,44.40
Ussuriysk - Kraskino@130.78,42.71
Vladivostok - Partizansk - Nakhodka
Korsakov - Yuzhno Sakhalinsk - Dolinsk - Makarov - Poronaysk
Yuzhno Sakhalinsk - Kholmsk - Nevelsk
Tashkent - Khavast@68.83,40.22 - Jizzax - Samarkand - Navoi - Kogon - Türkmenabat - Mary - Tejen - Ashgabat - Serdar - Balkanabat - Türkmenbasy
Mary - Serhetabat@62.34,35.28
Kogon - Qarshi - Termiz - Dushanbe
Khavast - Khujand - Qoqon - Fargona - Andijan - Jalal Abad
Qoqon - Namangan - Andijan
Andijan - Osh
Qulan - Bishkek - Tokmak
Petropavlovsk - Kokshetau - Makinsk - Nur-Sultan - Osakarovka - Qaraghandy - Aqadyr - Balqash
Aqadyr - Atasu - Zhezqazghan
Dudinka - Norilsk`,

  scandinavia: `
København - Roskilde - Ringsted@11.79,55.44 - Korsør@11.14,55.33
Nyborg@10.79,55.31 - Odense - Middelfart@9.75,55.50 - Fredericia@9.75,55.57 - Vejle - Aarhus@10.20,56.15 - Randers@10.04,56.46 - Aalborg - Frederikshavn
Fredericia - Kolding@9.47,55.49 - Padborg@9.36,54.82
Kolding - Esbjerg - Ribe@8.77,55.33 - Tønder@8.86,54.94
Esbjerg - Holstebro@8.62,56.36 - Struer@8.59,56.49 - Thisted@8.69,56.96
Struer - Viborg - Randers
Vejle - Herning@8.97,56.14 - Holstebro
København - Helsingør@12.59,56.03
København - Hillerød
Ringsted - Næstved@11.76,55.23 - Vordingborg@11.91,55.01 - Nykøbing@11.87,54.77 - Gedser@11.93,54.58
Roskilde - Kalundborg@11.09,55.68
Odense - Svendborg
Oslo - Honefoss@10.26,60.17 - Geilo@8.21,60.53 - Vossavangen - Bergen
Drammen - Honefoss
Oslo - Drammen - Kongsberg@9.65,59.67 - Kristiansand - Egersund@6.00,58.45 - Stavanger
Drammen - Tønsberg - Skien
Oslo - Hamar - Lillehammer - Otta@9.53,61.77 - Dombås@9.12,62.07 - Støren@10.29,63.04 - Trondheim
Dombås - Åndalsnes@7.69,62.57
Hamar - Elverum@11.56,60.88 - Røros@11.39,62.57 - Støren
Trondheim - Steinkjer - Grong@12.31,64.46 - Mosjøen@13.19,65.84 - Mo i Rana
Trondheim - Storlien@12.10,63.32 - Ostersund
Oslo - Moss - Halden@11.39,59.12 - Trollhattan
Oslo - Kongsvinger@12.00,60.19 - Arvika@12.59,59.65 - Karlstad
Kongsvinger - Elverum
Oslo - Gjøvik
Stockholm - Södertälje@17.63,59.20 - Katrineholm@16.21,59.00 - Hallsberg@15.11,59.07 - Skövde@13.85,58.39 - Falköping@13.55,58.17 - Göteborg
Katrineholm - Norrköping - Linköping - Nässjö@14.70,57.65 - Alvesta@14.56,56.90 - Hässleholm@13.77,56.16 - Malmö - Trelleborg@13.16,55.38
Södertälje - Nyköping - Norrköping
Malmö - Helsingborg - Halmstad - Varberg@12.25,57.11 - Göteborg
Göteborg - Trollhattan - Åmål@12.70,59.05 - Karlstad
Karlstad - Kristinehamn@14.11,59.31 - Hallsberg
Kristinehamn - Ludvika@15.19,60.15 - Falun
Hallsberg - Örebro - Frövi@15.37,59.47 - Avesta@16.17,60.15 - Gävle
Stockholm - Västerås - Örebro
Stockholm - Uppsala - Gävle - Bollnäs - Ånge@15.66,62.52 - Bräcke@15.42,62.75 - Långsele@17.07,63.18 - Vännäs@19.75,63.91 - Bastuträsk@20.03,64.79 - Boden@21.69,65.82 - Gällivare@20.65,67.13 - Kiruna - Abisko@18.83,68.35 - Narvik
Bastuträsk - Skellefteå
Boden - Luleå
Boden - Haparanda@24.14,65.83 - Kemi
Vännäs - Umeå
Bräcke - Ostersund
Ånge - Sundsvall - Harnosand - Långsele
Gävle - Söderhamn@17.06,61.30 - Sundsvall
Nässjö - Jönköping - Falköping
Nässjö - Oskarshamn@16.45,57.26
Alvesta - Växjö - Kalmar
Alvesta - Halmstad
Hässleholm - Kristianstad - Karlskrona - Växjö
Göteborg - Borås - Alvesta
Hässleholm - Helsingborg
Uppsala - Avesta - Borlänge - Mora@14.54,61.00 - Sveg@14.36,62.03 - Ostersund - Vilhelmina@16.66,64.62 - Storuman@17.12,65.10 - Arvidsjaur@19.18,65.59 - Jokkmokk@19.83,66.61 - Gällivare
Storuman - Vännäs
Borlänge - Falun - Gävle
Helsinki - Riihimäki@24.77,60.74 - Hämeenlinna - Toijala@23.87,61.17 - Tampere - Haapamäki@24.46,62.25 - Seinäjoki@22.84,62.79 - Kokkola - Ylivieska@24.55,64.07 - Oulu - Kemi - Rovaniemi - Kemijärvi - Salla@28.67,66.83 - Kandalaksha
Helsinki - Karis@23.66,60.07 - Turku - Toijala
Tampere - Pori
Seinäjoki - Vaasa
Riihimäki - Lahti - Kouvola - Lappeenranta - Vyborg
Kouvola - Kotka@26.95,60.47
Kouvola - Mikkeli - Pieksämäki@27.16,62.30 - Kuopio - Iisalmi@27.19,63.56 - Kajaani@27.73,64.22 - Oulu
Haapamäki - Jyväskylä - Pieksämäki
Ylivieska - Iisalmi
Vyborg - Imatra@28.77,61.17 - Sortavala@30.69,61.70 - Joensuu - Nurmes@29.13,63.54 - Kajaani`,

  bohemia: `
Dresden - Decin@14.20,50.78 - Usti Nad Labem - Prague
Usti Nad Labem - Komotau@13.42,50.46 - Karlsbad@12.87,50.23 - Eger@12.37,50.08 - Pizen
Prague - Pizen
Prague - Komotau
Pizen - Klatovy@13.30,49.40 - Regen@13.13,48.97 - Straubing@12.57,48.88
Pizen - Ceske Budejovice
Prague - Tabor@14.66,49.41 - Ceske Budejovice - Linz
Tabor - Gmünd@14.98,48.77 - Vienna
Ceske Budejovice - Gmünd
Prague - Kolin@15.20,50.03 - Pardubice - Ceska Trebova@16.45,49.90 - Brno - Breclav@16.88,48.76 - Vienna
Ceska Trebova - Olomouc - Prerov@17.45,49.45 - Ostrava - Oderberg@18.33,49.91
Prerov - Breclav - Bratislava
Prerov - Brno
Kolin - Deutschbrod@15.58,49.60 - Jihlava - Znojmo@16.05,48.86 - Vienna
Deutschbrod - Brno
Tabor - Jihlava
Pardubice - Hradec Kralove - Liberec - Görlitz@14.99,51.15
Hradec Kralove - Waldenburg@16.28,50.77
Prague - Hradec Kralove
Prague - Turnov@15.16,50.59 - Liberec - Decin
Glatz@16.66,50.44 - Ceska Trebova
Olomouc - Jägerndorf@17.70,50.09 - Neisse@17.33,50.47
Oderberg - Zilina - Vrutky@18.92,49.11 - Poprad@20.30,49.06 - Kosice - Chop@22.20,48.43
Bratislava - Trnava - Trencin@18.04,48.89 - Zilina
Brno - Trencin
Vrutky - Banska Bystrica - Zvolen - Filakovo@19.82,48.27 - Salgotarjan - Hatvan@19.68,47.67
Filakovo - Roznava@20.53,48.66 - Kosice
Bratislava - Galanta@17.73,48.19 - Sturovo@18.72,47.80 - Vac - Budapest
Galanta - Nitra@18.08,48.31 - Zvolen
Kosice - Presov
Vienna - Sankt Pölten@15.62,48.20 - Linz - Wels@14.03,48.16 - Salzburg - Bischofshofen@13.22,47.42 - Zell@12.80,47.32 - Wörgl@12.07,47.49 - Innsbruck - Landeck@10.57,47.14 - Bludenz@9.82,47.15 - Feldkirch@9.60,47.24 - Bregenz
Wels - Passau
Bischofshofen - Villach@13.85,46.61 - Tarvisio@13.58,46.50 - Udine
Villach - Jesenice@14.05,46.43 - Ljubljana
Jesenice - Gorizia@13.62,45.94 - Trieste
Vienna - Wiener Neustadt - Bruck@15.27,47.41 - Graz - Maribor - Zidani Most@15.17,46.08 - Ljubljana
Bruck - Leoben@15.09,47.38 - Judenburg@14.66,47.17 - Klagenfurt - Villach - Lienz@12.77,46.83 - Franzensfeste@11.61,46.79
Leoben - Selzthal@14.31,47.55 - Bischofshofen
Linz - Selzthal
Sankt Pölten - Leoben
Maribor - Klagenfurt
Wiener Neustadt - Sopron@16.59,47.68 - Szombathely
Vienna - Hegyeshalom@17.16,47.91 - Gyor
Vienna - Bratislava - Hegyeshalom
Graz - Szombathely`,

  alps: `
Basel - Olten@7.90,47.35 - Luzern - Erstfeld@8.65,46.82 - Airolo@8.61,46.53 - Bellinzona - Lugano - Como - Milan
Olten - Bern - Thun@7.63,46.76 - Brig@7.99,46.32 - Domodossola@8.29,46.12 - Milan
Geneva - Lausanne - Montreux@6.91,46.43 - Sion - Brig
Lausanne - Fribourg - Bern
Lausanne - Neuchatel - Biel - Solothurn - Olten - Aarau - Zurich - Winterthur@8.72,47.50 - Saint Gallen - Bregenz
Winterthur - Schaffhausen
Winterthur - Romanshorn@9.38,47.57
Basel - Zurich
Basel - Delemont - Biel - Bern
Zurich - Sargans@9.44,47.05 - Chur - Sankt Moritz@9.84,46.50
Sargans - Feldkirch@9.60,47.24
Luzern - Zug - Zurich
Lausanne - Vallorbe@6.38,46.71 - Dole@5.49,47.09
Neuchatel - Pontarlier@6.36,46.90 - Dole`,

  france: `
Paris - Creil@2.47,49.26 - Amiens - Abbeville@1.83,50.11 - Boulogne@1.61,50.73 - Calais
Amiens - Arras - Douai@3.08,50.37 - Lille - Gent
Arras - Hazebrouck@2.53,50.72 - Dunkirk@2.38,51.04
Lille - Hazebrouck - Calais - Dunkirk
Creil - Saint-Quentin@3.29,49.85 - Maubeuge@3.97,50.28 - Charleroi - Namur - Liege
Saint-Quentin - Cambrai@3.24,50.17 - Douai
Maubeuge - Mons - Brussels
Douai - Valenciennes@3.52,50.36 - Mons
Lille - Valenciennes - Hirson@4.08,49.92 - Charleville@4.72,49.77 - Sedan@4.94,49.70 - Longuyon@5.60,49.44 - Thionville@6.17,49.36 - Metz
Longuyon - Metz
Amiens - Laon@3.62,49.56 - Reims - Chalons on the Marne@4.36,48.96 - Chaumont@5.14,48.11 - Dijon
Paris - Soissons@3.32,49.38 - Laon - Hirson
Paris - Meaux@2.88,48.96 - Epernay@3.96,49.04 - Chalons on the Marne - Bar-le-Duc@5.16,48.77 - Toul@5.89,48.68 - Nancy - Sarrebourg@7.05,48.73 - Strasbourg
Epernay - Reims - Charleville - Namur
Reims - Verdun@5.38,49.16 - Metz
Paris - Troyes - Chaumont - Vesoul@6.15,47.62 - Belfort@6.86,47.64 - Mulhouse - Basel
Metz - Nancy - Epinal@6.45,48.17 - Belfort
Toul - Neufchateau@5.70,48.36 - Dijon
Neufchateau - Chaumont
Metz - Luxembourg
Metz - Saarbrücken
Metz - Sarrebourg
Strasbourg - Colmar@7.36,48.08 - Mulhouse
Strasbourg - Offenburg@7.95,48.47
Belfort - Besancon - Dole@5.49,47.09 - Dijon
Besancon - Bourg@5.23,46.20 - Lyon
Paris - Melun - Sens@3.28,48.20 - Laroche@3.52,47.97 - Dijon - Chalon on the Saone@4.85,46.78 - Macon@4.83,46.31 - Lyon - Valence@4.89,44.93 - Avignon@4.81,43.95 - Arles@4.63,43.68 - Marseille - Toulon - Nice - Ventimiglia@7.61,43.79
Laroche - Auxerre - Nevers
Sens - Troyes
Macon - Bourg - Amberieu@5.36,45.96 - Chambery@5.92,45.57 - Modane@6.65,45.20 - Turin
Lyon - Amberieu
Amberieu - Bellegarde@5.82,46.11 - Geneva
Chambery - Annecy - Geneva
Lyon - Grenoble - Chambery
Grenoble - Valence
Grenoble - Gap@6.08,44.56 - Sisteron@5.94,44.20 - Aix-en-Provence - Marseille
Valence - Gap
Lyon - Saint-Etienne - Roanne - Vichy
Lyon - Roanne - Moulins@3.33,46.57
Saint-Etienne - Le Puy@3.88,45.04 - Langeac@3.49,45.10
Paris - Montargis@2.73,48.00 - Nevers - Moulins - Vichy - Clermont-Ferrand - Langeac - Ales@4.08,44.13 - Nimes
Nevers - Chalon on the Saone
Moulins - Montlucon@2.60,46.34 - Limoges
Clermont-Ferrand - Montlucon - Bourges
Clermont-Ferrand - Neussargues@2.98,45.13 - Millau@3.08,44.10 - Beziers
Neussargues - Aurillac@2.44,44.93 - Figeac@2.03,44.61 - Toulouse
Paris - Orleans - Vierzon@2.07,47.22 - Chateauroux@1.69,46.81 - Limoges - Brive - Cahors@1.44,44.45 - Montauban@1.35,44.02 - Toulouse
Brive - Figeac
Brive - Clermont-Ferrand
Tours - Vierzon - Bourges - Nevers
Orleans - Blois@1.33,47.59 - Tours - Poitier - Angouleme@0.16,45.65 - Bordeaux - Dax@-1.05,43.71 - Bayonne@-1.48,43.49 - San Sebastian
Orleans - Montargis
Dax - Pau@-0.37,43.30 - Tarbes - Toulouse
Bayonne - Pau
Bordeaux - Agen - Montauban
Toulouse - Carcassonne@2.35,43.21 - Narbonne@3.00,43.18 - Beziers - Montpellier - Nimes - Arles
Nimes - Avignon
Narbonne - Perpignan - Portbou@3.14,42.44 - Girona@2.82,41.98 - Barcelona
Toulouse - Foix@1.61,42.97 - Puigcerda@1.93,42.43 - Vic@2.25,41.93 - Barcelona
Limoges - Poitier
Limoges - Perigueux@0.72,45.18 - Bordeaux
Limoges - Angouleme - Saintes@-0.63,45.75
Brive - Perigueux - Agen
Poitier - Niort@-0.46,46.32 - La Rochelle - Saintes - Bordeaux
Niort - Saintes
La Rochelle - La Roche-sur-Yon@-1.43,46.67 - Nantes
Tours - Bressuire@-0.49,46.84 - La Roche-sur-Yon
Paris - Chartres@1.49,48.45 - Le Mans - Laval@-0.77,48.07 - Rennes - St.-Brieuc - Morlaix@-3.83,48.58 - Brest
Chartres - Orleans
Le Mans - Angers - Nantes - Saint-Nazaire@-2.21,47.28
Tours - Angers
Tours - Le Mans - Alencon@0.09,48.43 - Argentan@-0.02,48.74 - Caen
Nantes - Redon@-2.08,47.65 - Vannes@-2.76,47.66 - Lorient - Quimper@-4.10,48.00 - Brest
Rennes - Redon
Rennes - Saint-Malo@-1.98,48.62
Rennes - Avranches@-1.36,48.69 - Coutances@-1.44,49.05 - Saint-Lô@-1.09,49.12 - Bayeux@-0.70,49.28
Paris - Mantes@1.72,48.99 - Rouen - Le Havre
Mantes - Evreux@1.15,49.02 - Lisieux@0.23,49.15 - Caen - Bayeux - Carentan@-1.24,49.30 - Cherbourg
Rouen - Dieppe
Rouen - Amiens
Rouen - Lisieux
Paris - Beauvais@2.08,49.43 - Le Treport@1.38,50.05
Paris - Dreux@1.37,48.74 - Argentan - Vire@-0.89,48.84 - Granville@-1.58,48.84
Evreux - Dreux - Chartres
Bastia - Corte@9.15,42.31 - Ajaccio`,

  lowlands: `
Brussels - Antwerpen - Roosendaal@4.47,51.53 - Dordrecht@4.67,51.81 - Rotterdam - The Hague - Haarlem - Amsterdam
Roosendaal - Middelburg - Vlissingen@3.60,51.46
Roosendaal - Breda@4.78,51.59 - Tilburg@5.09,51.56 - Eindhoven - Venlo@6.17,51.37
Tilburg - 's-Hertogenbosch - Nijmegen@5.86,51.84
Dordrecht - Breda
Eindhoven - 's-Hertogenbosch - Utrecht - Amsterdam
Eindhoven - Roermond@5.99,51.19 - Maastricht - Liege
Venlo - Roermond
Utrecht - Arnhem - Nijmegen - Venlo
Rotterdam - Gouda@4.71,52.02 - Utrecht - Amersfoort@5.39,52.16 - Zwolle - Meppel@6.19,52.70 - Assen - Groningen
The Hague - Gouda
Meppel - Leeuwarden - Groningen
Amersfoort - Apeldoorn@5.97,52.21 - Deventer@6.16,52.25 - Hengelo@6.79,52.26
Zwolle - Deventer - Arnhem
Amsterdam - Amersfoort
Haarlem - Alkmaar@4.75,52.63 - Den Helder@4.76,52.94
Brussels - Gent - Brugge - Ostend@2.93,51.22
Brussels - Leuven@4.70,50.88 - Liege - Aachen@6.08,50.78
Brussels - Namur - Libramont@5.38,49.92 - Arlon - Luxembourg
Libramont - Bastogne@5.72,50.00
Brussels - Mons
Brussels - Charleroi
Charleroi - Hirson@4.08,49.92
Brugge - Kortrijk@3.26,50.83 - Lille
Gent - Kortrijk
Antwerpen - Gent
Antwerpen - Hasselt - Liege
Hasselt - Maastricht
Brussels - Tournai@3.39,50.60 - Lille
Tournai - Mons
Liege - Trois-Ponts@5.87,50.37 - Diekirch - Luxembourg
Liege - Marloie@5.31,50.20
Arlon - Longuyon@5.60,49.44`,

  britain: `
London - Watford@-0.40,51.66 - Rugby@-1.26,52.37 - Stafford@-2.12,52.81 - Crewe@-2.43,53.09 - Preston@-2.71,53.76 - Lancaster@-2.80,54.05 - Carlisle - Carstairs@-3.67,55.69 - Glasgow
Carstairs - Edinburgh
Rugby - Coventry - Birmingham - Wolverhampton@-2.12,52.59 - Stafford
Crewe - Chester - Holyhead@-4.63,53.31
Crewe - Manchester - Preston
Crewe - Liverpool
Crewe - Shrewsbury@-2.74,52.71 - Hereford@-2.71,52.06 - Newport@-3.00,51.59
London - Peterborough - Grantham@-0.64,52.91 - Doncaster@-1.14,53.52 - York - Darlington@-1.55,54.52 - Newcastle - Berwick@-2.01,55.77 - Edinburgh
Doncaster - Leeds
Doncaster - Hull@-0.35,53.74
Leeds - Hull
Leeds - York - Scarborough
Scarborough - Hull
York - Middlesbrough - Sunderland - Newcastle
Darlington - Middlesbrough
Newcastle - Carlisle
Leeds - Settle@-2.28,54.07 - Carlisle - Dumfries - Kilmarnock@-4.50,55.61 - Glasgow
London - Luton - Bedford@-0.47,52.13 - Leicester - Nottingham - Sheffield - Leeds
Leicester - Derby@-1.46,52.91 - Sheffield
Derby - Manchester
Nottingham - Derby - Stoke - Crewe
Sheffield - Manchester
Sheffield - Doncaster
Leeds - Bradford - Manchester - Liverpool
Stafford - Stoke - Manchester
Derby - Birmingham - Gloucester@-2.24,51.87 - Bristol
London - Reading - Swindon@-1.79,51.57 - Bath - Bristol - Taunton@-3.10,51.02 - Exeter - Plymouth - Truro@-5.06,50.26 - Penzance
Reading - Westbury@-2.20,51.27 - Taunton
Swindon - Newport - Cardiff - Swansea - Carmarthen@-4.31,51.85 - Fishguard@-4.98,52.00
Swindon - Gloucester - Newport
Bristol - Newport
Reading - Oxford - Birmingham
Oxford - Worcester@-2.22,52.19 - Hereford
Worcester - Birmingham
Oxford - Bedford - Cambridge
London - Basingstoke@-1.09,51.27 - Southampton - Bournemouth - Weymouth@-2.45,50.62
Reading - Basingstoke - Salisbury@-1.80,51.07 - Exeter
Bath - Westbury - Salisbury - Southampton
Westbury - Weymouth
London - Guildford@-0.58,51.24 - Portsmouth - Southampton
Portsmouth - Brighton - Hastings@0.57,50.86 - Ashford@0.87,51.15
London - Brighton
London - Ashford - Dover
Ashford - Ramsgate@1.41,51.34
London - Chatham@0.52,51.38 - Canterbury@1.08,51.28 - Dover
Chatham - Ramsgate - Dover
London - Colchester@0.90,51.89 - Ipswich - Norwich
London - Southend-on-Sea
London - Cambridge - Ely@0.26,52.40 - King's Lynn@0.40,52.75
Ely - Norwich - Great Yarmouth@1.73,52.61
Ipswich - Great Yarmouth
Ely - Peterborough - Leicester - Birmingham
Ipswich - Bury Saint Edmunds@0.72,52.25 - Cambridge
Peterborough - Lincoln@-0.54,53.23 - Doncaster
Peterborough - Boston@-0.02,52.98 - Grimsby@-0.08,53.57 - Lincoln
Grantham - Nottingham
Lincoln - Nottingham
Doncaster - Grimsby
Shrewsbury - Aberystwyth@-4.08,52.41
Wolverhampton - Shrewsbury - Chester
Preston - Blackpool
Lancaster - Barrow@-3.22,54.11 - Workington@-3.55,54.64 - Carlisle
Exeter - Barnstaple@-4.06,51.08
Edinburgh - Glasgow
Edinburgh - Kirkcaldy@-3.16,56.11 - Dundee - Aberdeen - Inverness - Wick
Glasgow - Stirling@-3.94,56.12 - Perth - Inverness
Edinburgh - Stirling
Kirkcaldy - Perth - Dundee
Glasgow - Fort William - Mallaig@-5.83,57.01
Stirling - Oban@-5.47,56.41
Inverness - Kyle of Lochalsh@-5.70,57.29
Glasgow - Ayr - Stranraer@-5.03,54.90 - Dumfries
Edinburgh - Hawick@-2.79,55.42 - Carlisle
Dublin - Drogheda - Dundalk - Portadown@-6.44,54.42 - Belfast
Portadown - Omagh - Londonderry/Derry
Belfast - Ballymena@-6.28,54.86 - Coleraine@-6.67,55.13 - Londonderry/Derry
Dublin - Mullingar@-7.34,53.53 - Athlone@-7.94,53.42 - Galway
Athlone - Westport@-9.52,53.80
Mullingar - Sligo
Dublin - Portlaoise@-7.30,53.03 - Limerick Junction@-8.20,52.50 - Mallow@-8.65,52.13 - Cork
Mallow - Killarney - Tralee
Limerick Junction - Limerick - Athenry@-8.75,53.30 - Sligo
Limerick Junction - Waterford - Wexford@-6.46,52.34 - Dublin
Portlaoise - Kilkenny - Waterford
Dundalk - Enniskillen@-7.64,54.34 - Omagh`,

  italy: `
Milan - Piacenza@9.70,45.05 - Parma - Modena - Bologna - Rimini@12.57,44.06 - Ancona - Pescara - Termoli@15.00,41.99 - Foggia - Barletta - Bari - Brindisi - Lecce
Bologna - Florence - Arezzo - Chiusi@11.95,43.02 - Orte@12.39,42.46 - Rome
Florence - Pisa - Livorno
Genoa - La Spezia@9.84,44.11 - Pisa - Livorno - Grosseto@11.11,42.76 - Civitavecchia - Rome
Parma - La Spezia
Rome - Formia@13.61,41.26 - Naples
Rome - Cassino@13.83,41.49 - Caserta - Naples
Naples - Salerno - Sapri@15.63,40.08 - Paola@16.04,39.36 - Vibo Valentia - Reggio di Calabria
Messina - Catania - Siracusa - Ragusa - Gela@14.25,37.08 - Agrigento@13.58,37.31 - Palermo
Messina - Palermo - Trapani@12.52,38.01 - Marsala
Catania - Caltanissetta@14.06,37.49 - Palermo
Salerno - Potenza - Metaponto@16.80,40.37 - Taranto
Bari - Taranto - Brindisi
Metaponto - Sibari@16.45,39.74 - Crotone - Catanzaro - Reggio di Calabria
Sibari - Cosenza@16.25,39.30 - Paola
Foggia - Benevento - Caserta
Foggia - Potenza
Rome - Avezzano@13.43,42.03 - Sulmona@13.93,42.05 - Pescara
Orte - Terni@12.65,42.56 - Foligno@12.70,42.95 - Ancona
Foligno - Perugia - Chiusi
Terni - L'Aquila - Sulmona - Isernia@14.23,41.59 - Caserta
Isernia - Campobasso - Benevento
Campobasso - Termoli
Chiusi - Siena - Florence
Siena - Grosseto
Florence - Faenza@11.88,44.29
Bologna - Ferrara - Padua@11.88,45.41 - Venice - Treviso - Udine - Gorizia@13.62,45.94 - Trieste
Venice - Portogruaro@12.84,45.78 - Trieste
Bologna - Verona - Trento - Bolzano - Franzensfeste@11.61,46.79 - Innsbruck
Bolzano - Merano@11.16,46.67
Milan - Bergamo - Brescia@10.22,45.54 - Verona - Vicenza@11.55,45.55 - Padua
Mantua@10.79,45.16 - Verona
Modena - Mantua - Cremona@10.02,45.13 - Milan
Brescia - Cremona - Piacenza
Milan - Pavia@9.15,45.19 - Voghera@9.01,44.99 - Genoa
Turin - Novara - Milan
Turin - Asti - Alessandria@8.61,44.91 - Voghera - Piacenza
Alessandria - Genoa
Alessandria - Novara - Domodossola@8.29,46.12
Genoa - Savona@8.48,44.31 - Ventimiglia@7.61,43.79
Savona - Turin
Turin - Cuneo@7.55,44.39 - Ventimiglia
Turin - Aosta
Milan - Lecco@9.39,45.86 - Sondrio@9.87,46.17
Ferrara - Ravenna - Rimini
Bologna - Ravenna
Treviso - Belluno@12.22,46.14
Trieste - Pula
Trieste - Pivka@14.20,45.68 - Ljubljana
Pivka - Rijeka
Cagliari - Oristano@8.59,39.90 - Macomer@8.78,40.26 - Chilivani@8.94,40.61 - Olbia
Chilivani - Sassari
Cagliari - Iglesias@8.54,39.31`,

  iberia: `
Madrid - Avila@-4.70,40.66 - Medina del Campo@-4.91,41.31 - Valladolid - Venta de Banos@-4.49,41.92 - Burgos - Miranda@-2.95,42.69 - Vitoria - San Sebastian
Madrid - Segovia@-4.12,40.95 - Medina del Campo
Miranda - Bilbao
Bilbao - Santander
Bilbao - San Sebastian
Miranda - Logrono - Zaragoza
Venta de Banos - Palencia@-4.53,42.01 - Leon - Oviedo - Gijon
Palencia - Santander
Leon - Astorga@-6.05,42.46 - Ponferrada@-6.60,42.55 - Monforte@-7.51,42.52 - Lugo@-7.56,43.01 - La Coruna
Monforte - Ourense - Vigo
Vigo - Santiago de Compostela - La Coruna
Vigo - Viana Do Castelo - Porto
Medina del Campo - Salamanca - Ciudad Rodrigo@-6.53,40.60 - Guarda - Coimbra
Medina del Campo - Zamora@-5.75,41.50
Astorga - Zamora - Salamanca - Plasencia@-6.09,40.03 - Caceres@-6.37,39.47 - Merida - Zafra@-6.42,38.42 - Seville
Madrid - Guadalajara - Calatayud@-1.64,41.35 - Zaragoza - Lerida@0.62,41.62 - Manresa@1.83,41.73 - Barcelona
Zaragoza - Caspe@-0.04,41.24 - Reus@1.11,41.15 - Tarragona - Barcelona
Lerida - Tarragona
Calatayud - Teruel@-1.11,40.34 - Sagunto@-0.27,39.68
Tarragona - Tortosa@0.52,40.81 - Castello - Sagunto - Valencia
Valencia - La Encina@-0.98,38.73 - Alicante - Murcia
Madrid - Aranjuez@-3.60,40.03 - Alcazar@-3.21,39.39 - Albacete - La Encina
Albacete - Hellin@-1.70,38.51 - Murcia - Cartagena
Alcazar - Manzanares@-3.37,39.00 - Linares - Cordoba - Seville - Cadiz
Linares - Guadix@-3.14,37.30 - Almeria
Linares - Jaen - Bobadilla@-4.73,37.04
Guadix - Granada - Bobadilla - Seville
Murcia - Lorca - Guadix
Cordoba - Bobadilla - Malaga
Bobadilla - Ronda@-5.17,36.74 - Algeciras
Manzanares - Ciudad Real@-3.93,38.99 - Almorchon@-5.09,38.69 - Merida - Badajoz
Cordoba - Almorchon
Aranjuez - Toledo
Madrid - Talavera@-4.83,39.96 - Plasencia
Caceres - Valencia de Alcantara@-7.24,39.41 - Abrantes@-8.20,39.46
Aranjuez - Cuenca@-2.14,40.07
Seville - Huelva - Zafra
Zaragoza - Pamplona - Alsasua@-2.17,42.89 - Vitoria
Zaragoza - Huesca@-0.41,42.14 - Canfranc@-0.51,42.75 - Pau@-0.37,43.30
Lisbon - Santarem - Entroncamento@-8.47,39.46 - Coimbra - Aveiro - Porto
Entroncamento - Abrantes - Castelo Branco - Covilha - Guarda
Abrantes - Portalegre - Badajoz
Barreiro@-9.07,38.66 - Setubal - Funcheira@-8.38,37.75 - Faro
Barreiro - Evora
Setubal - Beja
Porto - Braga
Porto - Regua@-7.79,41.16 - Barca d'Alva@-6.94,41.03 - Ciudad Rodrigo
Lisbon - Caldas@-9.14,39.40 - Leiria - Coimbra
Funcheira - Portimao
Palma - Inca@2.91,39.72 - Manacor@3.21,39.57`,

  balkans: `
Budapest - Kiskunhalas@19.48,46.43 - Subotica - Novi Sad - Belgrade
Belgrade - Vinkovci@18.80,45.29 - Slavonski Brod - Novska@16.98,45.34 - Zagreb - Zidani Most@15.17,46.08
Zagreb - Karlovac - Rijeka
Karlovac - Knin@16.20,44.04 - Split
Knin - Sibenik
Zagreb - Koprivnica@16.83,46.16 - Gyekenyes@17.00,46.24 - Kaposvar - Dombovar@18.14,46.38 - Budapest
Koprivnica - Osijek
Gyekenyes - Nagykanizsa@16.99,46.45 - Szekesfehervar - Budapest
Maribor - Nagykanizsa - Zalaegerszeg - Szombathely
Zagreb - Sisak@16.37,45.49 - Prijedor - Banja Luka
Novska - Sisak
Slavonski Brod - Doboj@18.09,44.73 - Zenica - Sarajevo - Mostar - Dubrovnik
Doboj - Tuzla
Sarajevo - Uzice@19.85,43.86 - Cacak - Kraljevo@20.69,43.72 - Nis
Vinkovci - Osijek - Pecs - Dombovar
Subotica - Osijek
Belgrade - Lapovo@21.10,44.18 - Nis - Leskovac@21.95,43.00 - Skopje - Veles@21.78,41.72 - Gevgelija@22.50,41.14 - Thessaloniki
Lapovo - Kragujevac - Kraljevo - Mitrovica@20.87,42.89 - Skopje
Belgrade - Pozarevac@21.19,44.62 - Zajecar@22.28,43.90 - Nis
Veles - Bitola - Edessa@22.05,40.80 - Thessaloniki
Skopje - Tetovo
Nis - Pirot@22.59,43.16 - Sofia - Pazardzhik@24.33,42.19 - Plovdiv - Svilengrad@26.20,41.77 - Edirne - Lüleburgaz - Corlu@27.80,41.16 - Istanbul
Belgrade - Vrsac@21.30,45.12 - Timisoara
Szeged - Kikinda@20.46,45.83 - Timisoara
Novi Sad - Zrenjanin - Kikinda
Belgrade - Zrenjanin
Thessaloniki - Katerini - Larissa - Lianokladi@22.36,38.92 - Thebes@23.32,38.33 - Athens
Athens - Corinth@22.93,37.93 - Patra - Pirgos - Kalamata
Corinth - Tripoli@22.38,37.51 - Kalamata
Larissa - Volos
Lianokladi - Lamia
Athens - Piraeus
Thebes - Chalkida
Thessaloniki - Seres - Drama@24.15,41.15 - Xanthi - Komatini - Alexandroupoli - Edirne
Sofia - Pernik - Kyustendil
Pernik - Blagoevgrad@23.09,42.02
Sofia - Mezdra@23.71,43.14 - Pleven - Gorna Oryahovitsa@25.70,43.13 - Shumen - Varna
Gorna Oryahovitsa - Ruse
Gorna Oryahovitsa - Turnovo - Stara Zagora - Khaskovo - Momchilgrad@25.41,41.53
Plovdiv - Stara Zagora - Yambol@26.50,42.48 - Burgas
Yambol - Sliven
Plovdiv - Karlovo@24.80,42.64
Mezdra - Vratsa - Montana - Vidin@22.87,43.99
Ruse - Razgrad - Shumen
Varna - Dobrich - Medgidia@28.27,44.25
Bucharest - Ploiesti - Brasov - Sighisoara@24.79,46.22 - Copsa Mica@24.23,46.11 - Teius@23.68,46.20 - Cluj-Napoca - Oradea - Puspokladany@21.12,47.32 - Szolnok
Teius - Alba Lulia - Deva - Arad - Bekescsaba - Szolnok
Arad - Timisoara - Caransebes@22.22,45.41 - Orsova@22.40,44.72 - Drobeta-Turnu Severin - Craiova - Slatina - Pitesti - Bucharest
Timisoara - Resita
Craiova - Rosiori@24.98,44.11 - Alexandria - Bucharest
Slatina - Rosiori
Bucharest - Giurgiu
Bucharest - Fetesti@27.83,44.38 - Medgidia - Constanta
Ploiesti - Buzau - Focsani - Marasesti@27.23,45.88 - Adjud@27.18,46.10 - Bacau - Roman@26.92,46.92 - Pascani@26.72,47.25 - Suceava
Pascani - Iasi - Vaslui - Barlad@27.67,46.23 - Tecuci@27.43,45.85 - Galati
Tecuci - Marasesti
Buzau - Braila - Galati
Braila - Fetesti
Adjud - Miercurea Cuic
Bacau - Piatra-Neamt
Brasov - Sfintu-Gheorghe - Miercurea Cuic - Deda@24.89,46.94 - Dej@23.88,47.14 - Cluj-Napoca
Dej - Baia Mare - Satu Mare - Debrecen
Dej - Bistrita - Vatra Dornei@25.36,47.35 - Suceava
Satu Mare - Oradea - Arad
Satu Mare - Chop@22.20,48.43
Deda - Tirgu Mures - Teius
Brasov - Sibiu - Rimnicu Vilcea - Slatina
Sibiu - Copsa Mica
Sibiu - Alba Lulia
Deva - Petrosani@23.37,45.42
Craiova - Tirgu Jiu@23.28,45.04
Budapest - Tatabanya - Gyor - Hegyeshalom@17.16,47.91
Budapest - Hatvan@19.68,47.67 - Fuzesabony@20.41,47.75 - Miskolc - Kosice
Fuzesabony - Eger@20.37,47.90
Hatvan - Szolnok
Miskolc - Nyiregyhaza - Debrecen - Puspokladany
Miskolc - Satoraljaujhely@21.66,48.40 - Chop
Nyiregyhaza - Chop
Budapest - Cegled@19.80,47.17 - Szolnok
Cegled - Kecskemet - Szeged - Subotica
Kiskunhalas - Szeged - Bekescsaba - Debrecen
Szekesfehervar - Veszprem - Celldomolk@17.15,47.26 - Szombathely
Gyor - Celldomolk - Nagykanizsa
Gyor - Sopron@16.59,47.68
Szekesfehervar - Szekszard - Baja@18.96,46.18 - Kiskunhalas`,

  turkey: `
Haydarpasa@29.05,41.00 - Izmit - Adapazari - Bilecik - Eskisehir - Polatli - Ankara - Kirikkale - Yerkoy@34.47,39.64 - Kayseri - Sivas - Divrigi@38.12,39.37 - Erzincan - Erzurum
Eskisehir - Kutahya - Afyon - Aksehir@31.42,38.36 - Konya - Karaman - Ulukisla@34.48,37.54 - Adana - Osmaniye@36.25,37.07 - Fevzipasa@36.66,37.10 - Aleppo
Ulukisla - Nigde - Kayseri
Izmir - Manisa - Usak - Afyon
Manisa - Balikesir - Kutahya
Balikesir - Bandirma@27.97,40.34
Izmir - Aydin - Denizli - Dinar@30.16,38.07 - Afyon
Dinar - Isparta
Kirikkale - Cankiri - Karabuk - Zonguldak
Samsun - Amasya - Sivas
Fevzipasa - Malatya - Elazig
Malatya - Diyarbakir - Batman - Kurtalan@41.70,37.93
Malatya - Divrigi
Adana - Icel
Osmaniye - Iskenderun`,

  levant: `
Aleppo - Jarabulus@38.01,36.82 - Tel Abyad@38.95,36.70 - Al Qamishli - Mosul - Baiji@43.49,34.93 - Baghdad
Aleppo - Hamah - Homs - Rayak@35.99,33.85 - Damascus - Dar'a - Al Mafraq - Amman - Ma'an
Homs - Tripoli in Lebanon@35.85,34.43 - Beirut - Haifa - Lydda@34.89,31.95 - Gaza City - El Arish - Qantara@32.33,30.85
Beirut - Rayak
Lydda - Jerusalem
Haifa - Dar'a
Baghdad - Al Hillah - Ad Diwaniyah - As Samawah - An Nasiriyah - Basra
Baghdad - Baqubah - Kirkuk
Baqubah - Khanaqin@45.38,34.35
Bandar Shah@54.07,36.90 - Sari - Garmsar@52.34,35.22 - Tehran - Qom - Arak - Dorud@49.06,33.49 - Dezful - Ahvaz - Bandar Shahpur@49.08,30.45
Ahvaz - Khorramshahr@48.18,30.45
Garmsar - Semnan - Shahrud
Tehran - Qazvin - Zanjan - Mianeh@47.70,37.43
Alexandria - Damanhûr - Tanta - Benha - Cairo - Beni Suef - El Minya - Asyut - Sohag - Qena - Luxor - Isna - Aswan
Benha - Zagazig - Ismaïlia - Qantara - Bur Said
Ismaïlia - Suez
Cairo - Suez
Tanta - El Mansura - Dumyat
Zagazig - El Mansura
Beni Suef - El Faiyum
Alexandria - El Alamein - El Daba - Matruh - Salum - Tobruk@23.94,32.08
Tripoli in Libya@13.18,32.88 - Zuwara
Benghazi@20.07,32.12 - Barce@20.90,32.49`,

  maghreb: `
Casablanca - Rabat - Kenitra - Sidi Kacem@-5.71,34.22 - Meknes - Fez - Taza@-4.01,34.22 - Oujda - Tlimcen - Sidi bel Abbes - Oran
Sidi Kacem - Tangier
Casablanca - Settat - Marrakesh
Settat - Safi
Oran - Relizane@0.56,35.74 - Chlef - Blida - Algiers - Bouira@3.90,36.38 - Setif - Constantine - Guelma@7.43,36.46 - Souk Ahras@7.95,36.29 - Beja@9.18,36.73 - Tunis
Oujda - Bouarfa@-1.96,32.53
Oran - Saida@0.15,34.83 - Sefra - Béchar
Blida - Djelfa
Setif - Bejaia
Constantine - Skikda
Constantine - Batna - Biskra - Touggourt
Annaba - Souk Ahras - Tebessa - Kasserine
Tunis - Bizerte
Tunis - Sousse - Sfax - Gabès
Sfax - Gafsa
Sousse - Kasserine - Gafsa`,

  africa: `
Dakar - Thies - Tambacounda - Kayes - Bamako
Thies - Saint-Louis
Conakry - Kindia - Kankan
Freetown - Bo - Kenema
Abidjan - Dimbokro - Bouake - Bobo Dioulasso
Accra - Koforidua - Kumasi
Takoradi@-1.76,4.90 - Kumasi
Lome - Atakpame
Cotonou - Parakou
Lagos - Abeokuta - Ibadan - Oshogbo - Ilorin - Minna - Kaduna - Zaria - Kano - Nguru
Port Harcourt - Enugu - Makurdi - Kafanchan@8.29,9.58 - Kaduna
Kafanchan - Jos
Zaria - Gusau
Douala - Edea - Yaounde
Douala - Nkongsamba
Pointe-Noire - Loubomo - Brazzaville
Matadi - Kinshasa
Luanda - Malanje
Lobito - Benguela - Huambo - Kuito - Luena - Dilolo - Kolwezi - Likasi - Lubumbashi
Namibe - Lubango
Ilebo - Kananga - Kamina - Likasi
Kindu - Kongolo@27.00,-5.37 - Kabalo - Kalemie
Kisangani - Ubundu@25.48,-0.35
Lubumbashi - Ndola - Kabwe - Lusaka - Livingstone - Bulawayo - Gweru - Harare - Mutare - Beira
Bulawayo - Francistown - Palapye - Gaborone - Mmabatho - Vryburg - Kimberley - De Aar - Beaufort West - Worcester - Cape Town
Beira - Mutarara@35.07,-17.45 - Blantyre - Salima
Maputo - Nelspruit - Pretoria - Johannesburg
Pretoria - Polokwane - Musina
Johannesburg - Kroonstad - Bloemfontein - Middelburg@25.00,-31.50 - Port Elizabeth
Bloemfontein - Queenstown - East London
Bloemfontein - Kimberley
De Aar - Middelburg
Johannesburg - Standerton - Newcastle@29.94,-27.75 - Ladysmith@29.78,-28.56 - Pietermaritzburg - Durban
Ladysmith - Bethlehem - Kroonstad
Johannesburg - Klerksdorp - Kimberley
Johannesburg - Mmabatho
De Aar - Prieska - Upington - Keetmanshoop - Mariental - Windhoek - Karibib - Walvis Bay
Keetmanshoop - Luderitz
Karibib - Otjiwarongo - Tsumeb
Worcester - Oudtshoorn - Port Elizabeth
Durban - Empangeni@31.90,-28.76
Mombasa - Voi - Nairobi - Nakuru - Eldoret - Tororo - Jinja - Kampala
Nakuru - Kisumu
Tororo - Soroti
Dar es Salaam - Morogoro - Dodoma - Tabora - Kigoma
Tabora - Shinyanga - Mwanza
Tanga - Moshi - Arusha
Voi - Moshi
Antananarivo - Moramanga@48.23,-18.95 - Toamasina
Antananarivo - Antsirabe
Fianarantsoa - Manakara@48.00,-22.14
Lumbo@40.67,-15.01 - Nampula
Wadi Halfa - Abu Hamed@33.32,19.53 - Atbara - Khartoum - Wad Medani@33.52,14.40 - Sennar - Kosti - El Obeid
Atbara - Haiya@36.38,18.33 - Port Sudan
Haiya - Kassala - Gedaref - Sennar
Massawa - Asmara - Keren - Agordat@37.88,15.55
Djibouti - Dire Dawa - Awash@40.18,8.99 - Addis Ababa`,

  india: `
Karachi - Hyderabad@68.37,25.38 - Nawabshah - Rohri@68.90,27.69 - Rahim Yar Khan - Bahawalpur - Multan - Sahiwal - Lahore - Gujranwala - Gujrat - Rawalpindi - Peshawar
Rohri - Sukkur - Jacobabad@68.44,28.28 - Sibi@67.88,29.54 - Quetta - Chaman
Quetta - Dalbandin@64.41,28.89 - Zahedan
Sukkur - Larkana - Dadu@67.78,26.73 - Karachi
Hyderabad - Mirpur Khas - Barmer@71.38,25.75 - Jodhpur - Merta@74.10,26.65 - Jaipur
Multan - Faisalabad - Gujranwala
Gujrat - Sargodha - Kundian - Multan
Gujranwala - Sialkote - Jammu
Lahore - Amritsar - Jullundur - Ludhiana - Ambala - Panipat - Delhi
Amritsar - Pathankot
Ambala - Simla
Lahore - Firozpur@74.61,30.93 - Bathinda@74.95,30.21 - Rohtak - Delhi
Bathinda - Bikaner - Merta
Bathinda - Bahawalpur
Ambala - Saharanpur - Moradabad - Bareilly - Shahjahanpur - Lucknow - Faizabad - Varanasi
Saharanpur - Dehra Dun
Delhi - Meerut - Saharanpur
Delhi - Moradabad
Delhi - Aligarh - Etawah - Kanpur - Fatehpur - Allahabad - Varanasi - Gaya - Dhanbad - Asansol - Barddhaman - Kolkata
Varanasi - Patna - Asansol
Patna - Gaya
Barddhaman - Bhagalpur - Patna
Lucknow - Kanpur - Jhansi
Lucknow - Gorakhpur - Muzaffarpur - Purnia - Siliguri
Kolkata - Krishnanagar - Ishurdi@89.07,24.13 - Parbatipur@88.92,25.65 - Siliguri
Parbatipur - Rangpur - Bongaigaon@90.56,26.48 - Guwahati - Lumding@93.17,25.75 - Dimapur@93.73,25.91 - Jorhat - Tinsukia@95.36,27.49 - Ledo@95.74,27.30
Parbatipur - Purnia
Tinsukia - Dibrugarh
Lumding - Silchar - Akhaura@91.20,23.87 - Comilla - Chattogram
Akhaura - Sylhet
Akhaura - Dhaka - Mymensingh - Jamalpur
Dhaka - Narayanganj
Kolkata - Jashore - Khulna
Kolkata - Kharagpur@87.32,22.34 - Jamshedpur - Raurkela - Bilaspur - Raipur - Nagpur - Wardha@78.60,20.74 - Akola - Bhusawal - Manmad@74.44,20.25 - Nasik - Kalyan - Mumbai
Asansol - Jamshedpur - Ranchi
Kharagpur - Cuttack - Bhubaneswar - Brahmapur - Vizianagaram - Vishakhapatnam - Rajahmundry - Vijayawada - Ongole - Nellore - Chennai
Raipur - Vizianagaram
Vijayawada - Khammam - Warangal - Chandrapur - Wardha
Warangal - Hyderabad@78.47,17.38
Nagpur - Itarsi@77.76,22.61 - Bhopal - Jhansi - Gwalior - Agra - Mathura - Delhi
Itarsi - Jabalpur - Katni@80.40,23.83 - Satna@80.83,24.58 - Allahabad
Katni - Bilaspur
Katni - Sagar - Bhopal
Bhopal - Ujjain - Ratlam
Itarsi - Khandwa@76.35,21.83 - Bhusawal - Dhule - Surat
Mumbai - Surat - Vadodara - Ratlam - Kota - Bharatpur - Mathura
Khandwa - Indore - Ratlam
Bharatpur - Agra
Ratlam - Bhilwara - Ajmer
Vadodara - Ahmedabad - Palanpur@72.43,24.17 - Ajmer - Jaipur - Alwar - Delhi
Jaipur - Bharatpur
Ahmedabad - Rajkot - Porbandar
Rajkot - Jamnagar@70.07,22.47
Ahmedabad - Bhavnagar
Kalyan - Pune - Sholapur - Kalaburagi - Wadi@76.99,17.05 - Raichur - Guntakal@77.38,15.17 - Kadapa@78.82,14.47 - Renigunta@79.51,13.65 - Chennai
Wadi - Hyderabad@78.47,17.38 - Nizamabad - Nanded - Aurangabad - Manmad
Hyderabad@78.47,17.38 - Kurnool - Guntakal
Pune - Miraj@74.65,16.83 - Belagavi - Hubballi - Davangere - Bengaluru
Miraj - Kolhapur
Hubballi - Mormugao@73.82,15.40
Hubballi - Hosapete - Ballari - Guntakal - Nandyal - Guntur - Vijayawada
Hubballi - Sholapur
Guntakal - Hindupur - Bengaluru
Nellore - Renigunta - Vellore
Bengaluru - Jolarpettai@78.57,12.56 - Vellore - Chennai
Jolarpettai - Salem - Erode@77.72,11.34 - Coimbatore - Shoranur@76.28,10.76 - Kozhikode - Mangaluru
Shoranur - Kochi
Erode - Karur - Tiruchirappalli
Chennai - Viluppuram@79.49,11.94 - Tiruchirappalli - Dindigul - Madurai - Virudhunagar@77.96,9.58 - Tirunelveli
Viluppuram - Cuddalore - Kumbakonam - Thanjavur - Tiruchirappalli
Virudhunagar - Tuticorin
Virudhunagar - Kollam - Thiruvananthapuram
Madurai - Rameswaram@79.31,9.28
Bengaluru - Mysuru
Colombo - Kandy - Badulla
Colombo - Galle - Matara
Colombo - Maho@80.28,7.82 - Anuradhapura - Jaffna
Maho - Trincomalee
Maho - Batticaloa`,

  southeastAsia: `
Yangon - Bago - Taungoo - Naypyidaw - Thazi@96.06,20.85 - Mandalay - Sagaing - Shwebo - Mogaung@96.94,25.30 - Myitkyina
Mandalay - Lashio@97.75,22.93
Yangon - Letpadan - Pyay
Letpadan - Hinthada - Pathein
Bago - Mawlamyine - Thanbyuzayat@97.73,15.97 - Ye
Thanbyuzayat - Kanchanaburi - Nakhon Pathom
Thazi - Taunggyi
Thazi - Myingyan
Sagaing - Monywa
Bangkok - Ayutthaya - Lop Buri - Nakhon Sawan - Phitsanulok - Uttaradit - Lampang - Chiang Mai
Ayutthaya - Saraburi - Nakhon Ratchasima - Buriram - Surin - Ubon Ratchathani
Nakhon Ratchasima - Khon Kaen - Udon Thani
Bangkok - Chachoengsao - Prachin Buri - Aranyaprathet - Sisophon - Battambang - Pursat - Phnom Penh
Bangkok - Nakhon Pathom - Ratchaburi - Phetchaburi - Hua Hin - Prachuap Khiri Khan - Chumphon - Surat Thani - Thung Song - Hat Yai - Alor Setar - Butterworth - Taiping - Ipoh - Kuala Lumpur - Seremban - Gemas@102.61,2.58 - Keluang - Johor Bahru - Singapore
Gemas - Kuala Lipis - Kota Baharu
Hat Yai - Yala - Kota Baharu
Kuala Lumpur - Kelang
Hanoi - Hai Duong - Haiphong
Hanoi - Yen Bai - Lao Cai@103.97,22.49 - Kaiyuan@103.25,23.70 - Kunming
Hanoi - Bac Giang - Lang Son
Hanoi - Nam Dinh - Thanh Hoa - Vinh - Dong Hoi - Dong Ha - Hue - Da Nang - Quang Ngai - Qui Nhon - Tuy Hoa - Nha Trang - Phan Rang - Phan Thiet - Bien Hoa - Ho Chi Minh City - My Tho
Phan Rang - Da Lat
Jakarta - Cikampek@107.45,-6.42 - Bandung - Tasikmalaya - Kroya@109.25,-7.63 - Yogyakarta - Surakarta - Madiun - Kertosono@112.10,-7.59 - Surabaya
Cikampek - Cirebon - Pekalongan@109.67,-6.89 - Semarang - Surabaya
Cirebon - Purwokerto@109.24,-7.42 - Kroya
Semarang - Surakarta
Surabaya - Malang - Blitar@112.17,-8.10 - Kertosono
Surabaya - Jember - Banyuwangi@114.37,-8.21
Jakarta - Serang
Jakarta - Bogor - Sukabumi - Bandung
Medan - Tebingtinggi - Pematangsiantar
Tebingtinggi - Rantauprapat@99.83,2.10
Medan - Binjai - Langsa - Lhokseumawe - Banda Aceh
Padang - Bukittinggi
Palembang - Prabumulih@104.24,-3.43 - Lahat@103.54,-3.79 - Lubuklinggau@102.87,-3.30
Prabumulih - Kotabumi - Bandar Lampung@105.27,-5.40
Kota Kinabalu - Tenom@115.94,5.13
Manila - Angeles - Tarlac - Dagupan - San Fernando in La Union@120.32,16.62
Manila - Lucena@121.62,13.94 - Naga - Legazpi
Iloilo - Roxas`,

  china: `
Beijing - Langfang - Tianjin - Tangshan - Qinhuangdao - Jinxi - Jinzhou - Shenyeng
Beijing - Xuanhua - Zhangjiakou - Datong - Fengzhen - Jining@113.10,41.03 - Hohhot - Baotou
Beijing - Zhuozhou - Baoding - Dingzhou - Shijiazhuang - Xiangtai - Handan - Anyang - Xinxiang - Zhengzhou - Xuchang - Luohe - Xinyang - Guangshui - Wuhan - Puqi - Yueyang - Changsha - Zhuzhou - Hengyang - Chenzhou - Shaoguan - Guangzhou - Shenzhen - Hong Kong@114.18,22.33
Tianjin - Cangzhou - Dezhou - Jinan - Taian - Yanzhou@116.83,35.55 - Xuzhou - Bengbu - Nanjing - Zhenjiang - Changzhou - Wuxi - Suzhou - Shanghai
Yanzhou - Jining@116.58,35.41
Shanghai - Jiaxing - Hangzhou - Jinhua - Quzhou - Shangrao - Yingtan@117.04,28.24 - Xiangtang@115.98,28.43 - Xinyu - Yichun@114.38,27.80 - Pingxiang@113.85,27.62 - Zhuzhou
Hangzhou - Shaoxing - Ningbo
Xiangtang - Nanchang - Jiujiang
Nanjing - Maanshan - Wuhu - Xuanzhou
Huainan - Hefei - Wuhu
Bengbu - Huainan
Jinan - Zibo - Weifang - Jiaoxian@119.95,36.34 - Chengyang@120.40,36.33 - Qingdao
Zibo - Boshan@117.85,36.50
Lianyungang - Xuzhou - Shangqiu - Kaifeng - Zhengzhou - Luoyang - Sanmenxia@111.19,34.78 - Tongguan@110.25,34.54 - Weinan - Xian - Xianyang - Baoji
Kaifeng - Xinxiang - Jiaozuo
Shijiazhuang - Yangquan - Yuci - Taiyuan
Datong - Shuozhou - Taiyuan
Yuci - Jiexiu - Linfen - Houma - Fenglingdu@110.30,34.63
Dezhou - Hengshui - Shijiazhuang
Hengyang - Yongzhou - Guilin - Liuzhou - Hechi - Dushan@107.54,25.83
Kunming - Zhanyi
Guangzhou - Foshan
Beijing - Chengde - Lingyuan - Chaoyang - Jinzhou
Lingyuan - Chifeng
Manzhouli - Hailar - Yakeshi - Bugt - Zalantun - Angangxi - Daqing - Anda - Zhaodong - Harbin - Shangzhi - Mudangiang - Suifenhe@131.15,44.40
Harbin - Shuangcheng - Changchun - Siping - Tieling - Shenyeng - Liaoyang - Anshan - Dashiqiao@122.50,40.63 - Wafangdian - Dalian - Lushun@121.25,38.83
Dashiqiao - Yingkow
Shenyeng - Benxi - Dandong - Sinuiju
Shenyeng - Fushun - Meihekou@125.71,42.53 - Panshi - Jilin
Siping - Liaoyuan - Meihekou - Tonghua - Manpo
Siping - Tongliao - Taonan - Baicheng - Tailai - Angangxi - Qiqihar
Changchun - Jiutai - Jilin - Jiaohe - Dunhua - Yanji - Tumen
Tumen - Wangqing - Ningan - Mudangiang - Linkou - Boli - Jiamusi
Harbin - Shulan - Jiaohe
Harbin - Hulan@126.60,45.98 - Suihua - Hailun - Bei'an - Heihe
Qiqihar - Yian - Bei'an
Qiqihar - Nehe - Nenjiang
Suihua - Tieli - Nancha - Jiamusi
Nancha - Yichun@128.90,47.72
Jiamusi - Hegang
Linkou - Jixi - Mishan - Hulin
Baicheng - Ulan Hot - Arxan
Changchun - Nongan - Daan - Baicheng
Jinzhou - Fuxin - Tongliao
Shenyeng - Liuhe@122.79,42.00 - Tongliao`,

  korea: `
Busan - Miryang@128.75,35.49 - Daegu - Daejeon - Cheonan@127.15,36.81 - Suwon - Seoul - Kaesong - Sariwon - Pyongyang - Sinanju@125.60,39.60 - Chongju@125.21,39.69 - Sinuiju
Seoul - Incheon
Daejeon - Iksan - Gwangju - Mokpo
Iksan - Jeonju - Suncheon@127.49,34.95 - Yeosu
Iksan - Gunsan
Suncheon - Gwangju
Seoul - Wonsan - Hamhung - Kimchaek - Kilchu - Chongjin - Rason
Chongjin - Hoeryong@129.75,42.43 - Tumen - Rason
Kilchu - Hyeson
Seoul - Wonju - Andong - Gyeongju
Busan - Ulsan - Gyeongju - Daegu
Gyeongju - Pohang
Pyongyang - Wonsan
Pyongyang - Sunchon - Kanggye - Manpo
Sinanju - Sunchon
Pyongyang - Nampo
Sariwon - Haeju
Haeju - Kaesong
Seoul - Chuncheon
Miryang - Changwon - Jinju@128.08,35.18
Keelung - Taipei - Taoyuan - Hsinchu - Miaoli - Taichung - Changhua - Chiayi - Tainan - Kaohsiung - Pingtung
Taipei - Yilan
Hualien - Taitung`,

  japan: `
Tokyo - Yokohama - Numazu@138.86,35.10 - Shizuoka - Hamamatsu - Toyohashi@137.39,34.77 - Nagoya - Gifu - Maibara@136.29,35.31 - Otsu - Kyoto - Osaka - Kobe - Himeji@134.69,34.83 - Okayama - Fukuyama@133.37,34.49 - Hiroshima - Iwakuni@132.22,34.17 - Yamaguchi@131.40,34.09 - Shimonoseki - Kitakyushu - Fukuoka - Kurume@130.51,33.32 - Kumamoto - Yatsushiro@130.60,32.51 - Kagoshima
Kitakyushu - Oita - Nobeoka@131.66,32.58 - Miyazaki - Kagoshima
Kurume - Saga@130.30,33.26 - Isahaya@130.05,32.84 - Nagasaki
Saga - Sasebo - Isahaya
Kumamoto - Oita
Kurume - Oita
Tokyo - Utsunomiya - Koriyama - Fukushima - Sendai - Ichinoseki@141.13,38.93 - Morioka - Hachinohe - Aomori
Tokyo - Mito - Iwaki - Sendai
Tokyo - Takasaki@139.01,36.32 - Ueda@138.25,36.40 - Nagano - Naoetsu@138.25,37.16 - Nagaoka - Niigata
Takasaki - Nagaoka
Takasaki - Maebashi - Utsunomiya
Naoetsu - Toyama - Takaoka - Kanazawa - Fukui - Tsuruga@136.07,35.65 - Maibara
Tsuruga - Maizuru
Fukushima - Yamagata - Yokote@140.55,39.31 - Akita - Hirosaki - Aomori
Niigata - Tsuruoka - Sakata - Akita
Tokyo - Hachioji - Kofu - Shiojiri@137.95,36.11 - Matsumoto - Nagano
Shiojiri - Nagoya
Nagoya - Tsu - Nara@135.82,34.68 - Osaka
Kyoto - Nara - Wakayama
Osaka - Wakayama - Tanabe@135.38,33.73 - Shingu@135.99,33.73
Kyoto - Fukuchiyama@135.12,35.30 - Tottori - Yonago@133.33,35.43 - Matsue - Hamada@132.08,34.90 - Masuda@131.84,34.67 - Shimonoseki
Masuda - Yamaguchi
Kyoto - Maizuru - Fukuchiyama
Okayama - Yonago
Okayama - Tamano@133.95,34.50
Himeji - Tottori
Hiroshima - Kure
Takamatsu - Marugame@133.80,34.29 - Niihama@133.28,33.96 - Matsuyama
Marugame - Kochi
Takamatsu - Tokushima
Hakodate - Oshamambe@140.38,42.51 - Otaru - Sapporo - Takikawa@141.91,43.56 - Asahikawa - Nayoro@142.46,44.35 - Wakkanai@141.70,45.41
Oshamambe - Muroran - Tomakomai - Sapporo
Asahikawa - Kitami - Abashiri@144.27,44.01
Nayoro - Monbetsu@143.35,44.35 - Kitami
Takikawa - Furano@142.38,43.34 - Obihiro - Kushiro - Nemuro@145.57,43.33
Asahikawa - Furano
Obihiro - Kitami
Koriyama - Aizuwakamatsu@139.93,37.49 - Niigata
Gifu - Takayama@137.25,36.15 - Toyama
Ichinoseki - Yokote`,

  usa: `
Boston - Providence - New Haven - New York - Trenton - Philadelphia - Wilmington - Baltimore - Washington,  D.C. - Richmond - Rocky Mount - Fayetteville - Florence - Charleston - Savannah - Jacksonville - Daytona Beach - West Palm Beach - Miami
Boston - Worcester - Springfield - Albany - Utica - Syracuse - Rochester - Buffalo - Erie - Cleveland - Toledo - South Bend - Chicago
New York - Poughkeepsie - Albany
New Haven - Hartford - Springfield - White River@-72.32,43.65 - Burlington - Montreal
Boston - Portland - Augusta - Bangor - Saint John
Boston - Concord - White River
Albany - Plattsburgh - Montreal
New York - Scranton - Binghamton - Elmira - Buffalo
Binghamton - Syracuse
Philadelphia - Harrisburg - Altoona - Pittsburgh - Canton - Fort Wayne - Chicago
Philadelphia - Allentown - Scranton
Harrisburg - Williamsport - Elmira
Harrisburg - Hagerstown - Roanoke
Baltimore - Harrisburg
Washington,  D.C. - Hagerstown - Cumberland - Pittsburgh - Youngstown - Akron - Toledo
Cumberland - Clarksburg - Parkersburg - Cincinnati - St. Louis
Pittsburgh - Columbus - Dayton - Indianapolis - Terre Haute - St. Louis
Pittsburgh - Cleveland - Columbus - Cincinnati
Erie - Pittsburgh
Washington,  D.C. - Charlottesville - Lynchburg - Greensboro - Charlotte - Greenville - Atlanta - Montgomery - Mobile - New Orleans
Richmond - Charlottesville - Charleston - Huntington - Cincinnati
Norfolk - Petersburg - Lynchburg - Roanoke - Bluefield@-81.22,37.27 - Portsmouth@-82.99,38.74 - Columbus - Toledo
Richmond - Petersburg - Raleigh - Columbia - Savannah
Norfolk - Rocky Mount
Greensboro - Raleigh - Goldsboro
Charlotte - Columbia - Augusta - Atlanta
Florence - Columbia
Fayetteville - Wilmington
Augusta - Savannah
Roanoke - Bristol - Knoxville - Chattanooga - Birmingham - Meridian - Jackson - Vicksburg - Monroe - Shreveport - Dallas
Greensboro - Asheville - Knoxville
Atlanta - Chattanooga - Nashville - Bowling Green - Louisville - Cincinnati
Cincinnati - Lexington - Chattanooga
Lexington - Louisville - Evansville - St. Louis
Lexington - Huntington
Atlanta - Macon - Savannah
Macon - Jacksonville
Macon - Albany - Tallahassee
Atlanta - Birmingham - Tupelo - Memphis
Nashville - Birmingham - Montgomery
Nashville - Memphis
Nashville - Evansville - Terre Haute - Chicago
Chattanooga - Huntsville - Memphis
Montgomery - Albany
Mobile - Meridian - Tupelo - Cairo@-89.18,37.00
New Orleans - Hattiesburg - Meridian
Jacksonville - Tallahassee - Pensacola - Mobile
Jacksonville - Orlando - Tampa - Fort Myers@-81.86,26.63
Chicago - Kankakee - Champaign@-88.24,40.12 - Carbondale - Cairo - Memphis - Jackson - New Orleans
Chicago - Bloomington - Springfield - St. Louis
Chicago - Lafayette - Indianapolis - Cincinnati
Indianapolis - Louisville
Indianapolis - Cleveland
Detroit - Kalamazoo - Chicago
Detroit - Toledo - Dayton - Cincinnati
Detroit - Flint - Saginaw - Cheboygan@-84.47,45.65
Detroit - Lansing - Grand Rapids - Kalamazoo
Fort Wayne - St. Louis
St. Louis - Cairo
St. Louis - Jefferson City - Kansas City
St. Louis - Poplar Bluff - Little Rock - Texarkana - Dallas - Fort Worth@-97.33,32.75 - Abilene - Midland - El Paso
St. Louis - Springfield - Tulsa - Oklahoma City
Kansas City - Springfield - Memphis
Memphis - Little Rock - Fort Smith - Oklahoma City - Amarillo - Tucumcari - El Paso
Texarkana - Shreveport - Alexandria - New Orleans
Shreveport - Houston
New Orleans - Lafayette - Lake Charles - Beaumont - Houston - San Antonio - Del Rio - El Paso - Las Cruces - Tucson - Phoenix - Yuma - Indio@-116.22,33.72 - Los Angeles
Dallas - Houston - Galveston
Fort Worth - Waco - Austin - San Antonio - Laredo
Fort Worth - Wichita Falls - Amarillo - Pueblo
Houston - Victoria - Brownsville
Victoria - San Antonio - Corpus Christi
Fort Worth - San Angelo
Kansas City - Topeka - Wichita - Oklahoma City - Fort Worth
Topeka - Salina - Denver
Wichita - Dodge City - Garden City - La Junta@-103.54,37.98 - Raton - Las Vegas - Albuquerque - Gallup - Flagstaff - Kingman - Needles - Barstow - San Bernardino - Los Angeles
Emporia - Dodge City
Wichita - Amarillo - Clovis - Belen@-106.78,34.66 - Albuquerque
Clovis - Lubbock - Abilene
Kansas City - Tulsa - Dallas
Kansas City - Fort Smith - Texarkana
Barstow - Bakersfield - Fresno - Modesto - Stockton - Oakland
Bakersfield - Los Angeles - Santa Barbara - San Luis Obispo - Salinas - San Jose - San Francisco
Los Angeles - San Diego
Stockton - Sacramento
Oakland - Sacramento - Reno - Elko - Ogden - Rock Springs@-109.21,41.59 - Cheyenne - North Platte - Grand Island - Omaha - Cedar Rapids - Chicago
Sacramento - Chico - Redding - Medford - Eugene - Salem - Portland - Olympia - Tacoma - Seattle - Bellingham - Vancouver
Redding - Klamath Falls - Eugene
Cheyenne - Denver - Colorado Springs - Pueblo - La Junta
Denver - Lincoln - Omaha
Denver - Grand Junction - Provo - Salt Lake City - Ogden
Pueblo - Grand Junction
Salt Lake City - Milford@-113.01,38.40 - Las Vegas - Barstow
Ogden - Pocatello - Twin Falls - Boise - Baker City@-117.83,44.77 - Pendleton - Portland
Pocatello - Idaho Falls - Butte
Rock Springs - Pocatello
Omaha - Kansas City
Chicago - Peoria - Galesburg - Quincy - Kansas City
Galesburg - Burlington - Ottumwa - Omaha - Sioux City
Chicago - Rockford - Dubuque - Waterloo - Sioux City
Chicago - Davenport - Iowa City - Des Moines - Omaha
Davenport - Kansas City
Chicago - Milwaukee - Madison - La Crosse - Minneapolis
Milwaukee - Green Bay - Marquette
Minneapolis - Eau Claire - Chicago
Minneapolis - Saint Cloud@-94.16,45.56 - Fargo - Grand Forks - Minot - Williston - Glasgow - Havre - Kalispell - Spokane - Wenatchee - Seattle
Fargo - Jamestown - Bismarck - Dickinson - Glendive - Miles City - Billings - Bozeman - Butte - Missoula - Spokane - Pasco@-119.10,46.24 - Yakima - Seattle
Bozeman - Helena - Missoula
Pasco - Portland
Pasco - Pendleton
Minneapolis - Aberdeen - Miles City
Aberdeen - Rapid City
Minneapolis - Mankato - Sioux Falls
Mankato - Sioux City
Minneapolis - Duluth - Grand Forks - Winnipeg
Duluth - Marquette - Sault Ste. Marie
Minneapolis - Mason City - Des Moines - Kansas City
Sioux City - Sioux Falls - Aberdeen - Fargo
Lincoln - Grand Island - Alliance@-102.87,42.10 - Sheridan@-106.96,44.80 - Billings - Great Falls - Havre
Great Falls - Helena - Butte
Billings - Casper - Cheyenne
Spokane - Pendleton
Seward - Anchorage - Fairbanks
Skagway@-135.31,59.46 - Whitehorse`,

  canada: `
Halifax - Truro@-63.28,45.36 - Moncton - Bathurst - Rimouski - Riviere-du-Loup@-69.54,47.83 - Quebec - Trois-Rivieres - Montreal - Ottawa - North Bay - Sudbury - Chapleau@-83.40,47.84 - Thunder Bay - Kenora - Winnipeg - Brandon - Regina - Moose Jaw - Swift Current - Medicine Hat - Calgary - Banff - Revelstoke - Kamloops - Vancouver
Moncton - Saint John
Truro - New Glasgow@-62.65,45.59 - Mulgrave@-61.42,45.60
Port Hawkesbury@-61.30,45.63 - Sydney@-60.19,46.14
Halifax - Yarmouth
Moncton - Edmundston - Quebec - La Tuque@-72.78,47.44 - Senneterre@-77.23,48.39 - Cochrane - Kapuskasing - Sioux Lookout - Winnipeg
Montreal - Sherbrooke - Saint John
Quebec - Chicoutimi@-71.07,48.43
La Tuque - Montreal
Winnipeg - Portage la Prairie@-98.29,49.97 - Yorkton - Saskatoon - North Battleford - Edmonton - Jasper - Kamloops
Jasper - Prince George - Smithers - Prince Rupert
Portage la Prairie - Dauphin - The Pas - Churchill
Montreal - Kingston - Toronto - Hamilton - London - Windsor - Detroit
Ottawa - Kingston
Hamilton - Buffalo
Toronto - Sudbury - Sault Ste. Marie
Toronto - North Bay - Cochrane - Moosonee
North Bay - Timmins
Regina - Saskatoon - Prince Albert
Moose Jaw - Minot
Edmonton - Red Deer - Calgary - Lethbridge - Medicine Hat
Lethbridge - Cranbrook - Nelson - Penticton - Vancouver
Lethbridge - Great Falls
Edmonton - Lloydminster@-110.00,53.28 - Saskatoon
Edmonton - Peace River
Edmonton - Grande Prairie@-118.80,55.17 - Dawson Creek
Victoria - Nanaimo
Port-aux-Basques@-59.14,47.57 - Corner Brook - Gander - St. John's`,

  latinAmerica: `
Nuevo Laredo - Monterrey - Saltillo - San Luis Potosi - Queretaro - Mexico City
Laredo - Nuevo Laredo
Brownsville - Matamoros - Monterrey
El Paso - Ciudad Juarez - Chihuahua - Torreon - Zacatecas - Aguascalientes - Leon - Irapuato - Queretaro
Tucson - Nogales - Hermosillo - Ciudad Obregon - Los Mochis - Culiacan - Mazatlan - Tepic - Guadalajara - Irapuato
Piedras Negras - Monclova - Saltillo - Torreon
Torreon - Durango
Monterrey - Ciudad Victoria - Tampico - San Luis Potosi - Aguascalientes
Guadalajara - Colima - Manzanillo
Mexico City - Toluca - Morelia - Uruapan
Mexico City - Pachuca
Mexico City - Puebla - Orizaba - Veracruz
Mexico City - Xalapa - Veracruz
Puebla - Oaxaca
Veracruz - Coatzacoalcos - Salina Cruz - Tapachula - Mazatenango - Guatemala
Mérida - Campeche
Guatemala - Zacapa@-89.53,14.97 - Puerto Barrios
Zacapa - San Salvador
Corinto@-87.17,12.48 - Leon - Managua - Granada
Limon - San Jose - Puntarenas
Panama@-79.53,8.98 - Colon
Havana - Matanzas - Santa Clara - Sancti Spiritus - Ciego de Avila - Camaguey - Victoria de las Tunas@-76.95,20.96 - Santiago de Cuba - Guantanamo
Havana - Pinar del Rio
Santa Clara - Cienfuegos
Kingston - Montego Bay
San Juan - Arecibo - Mayaguez - Ponce
Buenaventura - Cali - Armenia
Cali - Popayan
Bogota - Ibague - Neiva
Medellin - Puerto Berrio@-74.41,6.49
Caracas - Maracay - Valencia
Duran@-79.83,-2.17 - Riobamba - Quito
Lima - La Oroya - Huancayo
La Oroya - Cerro de Pasco
Mollendo - Arequipa - Juliaca - Puno
Juliaca - Cusco
Arica - La Paz - Oruro - Uyuni - Calama - Antofagasta
La Paz - Guaqui@-68.85,-16.59
Oruro - Cochabamba
Uyuni - Tupiza - Villazon - San Salvador de Jujuy - San Miguel de Tucuman@-65.21,-26.82
Uyuni - Potosi - Sucre
Iquique - Antofagasta - Copiapo - La Serena - La Calera
Valparaiso - La Calera@-71.20,-32.79 - Santiago
Santiago - Rancagua - Talca - Chillan - Concepcion
Chillan - Temuco - Valdivia - Osorno - Puerto Montt
Santiago - Los Andes - Mendoza
Buenos Aires - Rosario - Villa Maria - Cordoba - Santiago del Estero - San Miguel de Tucuman
Rosario - Rafaela - San Miguel de Tucuman
San Salvador de Jujuy - Salta
Buenos Aires - Junin - Villa Mercedes@-65.46,-33.68 - San Luis - Mendoza - San Juan
Villa Maria - Rio Cuarto - Villa Mercedes
Buenos Aires - Azul - Olavarria - Bahia Blanca - Neuquen - Zapala
Bahia Blanca - Viedma - San Antonio Oeste - San Carlos de Bariloche
Buenos Aires - Dolores - Mar del Plata
Azul - Tandil - Necochea
Buenos Aires - Santa Rosa
Bahia Blanca - Santa Rosa
Rosario - Pergamino - Olavarria
Rosario - Santa Fe - Reconquista - Resistencia - Formosa
Buenos Aires - Gualeguaychu - Concordia - Paso de los Libres@-57.09,-29.71 - Posadas - Villarrica - Asuncion
Concordia - Parana
Paso de los Libres - Corrientes
Cordoba - La Rioja - Catamarca - San Miguel de Tucuman
Comodoro Rivadavia - Sarmiento
Puerto Deseado - Las Heras@-68.94,-46.54
Montevideo - Florida - Paysandu - Salto - Artigas
Florida - Tacuarembo - Rivera - Santa Maria
Montevideo - Treinta y Tres - Melo
Montevideo - Rocha
Rio de Janeiro - Volta Redonda - Taubate - Sao Paulo - Santos
Rio de Janeiro - Juiz de Fora - Barbacena - Belo Horizonte - Montes Claros
Belo Horizonte - Governador Valadares - Vitoria
Rio de Janeiro - Campos - Vitoria
Sao Paulo - Campinas - Ribeirao Preto - Uberaba - Uberlandia - Anapolis
Belo Horizonte - Uberaba
Campinas - Araraquara@-48.18,-21.79 - Sao Jose do Rio Preto
Araraquara - Bauru - Aracatuba - Tres Lagoas - Campo Grande - Corumba
Sao Paulo - Sorocaba - Ourinhos - Londrina
Ourinhos - Presidente Prudente
Sorocaba - Ponta Grossa - Passo Fundo - Santa Maria - Santa Cruz do Sul - Porto Alegre
Ponta Grossa - Curitiba - Paranagua
Santa Maria - Uruguaiana
Santa Maria - Bage - Pelotas - Rio Grande
Porto Alegre - Caxias do Sul
Salvador - Alagoinhas - Senhor do Bonfim - Juazeiro
Alagoinhas - Aracaju
Recife - Maceio
Recife - Caruaru - Serra Talhada@-38.30,-7.99
Recife - Joao Pessoa - Natal
Joao Pessoa - Campina Grande
Fortaleza - Iguatu - Crato
Fortaleza - Sobral
Sao Luis - Teresina
Belem - Braganca@-46.77,-1.05
Porto Velho - Guajara-Miram`,

  oceania: `
Brisbane - Toowoomba - Warwick - Armidale - Tamworth - Newcastle - Sydney - Goulburn - Wagga Wagga - Albury - Melbourne - Ballarat - Horsham - Murray Bridge - Adelaide - Port Pirie - Port Augusta - Tarcoola@134.55,-30.70 - Kalgoorlie - Northam - Perth - Bunbury
Northam - Albany
Kalgoorlie - Esperance
Perth - Geraldton
Brisbane - Grafton - Newcastle
Brisbane - Gympie - Maryborough - Bundaberg - Rockhampton - Mackay - Bowen - Townsville - Cairns
Rockhampton - Emerald - Longreach
Townsville - Hughenden - Cloncurry - Mount Isa
Toowoomba - Roma - Charleville - Quilpie
Sydney - Bathurst - Dubbo - Bourke
Bathurst - Orange - Parkes - Broken Hill - Port Pirie
Goulburn - Canberra
Port Augusta - Marree@138.06,-29.65 - Oodnadatta@135.45,-27.55 - Alice Springs
Darwin - Katherine
Melbourne - Geelong - Warrnambool
Geelong - Ballarat
Melbourne - Bendigo - Swan Hill
Ballarat - Mildura
Melbourne - Sale - Bairnsdale
Murray Bridge - Mount Gambier
Melbourne - Shepparton - Deniliquin
Hobart - Launceston - Devonport - Burnie
Auckland - Hamilton - Taumarunui@175.26,-38.88 - Palmerston North - Wellington
Auckland - Whangarei
Hamilton - Tauranga
Hamilton - Rotorua
Palmerston North - Hastings - Napier - Gisborne
New Plymouth - Wanganui@175.05,-39.93 - Palmerston North
Wellington - Masterton
Christchurch - Timaru - Oamaru - Dunedin - Invercargill
Christchurch - Greymouth - Hokitika
Picton@174.00,-41.29 - Blenheim - Christchurch`,
};

/**
 * Where trains went over the sea or an arm of it on a bridge, on a dam or in a tunnel: from, to, and which. Only there may a line
 * be in water. Everything else would be a mistake.
 */
type LonLat = readonly [lon: number, lat: number];
export const bridges: readonly (readonly [from: LonLat, to: LonLat, name: string])[] = [
  [[9.71, 55.51], [9.75, 55.57], 'Little Belt'], [[11.89, 55.01], [11.89, 54.86], 'Storstrøm'], [[13.09, 54.31], [13.18, 54.32], 'to Rügen'],
  [[9.93, 57.06], [9.93, 57.04], 'Limfjord at Aalborg'], [[8.55, 56.58], [8.56, 56.61], 'Limfjord at Oddesund'],
  [[-3.39, 55.98], [-3.39, 56.02], 'Forth'], [[-2.98, 56.42], [-2.99, 56.46], 'Tay'], [[-2.70, 51.57], [-2.76, 51.59], 'Severn'],
  [[-4.18, 53.21], [-4.19, 53.23], 'Menai'], [[4.62, 51.70], [4.65, 51.74], 'Moerdijk'], [[12.33, 45.44], [12.24, 45.48], 'Venice'],
  [[130.93, 33.96], [130.95, 33.90], 'Kanmon'], [[103.76, 1.46], [103.77, 1.44], 'Johor'], [[79.18, 9.28], [79.24, 9.28], 'Pamban'],
  [[17.98, 59.36], [17.95, 59.46], 'Stockholm'], [[34.50, 46.02], [34.55, 45.85], 'Syvash'], [[25.80, 62.24], [26.15, 62.30], 'Finnish lakes'],
  [[34.10, 62.26], [34.34, 62.20], 'at Kondopoga'], [[31.80, 47.08], [31.99, 46.97], 'Bug at Nikolaev'], [[17.36, 59.62], [17.85, 59.50], 'arms of the Mälaren'], [[113.50, 23.10], [113.72, 23.05], 'East River'],
  [[-122.12, 38.00], [-122.12, 38.10], 'Carquinez'], [[5.70, 60.49], [5.49, 60.45], 'beside the Sørfjord'], [[-61.40, 45.63], [-61.38, 45.65], 'Canso'], [[-60.52, 46.20], [-60.43, 46.20], 'Bras d\'Or'], [[23.60, 38.45], [23.62, 38.46], 'Euripus'],
  [[80.36, 9.42], [80.39, 9.55], 'Elephant Pass'], [[-73.92, 40.92], [-73.90, 40.78], 'Harlem River and Hell Gate'], [[-74.02, 40.74], [-74.10, 40.70], 'Hudson'],
  [[-73.53, 45.49], [-73.56, 45.47], 'Saint Lawrence at Montreal'], [[-73.95, 45.40], [-73.99, 45.38], 'Ottawa River'], [[-73.60, 45.70], [-73.75, 45.56], 'north of Montreal'],
  [[-71.29, 46.74], [-71.28, 46.76], 'Saint Lawrence at Quebec'], [[-52.34, -31.80], [-52.10, -32.03], 'from Pelotas to Rio Grande'],
];

/** Boats that carried trains, or passengers from one train to the next. They only count for which lines are the main ones. */
export const ferries: readonly (readonly [from: string, to: string])[] = [
  ['Korsør', 'Nyborg'], ['Sassnitz', 'Trelleborg'], ['Warnemünde', 'Gedser'], ['Helsingør', 'Helsingborg'], ['København', 'Malmö'], ['Dover', 'Calais'],
  ['Dover', 'Dunkirk'], ['Holyhead', 'Dublin'], ['Reggio di Calabria', 'Messina'], ['Istanbul', 'Haydarpasa'], ['Lisbon', 'Barreiro'], ['Aomori', 'Hakodate'],
  ['Tamano', 'Takamatsu'], ['Shimonoseki', 'Busan'], ['Stranraer', 'Belfast'], ['Wellington', 'Picton'], ['Kinshasa', 'Brazzaville'],
];

/**
 * Places that had no railway then, though many have one today, with how far around them none may be (degrees). The Channel is in
 * it for its tunnel.
 */
export const withoutRails: Readonly<Record<string, readonly [lon: number, lat: number, around: number]>> = {
  Lhasa: [91.10, 29.65, 2], Golmud: [94.90, 36.40, 4], Xining: [101.76, 36.63, 1], Lanzhou: [103.79, 36.06, 1], Ürümqi: [87.58, 43.80, 5], Kashgar: [75.98, 39.47, 1.5],
  Yinchuan: [106.27, 38.47, 1], Chengdu: [104.07, 30.67, 1.5], Chongqing: [106.55, 29.56, 1.5], Guiyang: [106.72, 26.58, 0.8], Nanning: [108.32, 22.82, 1],
  Fuzhou: [119.30, 26.08, 1], Haikou: [110.35, 20.05, 0.5], 'Ulan Bator': [106.91, 47.92, 2], Khovd: [91.64, 48.01, 2],
  'Baikal-Amur line at Bratsk': [101.61, 56.13, 1], 'at Severobaykalsk': [109.33, 55.65, 2], 'at Tynda': [124.72, 55.15, 1], 'at Chegdomyn': [133.00, 51.12, 0.8],
  Yakutsk: [129.74, 62.03, 5], Magadan: [150.80, 59.57, 5], Surgut: [73.42, 61.26, 3], Salekhard: [66.60, 66.53, 1], 'Sovetskaya Gavan': [140.28, 48.97, 1],
  'Channel tunnel': [1.50, 51.02, 0.15], Øresund: [12.80, 55.60, 0.08], 'Great Belt': [10.96, 55.34, 0.06], 'Seikan tunnel': [140.35, 41.30, 0.2], 'Seto bridges': [133.82, 34.39, 0.05],
  Bodø: [14.38, 67.28, 0.8], Tromsø: [18.96, 69.65, 1], Kirkenes: [30.05, 69.73, 0.8], Reykjavik: [-21.94, 64.15, 6], Tirana: [19.82, 41.33, 0.5], Shkodër: [19.51, 42.07, 0.3],
  Trabzon: [39.72, 41.00, 0.6], Van: [43.38, 38.49, 0.6], Antalya: [30.70, 36.90, 0.5], Kabul: [69.18, 34.52, 1.5], Kandahar: [65.70, 31.61, 0.8], Mashhad: [59.60, 36.30, 1],
  Isfahan: [51.68, 32.65, 1.5], Shiraz: [52.53, 29.61, 1.5], Riyadh: [46.72, 24.64, 5], Medina: [39.61, 24.47, 4], Sana: [44.21, 15.35, 3], Vientiane: [102.60, 17.97, 0.4],
  Kathmandu: [85.32, 27.72, 0.5], Srinagar: [74.80, 34.09, 1], 'Tennant Creek': [134.19, -19.65, 4], Broome: [122.24, -17.96, 4], Manaus: [-60.03, -3.10, 4],
  Brasilia: [-47.92, -15.78, 0.5], 'Port Moresby': [147.19, -9.44, 3], Sabha: [14.43, 27.04, 4], Timbuktu: [-3.01, 16.77, 3], "N'Djamena": [15.04, 12.11, 3], Bangui: [18.56, 4.37, 3],
};

/**
 * Trunk lines that everybody knew. Between these stations the shortest way is a main line, however few cities of states need it.
 */
export const trunks: readonly string[] = [
  'Berlin - Hanover - Cologne - Paris', 'Berlin - Warsaw - Brest - Minsk - Smolensk - Moscow', 'Berlin - Hamburg', 'Berlin - Dresden - Prague - Vienna - Budapest', 'Berlin - Leipzig - Nürnberg - Munich', 'Berlin - Frankfurt - Basel', 'Berlin - Wroclaw - Katowice - Krakow - Lviv',
  'Berlin - Gdansk - Kaliningrad', 'Warsaw - Vilnius - St. Petersburg', 'Warsaw - Krakow', 'Moscow - Tver - St. Petersburg', 'Moscow - Tula - Orel - Kursk - Kharkiv - Rostov', 'Moscow - Bryansk - Kyiv - Odessa', 'Moscow - Voronezh - Rostov',
  'Moscow - Yaroslavl - Vologda - Archangel', 'Moscow - Riga', 'Moscow - Kazan - Yekaterinburg - Tyumen - Omsk', 'St. Petersburg - Petrozavodsk - Murmansk', 'St. Petersburg - Vologda - Perm - Yekaterinburg', 'Volgograd - Krasnodar', 'Moscow - Michurinsk - Volgograd', 'Yekaterinburg - Chelyabinsk - Magnitogorsk', 'Kharkiv - Dnipro - Sevastopol',
  'Paris - Lyon - Marseille - Nice - Genoa', 'Paris - Bordeaux - Madrid', 'Paris - Toulouse', 'Paris - Brest', 'Paris - Strasbourg - Stuttgart - Munich - Vienna', 'Milan - Bologna - Florence - Rome - Naples - Reggio di Calabria', 'Belgrade - Sofia - Istanbul', 'Belgrade - Thessaloniki - Athens',
  'Moscow - Ryazan - Samara - Chelyabinsk - Omsk - Novosibirsk - Krasnoyarsk - Irkutsk - Chita - Khabarovsk - Vladivostok', 'Zhengzhou - Xuzhou - Lianyungang', 'Shanghai - Hangzhou - Nanchang', 'Warsaw - Gdansk', 'Berlin - Potsdam - Magdeburg - Braunschweig - Hanover',
  'Tokyo - Utsunomiya - Sendai', 'Guangzhou - Hong Kong', 'Keelung - Taipei - Kaohsiung', 'Jakarta - Semarang - Surabaya',
  'Delhi - Kanpur - Allahabad - Asansol - Kolkata', 'Peshawar - Lahore - Amritsar - Delhi', 'Mumbai - Surat - Vadodara - Delhi', 'Mumbai - Nagpur - Raipur - Kolkata', 'Mumbai - Pune - Sholapur - Chennai', 'Kolkata - Vishakhapatnam - Chennai', 'Karachi - Multan - Lahore', 'Colombo - Kandy',
  'Baghdad - Basra', 'Khartoum - Atbara', 'Nairobi - Mombasa', 'Lagos - Ibadan - Kaduna - Kano', 'Havana - Santiago de Cuba', 'Auckland - Wellington', 'Adelaide - Port Augusta',
  'Buenos Aires - Rosario - Cordoba - Tucuman', 'Buenos Aires - Mendoza', 'Santiago - Valparaiso', 'Santiago - Concepcion', 'Rio de Janeiro - Belo Horizonte',
  'New York - Pittsburgh - Chicago', 'Washington, D.C. - Richmond - Jacksonville', 'Chicago - Kansas City - Albuquerque - Los Angeles', 'Chicago - Omaha - Cheyenne - Salt Lake City - Reno - Sacramento', 'Chicago - St. Louis', 'Chicago - Minneapolis - Fargo - Spokane - Seattle', 'Winnipeg - Thunder Bay - Sudbury - Toronto', 'Calgary - Kamloops - Vancouver',
  'Tokyo - Shizuoka - Nagoya - Gifu - Kyoto - Osaka', 'Sendai - Morioka - Hachinohe - Aomori', 'Hakodate - Otaru - Sapporo - Asahikawa', 'Fukuoka - Kumamoto - Kagoshima',
  'Seoul - Daejeon - Daegu - Busan', 'Shenyeng - Anshan - Dalian', 'Changchun - Jilin - Tumen - Rason', 'Beijing - Tianjin - Qinhuangdao - Shenyeng', 'Beijing - Zhangjiakou - Datong', 'Tianjin - Jinan - Qingdao', 'Xian - Baoji', 'Datong - Taiyuan', 'Hohhot - Baotou',
  'London - Dover', 'London - Peterborough - York - Newcastle - Edinburgh', 'London - Bristol - Cardiff - Swansea', 'Carlisle - Glasgow', 'Edinburgh - Dundee - Aberdeen', 'Dublin - Cork',
  'Lisbon - Porto', 'Madrid - Toledo', 'Seville - Cadiz', 'Bordeaux - Bayonne', 'Paris - Le Havre', 'Caen - Cherbourg', 'Rome - Pisa - Genoa', 'Foggia - Bari - Brindisi - Lecce',
  'København - Helsingør', 'Oslo - Bergen', 'Trondheim - Mo i Rana', 'Helsinki - Tampere - Oulu', 'Zagreb - Karlovac - Rijeka', 'Bucharest - Constanta', 'Sofia - Varna', 'Plovdiv - Burgas',
  'Rostov - Krasnodar - Novorossiysk', 'Dzhankoy - Kerch', 'Kotlas - Vorkuta', 'Volgograd - Saratov', 'Tashkent - Mary - Türkmenbasy', 'Tabriz - Yerevan', 'Tehran - Ahvaz - Bandar Shahpur',
  'Cairo - Bur Said', 'Atbara - Port Sudan', 'Tunis - Sousse - Sfax - Gabès', 'New York - Buffalo - Chicago', 'Denver - Cheyenne', 'Montreal - Toronto', 'Buenos Aires - Bahia Blanca',
];
