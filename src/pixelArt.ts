import { CREATURE_SPECIES, FURNITURE_CATALOG } from '../shared/gameData.js';
import type { AvatarConfig, Direction } from '../shared/types.js';

// Palette keys for 16x16 creatures:
// '.' = transparent, 'O' = outline, 'H' = highlight, 'P' = primary, 'S' = secondary/shadow,
// 'A' = accent, 'B' = bright accent, 'W' = pure white, 'K' = dark eye, 'R' = rosy blush

const CREATURE_GRIDS_F0: Record<string, string[]> = {
  // Moussilin: adorable mossy forest spirit with leafy sprout ears & golden bud
  moussilin: [
    '.....OO..OO.....',
    '....OAAOOAAO....',
    '...OAHP..PHAO...',
    '..OOHPPOOPPHOO..',
    '..OPHHHPPPPHPO..',
    '.OPHHPPPPPPPPSO.',
    '.OPPPPPPPPPPPPO.',
    '.OPKWPPPPPPWKPO.',
    '.OPKKPPAAAPKKPO.',
    '.OPRPPAAAAAPRPO.',
    '.OPPPPAAAAPPPPO.',
    '..OPPPPPPPPPPO..',
    '..OSPPPPPPPSSO..',
    '...OOSPOOPSPO...',
    '....OO....OO....',
    '................',
  ],
  // Gouttely: chubby translucent water-otter with shimmering droplet crest
  gouttely: [
    '.......OO.......',
    '......OAAO......',
    '.....OAWWAO.....',
    '....OPHHHHPO....',
    '...OPHHPPPPPO...',
    '..OOHPPPPPPPOO..',
    '.OOKWPPPPPPWKOO.',
    '.OPKKPPPPPPRKPO.',
    '.OPRPPAAAAAPRPO.',
    '.OPPPAAWWAAAPPO.',
    '..OPPPAAAAPPPO..',
    '..OSPPPPPPPPSO..',
    '...OSSPPPPSSO...',
    '...OOSOOOOOSO...',
    '....OO....OO....',
    '................',
  ],
  // Flammiche: bright ember fox with large tufted ears & dancing fire tail
  flammiche: [
    '.OO......OO.....',
    'OAAO....OAAO..O.',
    'OPHAO..OAHPO.OAO',
    'OPHHPOOPHHPO.OBA',
    '.OPHHPPPPHPO.OPA',
    '.OPKWPPPPWKOOAPA',
    '.OPKKPPPPKKPOBPA',
    '.OPRPPAAAPROOPAO',
    '..OPPPAAAPPOPSO.',
    '..OPPPPPPPPOOO..',
    '..OSPPPPPPSSO...',
    '...OSPO..OSPO...',
    '...OOO....OOO...',
    '................',
    '................',
    '................',
  ],
  // Zéphirion: fluffy sky-cloud bird with wide feathered wings
  zephirion: [
    '.....OOOOOO.....',
    '....OAWWWWAO....',
    '...OAHHHHHHAO...',
    '..OOHPPPPPPPOO..',
    'OOOOPKWPPWKPOOOO',
    'OAWWPKKPPKKPWWAA',
    'OAHPPPPBBPPPPHAO',
    '.OOSPPPPPPPPSOO.',
    '..O.OPAAAAPO.O..',
    '....OPPPPPPO....',
    '.....OSSSSO.....',
    '.....O....O.....',
    '....OO....OO....',
    '................',
    '................',
    '................',
  ],
  // Galetou: crystal-shelled garden turtle with blooming flower on top
  galetou: [
    '......OAAO......',
    '.....OAWWAO.....',
    '.....OAHHAO.....',
    '...OOSSSSSSOO...',
    '..OSAAASSSAAAO..',
    '.OSAAWSSSSAWASO.',
    '.OSSSSSSSSSSSSO.',
    'OOSHHPPPPPPPHSOO',
    'OPKWHPPPPPPPWKPO',
    'OPKKPPPPPPPPKKPO',
    'OPRPPPPPPPPPPRPO',
    '.OOSPPPPPPOOSOO.',
    '..OOSOOOOOOSOO..',
    '...OO......OO...',
    '................',
    '................',
  ],
  // Lunélie: glowing crescent-moon fairy butterfly
  lunelie: [
    '.OOOO......OOOO.',
    'OAWWAO....OAWWAO',
    'OAHPPAOOOOAPPHAO',
    'OAHPPPOKKOPPPPAO',
    'OAPPPPKWWKPPPPAO',
    '.OOSPPPKKPPPSOO.',
    '..OAPPPPPPPPAO..',
    '.OAHPPAAAAPPHAO.',
    'OAWWPPAAAAPPWWAO',
    'OAHPPO....OPPHAO',
    '.OOOO......OOOO.',
    '.....OO..OO.....',
    '................',
    '................',
    '................',
    '................',
  ],
  // Théaline: rare cozy teacup kitten with warm rising steam & rosy saucer
  thealine: [
    '.....O....O.....',
    '....OA....AO....',
    '...OO......OO...',
    '..OPHO....OHPO..',
    '..OPHOOOOOOHPO..',
    '..OPHHPPPPHHPO..',
    '..OPKWPPPPWKPO..',
    '..OPKKPPPPKKPOOO',
    '..OPRPPAAAPRPO.O',
    '..OAAWWWWWWAAO.O',
    '..OPPPAAAAPPPOO.',
    '...OSSSSSSSSO...',
    '..OOAAAAAAAAOO..',
    '...OOOOOOOOOO...',
    '................',
    '................',
  ],
  // Étoileon: rare starry golden fawn with luminous antlers & cosmic spots
  etoileon: [
    '.B..O......O..B.',
    '..OAO......OAO..',
    '...OO......OO...',
    '...OHOOOOOOHO...',
    '...OPHHPPPHPO...',
    '...OPKWPPWKPO...',
    '...OPKKPPKKPO...',
    '...OPRPPPPPRO...',
    '....OPAAAAPO....',
    '...OPHPWWPHPO...',
    '...OPPPPPPPSO...',
    '...OSPPPPPPSO...',
    '...OSO....OSO...',
    '...OO......OO...',
    '................',
    '................',
  ],
  // --- STADE 2 EVOLUTIONS ---
  sylvamousse: [
    '...OAAOOOOAAO...',
    '..OAWAAWWAAWAO..',
    '..OAHPPOOPPHAO..',
    '.OOHHHPPPPHHHOO.',
    '.OPHHHPPPPPPPSO.',
    '.OPKWPPPPPPWKPO.',
    '.OPKKPPAAAPKKPO.',
    '.OPRPPAAAAAPRPO.',
    'OOHPPPAAAAPPPPOO',
    'OAPPPPPPPPPPPPAO',
    '.OOSPPPPPPPPSOO.',
    '..OSPPPPPPPPSO..',
    '..OOSPO..OPSPO..',
    '...OOO....OOO...',
    '................',
    '................',
  ],
  ondelune: [
    '.....OOAAOO.....',
    '....OAWWWWAO....',
    '...OAHHHHHHAO...',
    '..OOHPPPPPPPOO..',
    '.OOKWPPPPPPWKOO.',
    'OAWPKKPPPPKKPWAO',
    'OAHRPPAAAAPPRHAO',
    '.OOSPPAAWWPPSOO.',
    '..OPPPAAAAPPPO..',
    '.OAHPPPPPPPPHAO.',
    '.OOSPPPPPPPPSOO.',
    '..OOSSPPPPSSOO..',
    '...OOOSOOOSOO...',
    '....OO....OO....',
    '................',
    '................',
  ],
  pyrenard: [
    '.OO......OO..BA.',
    'OAAO....OAAOOBAO',
    'OPHAO..OAHPOOBPA',
    'OPHHPOOPHHPOOPBA',
    '.OPHHPPPPHPOOBPA',
    '.OPKWPPPPWKOOAPA',
    '.OPKKPPPPKKPOBPA',
    '.OPRPPAAAPROOPAO',
    '.OAPPPAAAPPOPSO.',
    '.OAHPPPPPPPOOO..',
    '..OSPPPPPPSSO...',
    '..OOSPO..OSPO...',
    '...OOO....OOO...',
    '................',
    '................',
    '................',
  ],
  aerociel: [
    '....OOAAAAOO....',
    '...OAWWWWWWAO...',
    'OO.OAHHHHHHAO.OO',
    'OAWOHPPPPPPPOAWO',
    'OAHPPKWPPWKPPPAO',
    'OAHPPKKPPKKPPPAO',
    '.OOSPPPBBPPPSOO.',
    '..O.OAPAAAPAO.O.',
    '....OPPPPPPO....',
    '...OAHPPPPHAO...',
    '....OOSSSSOO....',
    '....OO....OO....',
    '................',
    '................',
    '................',
    '................',
  ],
  cristalou: [
    '....OAAOOAAO....',
    '...OAWWAAWWAO...',
    '..OOSAAWWAAASO..',
    '.OSAAWSSSSAWASO.',
    '.OSSAASSSSAAASO.',
    'OOSSSSSSSSSSSSOO',
    'OOSHHPPPPPPPHSOO',
    'OPKWHPPPPPPPWKPO',
    'OPKKPPPPPPPPKKPO',
    'OPRPPAAWWAAAPRPO',
    '.OOSPPPPPPPPSOO.',
    '..OOSOOOOOOSOO..',
    '..OOO......OOO..',
    '................',
    '................',
    '................',
  ],
  astrelia: [
    'OOOOO......OOOOO',
    'OAWWBO....OBWWAO',
    'OAHPPAOOOOAPPHAO',
    'OAHPPPOKKOPPPPAO',
    'OAPPPPKWWKPPPPAO',
    'OAHPPPAKKAPPPHAO',
    '.OOSPPPPPPPPSOO.',
    '.OAHPPAAAAPPHAO.',
    'OAWWPPBWWBPPWWAO',
    'OAHPPAO..OAPPHAO',
    '.OOOOO....OOOOO.',
    '.....OO..OO.....',
    '................',
    '................',
    '................',
    '................',
  ],
  majesthe: [
    '....OA.WW.AO....',
    '...OAAOOOOAAO...',
    '..OPHOOOOOOHPO..',
    '..OPHHPPPPHHPO..',
    '.OOPKWPPPPWKPOO.',
    '.OAPKKPPPPKKPAOO',
    '.OAPRPPAAAPRPA.O',
    '..OAAWWWWWWAAO.O',
    '..OPPPAAAAPPPOO.',
    '..OSSSSSSSSSSO..',
    '.OOAAWWWWWWAAOO.',
    '..OOOOOOOOOOOO..',
    '................',
    '................',
    '................',
    '................',
  ],
  celestia: [
    'B.O.B......B.O.B',
    '.OAOA......AOAO.',
    '..OAO......OAO..',
    '...OHOOOOOOHO...',
    '..OOPHHPPPHPOO..',
    '..OPKWPPPPWKPO..',
    '..OPKKPPPPKKPO..',
    '..OPRPPAAAPRPO..',
    '...OAPWWWWPAO...',
    '..OPHPBBBBPHPO..',
    '..OPPPPPPPPPSO..',
    '..OSPPPPPPPPSO..',
    '..OOSO....OSOO..',
    '...OO......OO...',
    '................',
    '................',
  ],
  corallin: [
    '.....OAAO.......',
    '....OAHHAO......',
    '...OOHPPPOO.....',
    '..OPHHPPPPO.OA..',
    '..OPKWPPPPPOAAO.',
    '..OPKKPPPPPPHAO.',
    '..OPRPPAAAAPPO..',
    '...OOSPPPPPPO...',
    '....OAPPPPPO....',
    '.....OPPPPO.....',
    '.....OSPPPO.....',
    '....OOSPOO......',
    '...OAAOO........',
    '....OO..........',
    '................',
    '................',
  ],
  recifia: [
    '...OAAOOAAO.....',
    '..OAWWAAWWAO....',
    '..OAHHPPPHAO.OA.',
    '.OOHHHPPPPHOOBAO',
    '.OPKWPPPPPPPOAAO',
    '.OPKKPPPPPPPHAO.',
    '.OPRPPAAAAPPPO..',
    '..OOSPPWWPPPO...',
    '...OAPPPPPPO....',
    '...OAHPPPPO.....',
    '....OSPPPO..OO..',
    '...OOSPPPOOAAO..',
    '..OAWWOOOOAAO...',
    '...OOOO...OO....',
    '................',
    '................',
  ],
  solaia: [
    '.......OO.......',
    '......OAAO......',
    '.....OAHHAO.....',
    '.OOOOOHPPPOOOOO.',
    'OAAHHPPPPPPPHHAO',
    '.OOHPKWPPWKPHOO.',
    '..OPPKKPPKKPPO..',
    '..OPRPPWWPPRPO..',
    '...OPPPPPPPSO...',
    '..OPHHPOOPHHPO..',
    '.OAAOO....OOAAO.',
    '..OO........OO..',
    '................',
    '................',
    '................',
    '................',
  ],
  heliotris: [
    '......OAAO......',
    '..B..OAWWAO..B..',
    '...OOAHHHHAOO...',
    'OOOOOHPPPPPOOOOO',
    'OAWWHPPPPPPPWWAA',
    '.OOHPKWPPWKPHOO.',
    '..OPPKKPPKKPPO..',
    '.OAPRPPWWPPRPAO.',
    '..OOSPPPPPPPSOO.',
    '..OPHHPOOPHHPO..',
    '.OAWWOO..OOWWAO.',
    '..OOOO....OOOO..',
    '................',
    '................',
    '................',
    '................',
  ],
};

