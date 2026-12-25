# Flags

Every country in the game has its own flag, drawn for this game as vector art after written descriptions and measures. No picture or drawing from elsewhere was used.

![All flags](flags/all.png)

## How it works

- `data/flags/<id>.svg` is the drawing, in the shape that the law of the country gave the flag.
- `data/flags/<id>.small.svg` is a bolder version for flags with details that nobody can see at 16 pixels, such as a coat of arms. It has the same shape.
- `data/flags.ts` has one row for each flag, and says who flies another flag than their own: the Allies show the British and the American one, and Spain has the flag of the republic in campaigns that start before April 1939.
- `src/render/flags.ts` puts them into texts, on buttons and on the maps. A name made with `named(id)` (`src/render/named.ts`) carries a hidden mark, and `flagged(text)` puts the flag there. Text that goes anywhere else, such as to a screen reader, needs `plain(text)` first.

**To add or change a flag**, put the drawing in the folder and its shape in the table. `data/flags.test.ts` fails when a country has none, when a drawing does not fit the table, or when it holds anything but plain shapes. Give straight stripes `shape-rendering="crispEdges"` and one path each, or browsers blur their edges at small sizes.

## No hate symbols

The rule holds for every flag, at every size: no swastika, no symbol of the Nazi party, and no sign of any other fascist party. Where a flag of the time breaks it, the game shows another one that was really flown:

- **Germany** has the plain black-white-red tricolor. It was a national flag until September 1935, so in the years of the game it was no longer official. That is on purpose.
- **South Africa** has the red ensign of its merchant ships, and not the national flag of 1928 to 1994. Many people see that one as a symbol of apartheid, and a South African court ruled in 2019 that showing it without good reason is hate speech.
- **Spain** from 1939 is without the state arms, because they held the yoke and arrows of the fascist party. **Albania** is as before 1939, when fasces were added. **Austria** is without the cross of the Fatherland Front, and **Italy** never shows fasces.

## Choices and doubts

- **USSR:** the measures come from the exact construction of 1955. For the flag of 1936 only the proportions and a description could be found, so the emblem may differ a little from the ones of the war.
- **Greece** had two flags. This is the one on land. The striped one, which is the only one today, was for ships.
- **India** had no legal flag of its own. The red ensign stood for it abroad, for example when the United Nations were founded.
- **Mongolia** changed its flag in 1940, and sources disagree about how. The game keeps the one before.
- **Persia:** nothing that could be read says which way the lion looks. Here it looks to the pole.
- **Mexico:** no law fixed the proportions then. 4:7 was common later; 2:3 is also given.
- **Slovakia** looks like Russia today. That is right for 1939 to 1945.
- Few laws of the time named exact shades. Where there was none, the usual one is used.

## The flags

The proportions are height to width.

