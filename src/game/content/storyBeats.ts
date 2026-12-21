/**
 * The narrative the player actually meets, chapter by chapter.
 *
 * Rules this file follows, from docs/STORY-BIBLE.md:
 * - Egyptian colloquial Arabic, the same register as the documents and the HUD.
 * - Every chapter says where the player is and what it costs them, and none of them
 *   explains the building, the evacuation or THE STALKER. Each beat opens a question.
 * - The survivor is unnamed, has no backstory, and does not narrate the world.
 * - Nothing here is a mechanic: a beat never gates a door, an objective or survival.
 */

export interface StoryArea {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface StoryBeat {
  id: string;
  /** 0 is the opening; 1-7 are the chapters of the story bible. */
  chapter: number;
  title: string;
  line: string;
  /** The player must be standing inside this footprint for the chapter to begin. */
  area: StoryArea;
}

/** Shown once, as the player takes control. It sets the night, not the plot. */
export const OPENING_BEAT: StoryBeat = {
  id: "opening",
  chapter: 0,
  title: "بداية الليل",
  line: "المستشفى فاضي، والليل لسه ما خلصش. لازم أطلع من هنا قبل ما الصبح يجي وأنا اللي مش لاقي الباب.",
  area: { minX: -9.2, maxX: 9.2, minZ: -15.2, maxZ: 15.2 }
};

/** Chapter 07 closes on one thread deliberately left open, per the story bible. */
export const ENDING_LINE = "النداء اللي في الغرفة C-12 وقف قبل ما تخرج. محدش عرف ليه.";

export const STORY_BEATS: StoryBeat[] = [
  {
    id: "chapter-01-ward-c",
    chapter: 1,
    title: "الفصل ١ — عنبر C",
    line: "الوردية الليلية ما قفلتش. الأسرة فاضية، واللافتات لسه منوّرة، ومحدش كتب على الباب إن الدور ده اتساب.",
    area: { minX: -9.2, maxX: 9.2, minZ: -15.2, maxZ: 8.5 }
  },
  {
    id: "chapter-02-security",
    chapter: 2,
    title: "الفصل ٢ — الأمن",
    line: "البوابة بتتقفل بكهربا مش بمفتاح. لو رجّعت الدايرة هتفتح، وأنا مش متأكد إني عايز أشوف اللي وراها.",
    area: { minX: -2.2, maxX: 2.2, minZ: -15.2, maxZ: -11.0 }
  },
  {
    id: "chapter-03-undercroft",
    chapter: 3,
    title: "الفصل ٣ — تحت الأرض",
    line: "الممر ده بينزل تحت المستشفى. المولّد هو اللي بيشغّل الطوارئ، وهو اللي بيقف كل ما حد يتكلم.",
    area: { minX: -5.2, maxX: 5.2, minZ: -48.9, maxZ: -15.2 }
  },
  {
    id: "chapter-04-laundry",
    chapter: 4,
    title: "الفصل ٤ — الغسيل",
    line: "غسيل المستشفى كله هنا. اللي نزلوا تحت ما نزلوش كلهم مع بعض، وسرير واحد نزل الغسيل بدل ما ينزل معاهم.",
    area: { minX: -11.2, maxX: -2.1, minZ: -33.5, maxZ: -26.5 }
  },
  {
    id: "chapter-05-records",
    chapter: 5,
    title: "الفصل ٥ — الأرشيف والعزل",
    line: "الورق هنا بيتكلم عن ناس. غرفة العزل ٢ مقفولة من جوه، والسرير اللي فيها متسوّى لحد دلوقتي.",
    area: { minX: 2.1, maxX: 10.2, minZ: -37.6, maxZ: -31.7 }
  },
  {
    id: "chapter-06-control",
    chapter: 6,
    title: "الفصل ٦ — غرفة التحكم",
    line: "اللي كان قاعد هنا كان شايف كل حاجة على الشاشات. الكاميرا اللي على باب الخدمة اتظبطت على حاجة تانية، وبعدها بقت سودا.",
    area: { minX: 5.1, maxX: 13.2, minZ: -48.9, maxZ: -41.4 }
  },
  {
    id: "chapter-07-exit",
    chapter: 7,
    title: "الفصل ٧ — باب الطوارئ",
    line: "الباب قدامي، والسويتش جنبه. اللي ورايا مش هيفضل ورايا كتير.",
    area: { minX: -2.7, maxX: 2.7, minZ: -54.7, maxZ: -48.8 }
  }
];