// Frame 1 subtle lively variations (ear bounce / wing flap / flame flicker / steam rise)
const CREATURE_GRIDS_F1: Record<string, string[]> = {
  moussilin: [
    '................',
    '....OAAOOAAO....',
    '...OAHPOOPHAO...',
    '..OOHHPPPPPHOO..',
    '.OPHHHPPPPPPPSO.',
    '.OPPPPPPPPPPPPO.',
    '.OPKWPPPPPPWKPO.',
    '.OPKKPPAAAPKKPO.',
    '.OPRPPAAAAAPRPO.',
    '.OPPPPAAAAPPPPO.',
    '..OPPPPPPPPPPO..',
    '..OSPPPPPPPSSO..',
    '...OOSPOOPSPO...',
    '....OO....OO....',
    '................',
    '................',
  ],
  gouttely: [
    '......OAAO......',
    '.....OAWWAO.....',
    '....OPHHHHPO....',
    '...OPHHPPPPPO...',
    '..OOHPPPPPPPOO..',
    '.OOKWPPPPPPWKOO.',
    '.OPKKPPPPPPRKPO.',
    '.OPRPPAAAAAPRPO.',
    '.OPPPAAWWAAAPPO.',
    '..OPPPAAAAPPPO..',
    '..OSPPPPPPPPSO..',
    '...OSSPPPPSSO...',
    '...OOSOOOOOSO...',
    '....OO....OO....',
    '................',
    '................',
  ],
  flammiche: [
    '.OO......OO..B..',
    'OAAO....OAAOOAO.',
    'OPHAO..OAHPOOBO.',
    'OPHHPOOPHHPOOPAO',
    '.OPHHPPPPHPOOBPA',
    '.OPKWPPPPWKOOAPA',
    '.OPKKPPPPKKPOBPA',
    '.OPRPPAAAPROOPAO',
    '..OPPPAAAPPOPSO.',
    '..OPPPPPPPPOOO..',
    '..OSPPPPPPSSO...',
    '...OSPO..OSPO...',
    '...OOO....OOO...',
    '................',
    '................',
    '................',
  ],
  zephirion: [
    '.....OOOOOO.....',
    '....OAWWWWAO....',
    'OO.OAHHHHHHAO.OO',
    'OAWOHPPPPPPPOAWO',
    'OAHPPKWPPWKPPPAO',
    '.OOPPKKPPKKPPOO.',
    '..OAPPPBBPPPAO..',
    '...OSPPPPPPPSO..',
    '....OPAAAAPO....',
    '....OPPPPPPO....',
    '.....OSSSSO.....',
    '....OO....OO....',
    '................',
    '................',
    '................',
    '................',
  ],
  galetou: [
    '.....OAWWAO.....',
    '.....OAHHAO.....',
    '...OOSSSSSSOO...',
    '..OSAAASSSAAAO..',
    '.OSAAWSSSSAWASO.',
    '.OSSSSSSSSSSSSO.',
    'OOSHHPPPPPPPHSOO',
    'OPKWHPPPPPPPWKPO',
    'OPKKPPPPPPPPKKPO',
    'OPRPPPPPPPPPPRPO',
    '.OOSPPPPPPOOSOO.',
    '..OOSOOOOOOSOO..',
    '...OO......OO...',
    '................',
    '................',
    '................',
  ],
  lunelie: [
    '..OOO......OOO..',
    '.OAWWO....OAWWO.',
    '.OAHPAOOOOAPHAO.',
    '.OAHPPOKKOPPPAO.',
    '.OAPPPKWWKPPPAO.',
    '..OOSPPKKPPPSOO.',
    '..OAPPPPPPPPAO..',
    '..OAHPAAAAPHAO..',
    '..OAWPAAAAPWAO..',
    '...OOO....OOO...',
    '.....OO..OO.....',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  thealine: [
    '....OA....AO....',
    '.....O....O.....',
    '...OO......OO...',
    '..OPHO....OHPO..',
    '..OPHOOOOOOHPO..',
    '..OPHHPPPPHHPO..',
    '..OPKWPPPPWKPO..',
    '..OPKKPPPPKKPOOO',
    '..OPRPPAAAPRPO.O',
    '..OAAWWWWWWAAO.O',
    '..OPPPAAAAPPPOO.',
    '...OSSSSSSSSO...',
    '..OOAAAAAAAAOO..',
    '...OOOOOOOOOO...',
    '................',
    '................',
  ],
  etoileon: [
    '..B.O......O.B..',
    '..OAO......OAO..',
    '...OO......OO...',
    '...OHOOOOOOHO...',
    '...OPHHPPPHPO...',
    '...OPKWPPWKPO...',
    '...OPKKPPKKPO...',
    '...OPRPPPPPRO...',
    '....OPAAAAPO....',
    '...OPHPBBPHPO...',
    '...OPPPPPPPSO...',
    '...OSPPPPPPSO...',
    '...OSO....OSO...',
    '...OO......OO...',
    '................',
    '................',
  ],
  sylvamousse: [
    '................',
    '...OAAOOOOAAO...',
    '..OAWAAWWAAWAO..',
    '..OAHPPOOPPHAO..',
    '.OOHHHPPPPHHHOO.',
    '.OPKWPPPPPPWKPO.',
    '.OPKKPPAAAPKKPO.',
    '.OPRPPAAAAAPRPO.',
    'OOHPPPAAAAPPPPOO',
    'OAPPPPPPPPPPPPAO',
    '.OOSPPPPPPPPSOO.',
    '..OSPPPPPPPPSO..',
    '..OOSPO..OPSPO..',
    '...OOO....OOO...',
    '................',
    '................',
  ],
  ondelune: [
    '....OAWWWWAO....',
    '...OAHHHHHHAO...',
    '..OOHPPPPPPPOO..',
    '.OOKWPPPPPPWKOO.',
    'OAWPKKPPPPKKPWAO',
    'OAHRPPAAAAPPRHAO',
    '.OOSPPAAWWPPSOO.',
    '..OPPPAAAAPPPO..',
    '.OAHPPPPPPPPHAO.',
    '.OOSPPPPPPPPSOO.',
    '..OOSSPPPPSSOO..',
    '...OOOSOOOSOO...',
    '....OO....OO....',
    '................',
    '................',
    '................',
  ],
  pyrenard: [
    '.OO......OO.B.A.',
    'OAAO....OAAOABAO',
    'OPHAO..OAHPOOBBA',
    'OPHHPOOPHHPOOPAA',
    '.OPHHPPPPHPOOBPA',
    '.OPKWPPPPWKOOAPA',
    '.OPKKPPPPKKPOBPA',
    '.OPRPPAAAPROOPAO',
    '.OAPPPAAAPPOPSO.',
    '.OAHPPPPPPPOOO..',
    '..OSPPPPPPSSO...',
    '..OOSPO..OSPO...',
    '...OOO....OOO...',
    '................',
    '................',
    '................',
  ],
  aerociel: [
    '....OOAAAAOO....',
    'OO.OAWWWWWWAO.OO',
    'OAWOAHHHHHHAOWAO',
    'OAHOPPPPPPPPOHAO',
    '.OOPKWPPPPWKPOO.',
    '..OPKKPPPPKKPO..',
    '..OAPPPBBPPPAO..',
    '...OSPPAAAPSO...',
    '....OPPPPPPO....',
    '...OAHPPPPHAO...',
    '....OOSSSSOO....',
    '....OO....OO....',
    '................',
    '................',
    '................',
    '................',
  ],
  cristalou: [
    '...OAWWAAWWAO...',
    '..OOSAAWWAAASO..',
    '.OSAAWSSSSAWASO.',
    '.OSSAASSSSAAASO.',
    'OOSSSSSSSSSSSSOO',
    'OOSHHPPPPPPPHSOO',
    'OPKWHPPPPPPPWKPO',
    'OPKKPPPPPPPPKKPO',
    'OPRPPAAWWAAAPRPO',
    '.OOSPPPPPPPPSOO.',
    '..OOSOOOOOOSOO..',
    '..OOO......OOO..',
    '................',
    '................',
    '................',
    '................',
  ],
  astrelia: [
    '.OOOO......OOOO.',
    '.OAWBO....OBWAO.',
    '.OAHPAOOOOAPHAO.',
    '.OAHPPOKKOPPPAO.',
    '.OAPPPKWWKPPPAO.',
    '.OAHPPAKKAPPPAO.',
    '..OOSPPPPPPSOO..',
    '..OAHPAAAAPHAO..',
    '.OAWWPBWWBPWWAO.',
    '..OOOOO..OOOOO..',
    '.....OO..OO.....',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  majesthe: [
    '...OA..WW..AO...',
    '...OAAOOOOAAO...',
    '..OPHOOOOOOHPO..',
    '..OPHHPPPPHHPO..',
    '.OOPKWPPPPWKPOO.',
    '.OAPKKPPPPKKPAOO',
    '.OAPRPPAAAPRPA.O',
    '..OAAWWWWWWAAO.O',
    '..OPPPAAAAPPPOO.',
    '..OSSSSSSSSSSO..',
    '.OOAAWWWWWWAAOO.',
    '..OOOOOOOOOOOO..',
    '................',
    '................',
    '................',
    '................',
  ],
  celestia: [
    '.B.OB......BO.B.',
    '.OAOA......AOAO.',
    '..OAO......OAO..',
    '...OHOOOOOOHO...',
    '..OOPHHPPPHPOO..',
    '..OPKWPPPPWKPO..',
    '..OPKKPPPPKKPO..',
    '..OPRPPAAAPRPO..',
    '...OAPBBBBPAO...',
    '..OPHPWWWWPHPO..',
    '..OPPPPPPPPPSO..',
    '..OSPPPPPPPPSO..',
    '..OOSO....OSOO..',
    '...OO......OO...',
    '................',
    '................',
  ],
  corallin: [
    '................',
    '.....OAAO.......',
    '....OAHHAO..OA..',
    '...OOHPPPOOAAO..',
    '..OPHHPPPPPHAO..',
    '..OPKWPPPPPPPO..',
    '..OPKKPPPPPPO...',
    '..OPRPPAAAAPPO..',
    '...OOSPPPPPPO...',
    '....OAPPPPPO....',
    '.....OPPPPO.....',
    '....OOSPOO......',
    '...OAAOO........',
    '....OO..........',
    '................',
    '................',
  ],
  recifia: [
    '................',
    '...OAAOOAAO.....',
    '..OAWWAAWWAO.OA.',
    '..OAHHPPPHAOABAO',
    '.OOHHHPPPPHOOAAO',
    '.OPKWPPPPPPPHAO.',
    '.OPKKPPPPPPPO...',
    '.OPRPPAAAAPPPO..',
    '..OOSPPWWPPPO...',
    '...OAPPPPPPO....',
    '....OSPPPO..OO..',
    '...OOSPPPOOAAO..',
    '..OAWWOOOOAAO...',
    '...OOOO...OO....',
    '................',
    '................',
  ],
  solaia: [
    '......OAAO......',
    '.....OAHHAO.....',
    '.OOOOOHPPPOOOOO.',
    'OAAHHPPPPPPPHHAO',
    '.OOHPKWPPWKPHOO.',
    '..OPPKKPPKKPPO..',
    '..OPRPPWWPPRPO..',
    '...OPPPPPPPSO...',
    '..OPHHPOOPHHPO..',
    '.OAAOO....OOAAO.',
    '..OO........OO..',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  heliotris: [
    '..B...OAAO...B..',
    '.....OAWWAO.....',
    '...OOAHHHHAOO...',
    'OOOOOHPPPPPOOOOO',
    'OAWWHPPPPPPPWWAA',
    '.OOHPKWPPWKPHOO.',
    '..OPPKKPPKKPPO..',
    '.OAPRPPWWPPRPAO.',
    '..OOSPPPPPPPSOO.',
    '..OPHHPOOPHHPO..',
    '.OAWWOO..OOWWAO.',
    '..OOOO....OOOO..',
    '................',
    '................',
    '................',
    '................',
  ],
};

// Detailed 16x16 furniture templates
// 'O'=dark outline, 'C'=main color, 'L'=lighter tint, 'D'=darker shade, 'A'=accent,
// 'W'=white/shine, 'G'=leaf green, 'g'=dark green, 'B'=wood brown, 'b'=dark wood, 'Y'=gold
const FURNITURE_GRIDS: Record<string, string[]> = {
  tapis_mousse: [
    '................',
    '...OOOOOOOOOO...',
    '..OLLLLLLLLLLO..',
    '.OLCCAAACCCACLO.',
    '.OLCCCCCCCCCCLO.',
    '.OLCCCAWCCCCCLO.',
    '.OLCCCCCCCCCCLO.',
    '.OLCCCCCAACCCLO.',
    '.OLCCCCCCCCCCLO.',
    '.OLCAACCCCAACLO.',
    '.ODDDDDDDDDDDDO.',
    '..OOOOOOOOOOOO..',
    '................',
    '................',
    '................',
    '................',
  ],
  fauteuil_feuille: [
    '...OOOOOOOOOO...',
    '..OLLLLLLLLLLO..',
    '.OLCCCCCCCCCCLO.',
    '.OLCAAAAAAAACLO.',
    '.OLCAWWWWWWACLO.',
    '.OLCAAAAAAAACLO.',
    'OOLCCCCCCCCCCLOO',
    'OLCAAAAAAAAAAALO',
    'OLCAAAAAAAAAAALO',
    'OLCCCCCCCCCCCCLO',
    'ODDDDDDDDDDDDDDO',
    '.OOOOOOOOOOOOOO.',
    '..Obb......bbO..',
    '..OOO......OOO..',
    '................',
    '................',
  ],
  table_the: [
    '......W..W......',
    '.....OAAAAO.....',
    '....OAWWWWAO....',
    '.....OOOOOO.....',
    '..OOOOOOOOOOOO..',
    '.OLLLLLLLLLLLLO.',
    '.OLCWWCCCCWWCLO.',
    '.OLCCCCCCCCCCLO.',
    '.ODDDDDDDDDDDDO.',
    '..OOOOOOOOOOOO..',
    '...OBb....BbO...',
    '...OBb....BbO...',
    '...OBb....BbO...',
    '...OOO....OOO...',
    '................',
    '................',
  ],
  lit_nuage: [
    '..OOOOOOOOOOOO..',
    '.OAWWWWWWWWWWAO.',
    '.OAWWLLLLLLWWAO.',
    '.OAWWWWWWWWWWAO.',
    '.OLLLLLLLLLLLLO.',
    '.OLCAAAAAAAACLO.',
    '.OLCCCCCCCCCCLO.',
    '.OLCAAAAAAAACLO.',
    '.OLCCCCCCCCCCLO.',
    '.OLCCCCCCCCCCLO.',
    '.ODDDDDDDDDDDDO.',
    '..OOOOOOOOOOOO..',
    '..OBb......BbO..',
    '..OOO......OOO..',
    '................',
    '................',
  ],
  parterre_tulipes: [
    '................',
    '...OA......OA...',
    '..OAWO....OAWO..',
    '..OAAO.OA.OAAO..',
    '...OG.OAWO.OG...',
    '..OGGGOAAOGGGO..',
    '.OGGGgOGGgOGGGO.',
    '.OGGGGGGGGGGGGO.',
    '.OggggggggggggO.',
    '.OBBBBBBBBBBBBO.',
    '.ObbbbbbbbbbbbO.',
    '..OOOOOOOOOOOO..',
    '................',
    '................',
    '................',
    '................',
  ],
  bassin_nenuphar: [
    '....OOOOOOOO....',
    '..OOLLLLLLLLOO..',
    '.OLLGGGOCCCCCLO.',
    '.OLGGGGOCWWCCLO.',
    '.OLCCgOCCCCWWLO.',
    '.OLCCCCCCGGOCLO.',
    '.OLCCAWGGGGOCLO.',
    '.OLCCCCCCCCCCLO.',
    '.ODDDDDDDDDDDDO.',
    '..OODDDDDDDDOO..',
    '....OOOOOOOO....',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  cerisier_mini: [
    '....OOOOOOOO....',
    '..OOLLLLLLLLOO..',
    '.OLLAAACCCCAALO.',
    '.OLCCCCCCCCCCLO.',
    '.OLCAWCCCCAWCLO.',
    '.OLCCCCCCCCCCLO.',
    '..OLCCAAAACCLO..',
    '...ODDDDDDDDO...',
    '....OOOBBOOO....',
    '......OBbO......',
    '......OBbO......',
    '.....OOBbOO.....',
    '....OGGGGGGO....',
    '.....OOOOOO.....',
    '................',
    '................',
  ],
  lanterne_luciole: [
    '.....OOOOOO.....',
    '....OOBbbBOO....',
    '...OOAAAAAAOO...',
    '...OAWWWWWWAO...',
    '...OAWWYYWWAO...',
    '...OAWYYYYWAO...',
    '...OAWWWWWWAO...',
    '...OOAAAAAAOO...',
    '.....OOBbOO.....',
    '......OBbO......',
    '......OBbO......',
    '.....OOBbOO.....',
    '....ObbbbbbO....',
    '.....OOOOOO.....',
    '................',
    '................',
  ],
  fontaine_lune: [
    '.....OAAAAO.....',
    '....OAWWWWAO....',
    '.....OAAAAO.....',
    '...OOLLLLLLOO...',
    '..OLLWWWWWWLLO..',
    '.OLCCCCCCCCCCLO.',
    '.OLCWWCCCCWWCLO.',
    '.OLCCCCCCCCCCLO.',
    '.ODDDDDDDDDDDDO.',
    '..OOLLLLLLLLOO..',
    '..ODDDDDDDDDDO..',
    '...OOOOOOOOOO...',
    '................',
    '................',
    '................',
    '................',
  ],
  coussin_pix: [
    '................',
    '................',
    '...OOOOOOOOOO...',
    '..OLLLLLLLLLLO..',
    '.OLCAAAAAAAACLO.',
    '.OLCAAWWWWAAALO.',
    '.OLCAAWWWWAAALO.',
    '.OLCAAAAAAAACLO.',
    '.OLCCCCCCCCCCLO.',
    '.ODDDDDDDDDDDDO.',
    '..OOOOOOOOOOOO..',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  statue_champion: [
    '....OOOOOOOO....',
    '...OLLLLLLLLOO..',
    '..OLOCAWWAOCOLO.',
    '.O.OLCCCCCCLO.O.',
    '..O.OLCCCCLO.O..',
    '....OODDDDOO....',
    '.....OCCCCO.....',
    '.....OCCCCO.....',
    '....OLLLLLLO....',
    '...OAAAAAAAAO...',
    '..ObbbbbbbbbbO..',
    '..OOOOOOOOOOOO..',
    '................',
    '................',
    '................',
    '................',
  ],
  hamac_palmier: [
    '................',
    '.OO..........OO.',
    'OBBO........OBBO',
    'OBBOOO....OOOBBO',
    '.OBOALOOOOOALOBO',
    '.OBOCCCCCCCCCOBO',
    '.OBOACAAAAACCOBO',
    '.OBOODDDDDDDOOBO',
    '.OBO..OOOO..OBO.',
    '.OBO........OBO.',
    '.OOO........OOO.',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  aquarium_corail: [
    '..OOOOOOOOOOOO..',
    '.ObbbbbbbbbbbbO.',
    '.OLLLLLLLLLLLLO.',
    '.OLCCWWCCCCWCLO.',
    '.OLCCCCCCCCCCLO.',
    '.OLCAAAACCAAGLO.',
    '.OLCAAWACCAGGLO.',
    '.OLCCCCCCCCGGLO.',
    '.ODDDDYYYYDDDDO.',
    '.ObbbbbbbbbbbbO.',
    '..OOOOOOOOOOOO..',
    '..Obb......bbO..',
    '..OOO......OOO..',
    '................',
    '................',
    '................',
  ],
  totem_lagon: [
    '.....OOOOOO.....',
    '....OAAAAAAO....',
    '...OAWWWWWWAO...',
    '...OLLLLLLLLO...',
    '...OLCOCCCOLO...',
    '...OLCCCCCCLO...',
    '...OAAAAAAAAO...',
    '...OLCCCCCCLO...',
    '...OLCOCCCOLO...',
    '...ODDDDDDDDO...',
    '..ObbbbbbbbbbO..',
    '..OOOOOOOOOOOO..',
    '................',
    '................',
    '................',
    '................',
  ],
};

function adjustHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + amount));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (num & 255) + amount));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

const creatureCanvasCache = new Map<string, HTMLCanvasElement>();
const creatureUrlCache = new Map<string, string>();
const furnitureCanvasCache = new Map<string, HTMLCanvasElement>();
const furnitureUrlCache = new Map<string, string>();

function renderGridToCanvas(
  grid: string[],
  colorMap: Record<string, string>,
  scale = 3
): HTMLCanvasElement {
  const h = grid.length;
  const w = grid[0].length;
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  for (let y = 0; y < h; y++) {
    const row = grid[y];
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (ch === '.' || !colorMap[ch]) continue;
      ctx.fillStyle = colorMap[ch];
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  return canvas;
}

export function getCreatureSpriteCanvas(speciesId: string, frame: 0 | 1 = 0): HTMLCanvasElement {
  const key = `${speciesId}_${frame}`;
  const cached = creatureCanvasCache.get(key);
  if (cached) return cached;
  const sp = CREATURE_SPECIES[speciesId] ?? CREATURE_SPECIES.moussilin;
  const grid =
    (frame === 1 ? CREATURE_GRIDS_F1[speciesId] : CREATURE_GRIDS_F0[speciesId]) ??
    CREATURE_GRIDS_F0.moussilin;

  const canvas = renderGridToCanvas(
    grid,
    {
      O: sp.palette.outline,
      H: adjustHex(sp.palette.primary, 36),
      P: sp.palette.primary,
      S: sp.palette.secondary,
      A: sp.palette.accent,
      B: adjustHex(sp.palette.accent, 25),
      W: '#ffffff',
      K: '#1b1d28',
      R: '#ff8fa3',
    },
    3
  );
  creatureCanvasCache.set(key, canvas);
  return canvas;
}

export function getCreatureDataUrl(speciesId: string): string {
  const cached = creatureUrlCache.get(speciesId);
  if (cached) return cached;
  const url = getCreatureSpriteCanvas(speciesId, 0).toDataURL('image/png');
  creatureUrlCache.set(speciesId, url);
  return url;
}

export function getFurnitureSpriteCanvas(furnitureId: string): HTMLCanvasElement {
  const cached = furnitureCanvasCache.get(furnitureId);
  if (cached) return cached;
  const def = FURNITURE_CATALOG[furnitureId] ?? FURNITURE_CATALOG.tapis_mousse;
  const grid = FURNITURE_GRIDS[furnitureId] ?? FURNITURE_GRIDS.tapis_mousse;
  const canvas = renderGridToCanvas(
    grid,
    {
      O: '#2d221c',
      C: def.color,
      L: adjustHex(def.color, 34),
      D: adjustHex(def.color, -34),
      A: def.accent,
      W: '#ffffff',
      G: '#58b35c',
      g: '#2e7d32',
      B: '#9c6644',
      b: '#6b4226',
      Y: '#ffe066',
    },
    2
  );
  furnitureCanvasCache.set(furnitureId, canvas);
  return canvas;
}

export function getFurnitureDataUrl(furnitureId: string): string {
  const cached = furnitureUrlCache.get(furnitureId);
  if (cached) return cached;
  const url = getFurnitureSpriteCanvas(furnitureId).toDataURL('image/png');
  furnitureUrlCache.set(furnitureId, url);
  return url;
}

export function drawCharacterSprite(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  size: number,
  avatar: AvatarConfig,
  dir: Direction,
  walkPhase: number,
  accessory?: 'shop' | 'arena' | 'houses' | 'healer'
): void {
  const u = Math.max(2, Math.floor(size / 14));
  const x0 = Math.round(px - u * 7);
  const stepWave = Math.sin(walkPhase);
  const bob = Math.abs(stepWave) > 0.5 ? -u : 0;
  const y0 = Math.round(py - u * 13 + bob);

  const hairLight = adjustHex(avatar.hairColor, 32);
  const hairDark = adjustHex(avatar.hairColor, -28);
  const outfitLight = adjustHex(avatar.outfitColor, 26);
  const outfitDark = adjustHex(avatar.outfitColor, -30);
  const skinShadow = adjustHex(avatar.skinColor, -20);

  // Soft oval shadow on ground
  ctx.fillStyle = 'rgba(18, 30, 24, 0.28)';
  ctx.beginPath();
  ctx.ellipse(px, py + u * 1.4, u * 5.2, u * 1.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Head silhouette outline
  ctx.fillStyle = '#231b19';
  ctx.fillRect(x0 + u * 3, y0, u * 8, u * 7);
  ctx.fillRect(x0 + u * 2, y0 + u, u * 10, u * 5);

  // Hair base + shine
  ctx.fillStyle = avatar.hairColor;
  ctx.fillRect(x0 + u * 3, y0 + u, u * 8, u * 4);
  ctx.fillStyle = hairLight;
  ctx.fillRect(x0 + u * 4, y0 + u, u * 5, u);
  ctx.fillStyle = hairDark;
  ctx.fillRect(x0 + u * 3, y0 + u * 4, u * 2, u * 2);
  ctx.fillRect(x0 + u * 9, y0 + u * 4, u * 2, u * 2);

  // Special NPC hats / headbands
  if (accessory === 'houses') {
    // Cozy straw sunhat
    ctx.fillStyle = '#d9a441';
    ctx.fillRect(x0 + u * 1, y0 + u, u * 12, u * 1.5);
    ctx.fillStyle = '#f3cc7a';
    ctx.fillRect(x0 + u * 3, y0 - u, u * 8, u * 2);
    ctx.fillStyle = '#2a9d8f';
    ctx.fillRect(x0 + u * 3, y0 + u * 0.5, u * 8, u * 0.8);
  } else if (accessory === 'arena') {
    // Violet headband
    ctx.fillStyle = '#a855f7';
    ctx.fillRect(x0 + u * 3, y0 + u * 2, u * 8, u);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(x0 + u * 6, y0 + u * 2, u * 2, u);
  } else if (accessory === 'healer') {
    // Pink blossom hairclip
    ctx.fillStyle = '#ff85b3';
    ctx.fillRect(x0 + u * 9, y0 + u, u * 2, u * 2);
    ctx.fillStyle = '#fff59d';
    ctx.fillRect(x0 + u * 9.5, y0 + u * 1.5, u, u);
  }

  // Face (when not facing up)
  if (dir !== 'up') {
    ctx.fillStyle = avatar.skinColor;
    ctx.fillRect(x0 + u * 4, y0 + u * 3, u * 6, u * 4);
    ctx.fillStyle = skinShadow;
    ctx.fillRect(x0 + u * 4, y0 + u * 6, u * 6, u * 0.7);

    // Eyes with cute white catchlight
    const eyeLeftX = dir === 'left' ? x0 + u * 4 : dir === 'right' ? x0 + u * 6 : x0 + u * 4.6;
    const eyeRightX = dir === 'left' ? x0 + u * 6.5 : dir === 'right' ? x0 + u * 8.6 : x0 + u * 8;
    ctx.fillStyle = '#1d1a24';
    ctx.fillRect(eyeLeftX, y0 + u * 4, u * 1.2, u * 1.6);
    ctx.fillRect(eyeRightX, y0 + u * 4, u * 1.2, u * 1.6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(eyeLeftX, y0 + u * 4, u * 0.6, u * 0.6);
    ctx.fillRect(eyeRightX, y0 + u * 4, u * 0.6, u * 0.6);

    // Rosy cheeks
    ctx.fillStyle = '#f497a9';
    ctx.fillRect(x0 + u * 4, y0 + u * 5.6, u, u * 0.7);
    ctx.fillRect(x0 + u * 9, y0 + u * 5.6, u, u * 0.7);
  } else {
    // Back of hair
    ctx.fillStyle = avatar.hairColor;
    ctx.fillRect(x0 + u * 3, y0 + u * 2, u * 8, u * 5);
    ctx.fillStyle = hairDark;
    ctx.fillRect(x0 + u * 4, y0 + u * 6, u * 6, u);
  }

  // Torso outline
  ctx.fillStyle = '#231b19';
  ctx.fillRect(x0 + u * 3, y0 + u * 7, u * 8, u * 5);

  // Outfit tunic + highlight + belt
  ctx.fillStyle = avatar.outfitColor;
  ctx.fillRect(x0 + u * 4, y0 + u * 7, u * 6, u * 4);
  ctx.fillStyle = outfitLight;
  ctx.fillRect(x0 + u * 4, y0 + u * 7, u * 2, u * 3);
  ctx.fillStyle = outfitDark;
  ctx.fillRect(x0 + u * 4, y0 + u * 10, u * 6, u);

  // Cozy scarf / collar or apron
  if (accessory === 'shop') {
    ctx.fillStyle = '#fffaf0';
    ctx.fillRect(x0 + u * 5, y0 + u * 8, u * 4, u * 3);
  } else {
    ctx.fillStyle = '#fff5d6';
    ctx.fillRect(x0 + u * 4, y0 + u * 7, u * 6, u);
    ctx.fillStyle = '#f5d08a';
    ctx.fillRect(x0 + u * 6, y0 + u * 8, u * 2, u);
  }

  // Swinging arms
  const armOffset = Math.round(stepWave * u * 0.8);
  ctx.fillStyle = avatar.skinColor;
  ctx.fillRect(x0 + u * 2.5, y0 + u * 8 + armOffset, u * 1.4, u * 2.4);
  ctx.fillRect(x0 + u * 10.1, y0 + u * 8 - armOffset, u * 1.4, u * 2.4);

  // Boots with walking animation
  const leftFootY = stepWave > 0.25 ? -u : 0;
  const rightFootY = stepWave < -0.25 ? -u : 0;
  ctx.fillStyle = '#3d2824';
  ctx.fillRect(x0 + u * 4, y0 + u * 11 + leftFootY, u * 2.2, u * 2.2);
  ctx.fillRect(x0 + u * 7.8, y0 + u * 11 + rightFootY, u * 2.2, u * 2.2);
  ctx.fillStyle = '#634139';
  ctx.fillRect(x0 + u * 4, y0 + u * 11 + leftFootY, u * 2.2, u * 0.7);
  ctx.fillRect(x0 + u * 7.8, y0 + u * 11 + rightFootY, u * 2.2, u * 0.7);
}