| | Country | Which flag | In use | Shape | Read for it |
|---|---|---|---|---|---|
| <img src="../data/flags/germany.svg" height="24" alt=""> | Germany | The black-white-red tricolor, plain | 1933 to 1935, next to another flag | 3:5 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Germany) |
| <img src="../data/flags/ussr.svg" height="24" alt=""> | Soviet Union | State flag | 1936 to 1955 | 1:2 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_the_Soviet_Union), [Wikipedia (ru)](https://ru.wikipedia.org/wiki/%D0%A4%D0%BB%D0%B0%D0%B3_%D0%A1%D0%A1%D0%A1%D0%A0), [Flags of the World](https://www.crwflags.com/FOTW/flags/su%27.html) |
| <img src="../data/flags/uk.svg" height="24" alt=""> | United Kingdom | Union Flag | since 1801 | 1:2 | [flaginstitute.org](https://www.flaginstitute.org/wp/uk-flags/union-flag-specification/), [Wikipedia](https://en.wikipedia.org/wiki/Union_Jack) |
| <img src="../data/flags/usa.svg" height="24" alt=""> | United States | 48 stars | 1912 to 1959 | 10:19 | [Wikisource](https://en.wikisource.org/wiki/Executive_Order_1637), [Flags of the World](https://crwflags.com/fotw/flags/us-1912.html), [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_the_United_States) |
| <img src="../data/flags/france.svg" height="24" alt=""> | France | Tricolor, also for Vichy France | throughout | 2:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_France) |
| <img src="../data/flags/italy.svg" height="24" alt=""> | Italy | Kingdom, civil flag with the arms of Savoy | 1861 to 1946 | 2:3 | [edizionieuropee.it](https://edizionieuropee.it/LAW/HTML/1/zn13_01_00a.html), [Flags of the World](https://www.fotw.info/FLAGS/it~king.html), [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Italy) |
| <img src="../data/flags/japan.svg" height="24" alt=""> | Japan | Hinomaru of 1870 | 1870 to 1999 | 7:10 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Japan) |
| <img src="../data/flags/china.svg" height="24" alt=""> | China | Republic of China | 1928 to 1949 | 2:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_the_Republic_of_China) |
| <img src="../data/flags/poland.svg" height="24" alt=""> | Poland | National flag with the red of 1927 | 1928 to 1980 | 5:8 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Poland), [eli.gov.pl](https://eli.gov.pl/eli/DU/1927/980/ogl) |
| <img src="../data/flags/czechoslovakia.svg" height="24" alt=""> | Czechoslovakia | National flag | from 1920 | 2:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_the_Czech_Republic), [vlada.gov.cz](https://vlada.gov.cz/en/clenove-vlady/historie-minulych-vlad/historie-statni-vlajky/2---national-flag-of-the-republic-of-czechoslovakia-19199) |
| <img src="../data/flags/austria.svg" height="24" alt=""> | Austria | Civil flag | 1919 to 1938, and from 1945 | 2:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Austria), [Flags of the World](https://www.crwflags.com/fotw/flags/at.html) |
| <img src="../data/flags/hungary.svg" height="24" alt=""> | Hungary | Kingdom, civil flag without arms | until 1946 | 2:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Hungary), [Flags of the World](https://www.crwflags.com/fotw/flags/hu.html), [Wikipedia (hu)](https://hu.wikipedia.org/wiki/Magyarorsz%C3%A1g_z%C3%A1szlaja) |
| <img src="../data/flags/romania.svg" height="24" alt=""> | Romania | Kingdom | 1867 to 1947 | 2:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Romania) |
| <img src="../data/flags/bulgaria.svg" height="24" alt=""> | Bulgaria | Kingdom | 1879 to 1947 | 3:5 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Bulgaria) |
| <img src="../data/flags/yugoslavia.svg" height="24" alt=""> | Yugoslavia | Kingdom, civil flag | 1918 to 1941 | 2:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Yugoslavia), [Flags of the World](https://crwflags.com/fotw/flags/yu_shs.html) |
| <img src="../data/flags/greece.svg" height="24" alt=""> | Greece | Kingdom, the flag on land | 1935 to 1941, and from 1944 | 2:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Greece), [Wikipedia (el)](https://el.wikipedia.org/wiki/%CE%A3%CE%B7%CE%BC%CE%B1%CE%AF%CE%B1_%CF%84%CE%B7%CF%82_%CE%95%CE%BB%CE%BB%CE%AC%CE%B4%CE%B1%CF%82), [greeknewsagenda.gr](https://www.greeknewsagenda.gr/greek-flag/) |
| <img src="../data/flags/albania.svg" height="24" alt=""> | Albania | Kingdom, with the helmet of Skanderbeg | 1934 to 1939 | 2:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Albania), [Flags of the World](https://www.crwflags.com/fotw/flags/al_k1934.html) |
| <img src="../data/flags/belgium.svg" height="24" alt=""> | Belgium | National flag | since 1831 | 13:15 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Belgium), [Flags of the World](https://www.crwflags.com/fotw/flags/be.html) |
| <img src="../data/flags/netherlands.svg" height="24" alt=""> | Netherlands | National flag | colors confirmed in 1937 | 2:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_the_Netherlands), [Flags of the World](https://www.crwflags.com/fotw/flags/nl.html) |
| <img src="../data/flags/luxembourg.svg" height="24" alt=""> | Luxembourg | National flag | since 1845 | 3:5 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Luxembourg), [Flags of the World](https://www.crwflags.com/fotw/flags/lu.html) |
| <img src="../data/flags/denmark.svg" height="24" alt=""> | Denmark | Dannebrog | throughout | 28:37 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Denmark), [Flags of the World](https://www.crwflags.com/fotw/flags/dk.html) |
| <img src="../data/flags/norway.svg" height="24" alt=""> | Norway | Civil flag | since 1899 | 8:11 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Norway), [Flags of the World](https://www.crwflags.com/fotw/flags/no.html) |
| <img src="../data/flags/sweden.svg" height="24" alt=""> | Sweden | National flag | since 1906 | 5:8 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Sweden), [Flags of the World](https://www.crwflags.com/fotw/flags/se.html) |
| <img src="../data/flags/finland.svg" height="24" alt=""> | Finland | Civil flag | since 1918 | 11:18 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Finland), [Flags of the World](https://www.crwflags.com/fotw/flags/fi.html) |
| <img src="../data/flags/estonia.svg" height="24" alt=""> | Estonia | National flag | 1918 to 1940 | 7:11 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Estonia), [Flags of the World](https://www.crwflags.com/fotw/flags/ee.html) |
| <img src="../data/flags/latvia.svg" height="24" alt=""> | Latvia | National flag | 1921 to 1940 | 1:2 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Latvia), [Flags of the World](https://www.crwflags.com/fotw/flags/lv.html) |
| <img src="../data/flags/lithuania.svg" height="24" alt=""> | Lithuania | National flag | 1918 to 1940 | 2:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Lithuania), [Flags of the World](https://www.crwflags.com/fotw/flags/lt.html) |
| <img src="../data/flags/slovakia.svg" height="24" alt=""> | Slovakia | Slovak Republic, plain national flag | 1939 to 1945 | 2:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Slovakia), [Flags of the World](https://www.crwflags.com/fotw/flags/sk-ww2.html) |
| <img src="../data/flags/switzerland.svg" height="24" alt=""> | Switzerland | National flag | cross as fixed in 1889 | 1:1 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Switzerland), [Flags of the World](https://www.crwflags.com/fotw/flags/ch.html) |
| <img src="../data/flags/spain.svg" height="24" alt=""> | Spain | Red-yellow-red without arms, in campaigns from 1939 on | from 1936 on one side of the civil war, everywhere from 1939 | 2:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Spain) |
| <img src="../data/flags/spain-republic.svg" height="24" alt=""> | Spain, republic | Second Republic, civil flag, in the campaign from 1936 | 1931 to 1939 | 3:5 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_the_Second_Spanish_Republic) |
| <img src="../data/flags/portugal.svg" height="24" alt=""> | Portugal | National flag | since 1911 | 2:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Portugal), [Wikipedia (pt)](https://pt.wikipedia.org/wiki/Bandeira_de_Portugal), [Flags of the World](https://www.crwflags.com/fotw/flags/pt.html) |
| <img src="../data/flags/turkey.svg" height="24" alt=""> | Turkey | National flag, law of 1936 | since 1936 | 2:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Turkey), [Flags of the World](https://www.crwflags.com/fotw/flags/tr.html) |
| <img src="../data/flags/persia.svg" height="24" alt=""> | Persia | State flag with lion and sun | 1933 to about 1964 | 1:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Iran), [Flags of the World](https://www.fotw.info/flags/ir_imp25.html) |
| <img src="../data/flags/ethiopia.svg" height="24" alt=""> | Ethiopia | Empire, plain tricolor | until 1974 | 2:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Ethiopia), [Flags of the World](https://www.crwflags.com/fotw/flags/et_e.html) |
| <img src="../data/flags/siam.svg" height="24" alt=""> | Siam | Trairanga | since 1917 | 2:3 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Thailand), [Flags of the World](https://www.crwflags.com/fotw/flags/th.html) |
| <img src="../data/flags/mongolia.svg" height="24" alt=""> | Mongolia | People's Republic, golden Soyombo | 1924 to 1940 | 1:2 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Mongolia), [Flags of the World](https://www.fotw.info/flags/mn.html), [ozoutback.com.au](https://ozoutback.com.au/Mongolia/flags/slides/08_mongolia_40.html) |
| <img src="../data/flags/brazil.svg" height="24" alt=""> | Brazil | 21 stars | 1889 to 1960 | 7:10 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Brazil), [Flags of the World](https://www.crwflags.com/fotw/flags/br_astro.html), [Wikipedia (pt)](https://pt.wikipedia.org/wiki/Bandeira_do_Brasil) |
| <img src="../data/flags/mexico.svg" height="24" alt=""> | Mexico | With the arms of 1934 | 1934 to 1968 | 4:7 | [Flags of the World](https://www.crwflags.com/fotw/flags/mx_1934.html), [Wikipedia](https://en.wikipedia.org/wiki/Coat_of_arms_of_Mexico) |
| <img src="../data/flags/cuba.svg" height="24" alt=""> | Cuba | National flag | since 1902 | 1:2 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Cuba), [Flags of the World](https://www.crwflags.com/fotw/flags/cu.html) |
| <img src="../data/flags/canada.svg" height="24" alt=""> | Canada | Red Ensign with the arms of 1921 | 1922 to 1957 | 1:2 | [Wikipedia](https://en.wikipedia.org/wiki/Canadian_Red_Ensign), [Flags of the World](https://www.crwflags.com/fotw/flags/ca-1921.html) |
| <img src="../data/flags/australia.svg" height="24" alt=""> | Australia | Blue Ensign, as fixed in 1934 | since 1934 | 1:2 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_Australia), [Flags of the World](https://www.crwflags.com/fotw/flags/au.html) |
| <img src="../data/flags/newzealand.svg" height="24" alt=""> | New Zealand | Blue Ensign | since 1902 | 1:2 | [Wikipedia](https://en.wikipedia.org/wiki/Flag_of_New_Zealand) |
| <img src="../data/flags/southafrica.svg" height="24" alt=""> | South Africa | Red Ensign of the merchant ships | 1912 to 1951 | 1:2 | [Wikipedia](https://en.wikipedia.org/wiki/South_African_Red_Ensign), [Flags of the World](https://www.crwflags.com/fotw/flags/za_1910.html), [oocities.org](https://www.oocities.org/landswapen/1910-94E.html) |
| <img src="../data/flags/india.svg" height="24" alt=""> | India | Red Ensign with the Star of India | about 1880 to 1947 | 1:2 | [Wikipedia](https://en.wikipedia.org/wiki/Flags_of_British_India), [Flags of the World](https://www.crwflags.com/fotw/flags/in-colon.html) |
