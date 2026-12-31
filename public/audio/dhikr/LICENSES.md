# The Quran recitations

Three real recordings, and the only audio in this repository that is not generated here.

**Credit: Quran recitation: Aaqib Azeez, CC0 1.0, via Wikimedia Commons.**

CC0 requires no attribution. It is written here, in `docs/AUDIO.md` and in
`docs/ASSET-LICENSES.md` anyway, because it is right, not because the licence asks.

## What is in this folder

| id | Surah | File | Length | Bytes |
|---|---|---|---|---|
| `dhikr-ikhlas` | Al-Ikhlas 112: 1-4 | `dhikr-ikhlas.ogg` | 25.4 s | 302,063 |
| `dhikr-falaq` | Al-Falaq 113: 1-5 | `dhikr-falaq.ogg` | 35.2 s | 389,183 |
| `dhikr-nas` | An-Nas 114: 1-6 | `dhikr-nas.ogg` | 50.1 s | 550,828 |

The ids are the ones `RECITATION_CLIPS` in `src/game/systems/DhikrController.ts` plays; the
file name is the id plus `.ogg`. All three are Ogg Vorbis, 44.1 kHz stereo, 112 kbps.

There is no Al-Baqarah passage here. A `LONG_RECITATION` for 2: 285-286 was once declared with
no recording behind it and no caller that could ever select it; it was removed on 2026-12-31,
because a fragment of scripture that can only ever be text is not a feature. The same CC0 set
on Wikimedia Commons carries 2: 285-286 at 1 min 41 s if the last room is ever given one, and it
would be added here the same way: whole, hash-pinned, and with its own measured gain.

## The licence

| | |
|---|---|
| Reciter | Aaqib Azeez (عاقب عزيز) |
| Recitation | Hafs an Asim, murattal |
| Uploader and licence holder | Wikimedia Commons user Atcovi, own work |
| Licence | CC0 1.0 Public Domain Dedication |
| Licence deed | https://creativecommons.org/publicdomain/zero/1.0/deed.en |
| Attribution required | No |
| ShareAlike | None |
| Content ID registered | No |
| Commercial use | Permitted |
| Redistribution and modification | Permitted |

The deed, verbatim: "The person who associated a work with this deed has dedicated the work to
the public domain by waiving all of his or her rights to the work worldwide under copyright
law, including all related and neighboring rights, to the extent allowed by law." and "You can
copy, modify, distribute and perform the work, even for commercial purposes, all without
asking permission."

The Commons category for these recitations adds, verbatim: "The recitations in this category
should be under the CC0 license (public domain), and therefore, attribution is NOT required -
though if attribution is given, it is preferable to attribute the recitations to the reciter,
'Aaqib Azeez'. There are NO ShareAlike obligations, and the recitations are NOT registered
with YouTube Content ID."

One caveat, recorded rather than glossed: the CC0 is asserted by the uploader, User:Atcovi,
whose name is in the author field as own work, while the description names Aaqib Azeez as the
reciter. The permission field is empty, so there is no separate VRT ticket. Atcovi maintains
the category and describes redoing the recitations for tajweed correction, so this reads as
the producer's release rather than a stranger uploading someone else's recording. It is a
producer's CC0, not a signed release from the reciter. The mitigation costs nothing and is
why the credit line is here.

## Where each file came from

| id | Source page | Original file |
|---|---|---|
| `dhikr-ikhlas` | https://commons.wikimedia.org/wiki/File:Chapter_112,_Al-Ikhlas_(Murattal)_-_Recitation_of_the_Holy_Qur%27an.mp3 | https://upload.wikimedia.org/wikipedia/commons/2/20/Chapter_112%2C_Al-Ikhlas_%28Murattal%29_-_Recitation_of_the_Holy_Qur%27an.mp3 |
| `dhikr-falaq` | https://commons.wikimedia.org/wiki/File:Chapter_113,_Al-Falaq_(Murattal)_v2_-_Recitation_of_the_Holy_Qur%27an.mp3 | https://upload.wikimedia.org/wikipedia/commons/a/ac/Chapter_113%2C_Al-Falaq_%28Murattal%29_v2_-_Recitation_of_the_Holy_Qur%27an.mp3 |
| `dhikr-nas` | https://commons.wikimedia.org/wiki/File:Chapter_114,_Al-Nas_(Murattal)_v2_-_Recitation_of_the_Holy_Qur%27an.mp3 | https://upload.wikimedia.org/wikipedia/commons/8/82/Chapter_114%2C_Al-Nas_%28Murattal%29_v2_-_Recitation_of_the_Holy_Qur%27an.mp3 |

The `.ogg` in this folder is Wikimedia Commons' own Ogg Vorbis transcode of the MP3 on that
page, so there is no local transcode step and no derivative work of ours. `LICENSES.json` holds
the sha256 of each shipped file; `verify:content` fails if a file stops matching it.

## Rules that are not licence rules

CC0 permits modification. This game does not modify these recordings, and must not:

- **Never synthesised.** No text-to-speech recitation, in any file, in any branch. The three
  that were in `public/audio/voice` were removed on 2026-12-29 and the gate forbids their
  return.
- **Never processed.** No pitch shift, no filter, no reverb, no reversing, no layering under a
  scare. The file plays as it was recorded or it does not play. The only thing that changes is
  its gain on the way to the master.
- **Never a monster's.** No creature quotes or mocks a verse, and no creature sound may be
  derived from these recordings.
- **Never the point of a scare.** A recitation is the player's own act, not a cue.
