# Lilian — voice generation sheet

Same shape as the survivor and monster sheets: one row per line, `id`, `voice`, `instructions`, `text`.
Text is Egyptian colloquial Arabic. Nothing here is processed, pitched, filtered or timed to a scare.

## Voice

| field | value |
|---|---|
| id | `lilian` |
| voice | Female, Egyptian Arabic (Cairo), late twenties. Low and level. Slightly dry, a little sharp, never sweet. |
| build | Close mic, no reverb, no breath compression tricks. The game adds its own space. |
| contrast with Layl | He whispers and breaks when he is frightened. She does not whisper: she speaks at a normal low volume when it is safe, and goes completely silent when it is not. She must never sound like a male voice pitched up, and never like any of the six monsters (all of which are processed). |
| do not | Do not act the fear. Do not cry, do not plead, do not perform. The scariest thing she does is give a practical instruction in a level voice. |

## Lines

| id | voice | instructions | text |
|---|---|---|---|
| `lilian.meet` | lilian | Through a door. Mouth close to the wood, hoarse from thirst, breath irregular, a day and a half without speaking. Not a call for help. | في حد؟ … أنا سامع نفس. لو انت بره، متجيش بسرعة. في حاجة في الممر. |
| `lilian.pry` | lilian | The shelf starts to move. Panic she is controlling badly, half a second too fast. | استنى… استنى، أنا ورا الباب. |
| `lilian.names` | lilian | First look at him, standing. Dry and appraising: she sizes him up before she thanks him. The last clause is almost amused. | أنا ليليان. أنا كنت شغالة هنا… الكهربا. وأنت شكلك تعبان أوي. |
| `lilian.stalker-first` | lilian | Whisper. The only time she whispers on purpose. Flat disbelief, not a scream. | شفت ده؟ … ده مش عيان. العيان مش بيمشي كده. |
| `lilian.chase` | lilian | Shouted, but only as loud as it needs to be to carry two metres. Urgent, not hysterical. | اجري يا ليل! متبصش ورا! |
| `lilian.calm` | lilian | Close, quiet, slower than her normal speech. She is steadying him, not herself. | خلاص يا ليل. أنا معاك. خد نفس، إحنا لسه هنا. |
| `lilian.wait` | lilian | Agreeing, then the second half is not a joke: she has been left before. | ماشي، هستنى. بس متطولش… أنا مش هستنى كتير تاني. |
| `lilian.follow` | lilian | Two words. Practically a shrug. | أنا وراك. |
| `lilian.light` | lilian | Taking the torch. Businesslike, with the attention moving outward to the corridor. | هشيل النور… خلي عينك على الممر. |
| `lilian.leave` | lilian | He is walking away. Quiet, level, no pleading. One attempt only. | لو سامعني… متسيبنيش. |
| `lilian.revived` | lilian | On her feet again, hurt. Grateful and annoyed in the same breath. | أنا لسه معاك… بس مش هقدر أجري. |
| `lilian.dying` | lilian | Her last line. No tremor, no sob. She uses his name and then it is over. | ليل… خد بالك من نفسك. |

## Not in this sheet

- **The scream.** Wordless, one take, and it must be a real human scream recorded clean: no processing, no pitch, no filter, no layering. It is the only full scream in the game and it is the loudest thing the player will hear. Do not synthesise it.
- **Footsteps and breath.** Generated in code like the rest of the soundscape, not recorded. Her step rhythm is a hitch: left foot, then a shorter softer right foot.
