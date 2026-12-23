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
  line: "المستشفى فاضي، والليل لسه ما خلصش. لازم أطلع من هنا قبل الصبح.",
  area: { minX: -9.2, maxX: 9.2, minZ: -15.2, maxZ: 15.2 }
};

/** Chapter 07 closes on one thread deliberately left open, per the story bible. */
export const ENDING_LINE = "النداء اللي في الغرفة C-12 وقف قبل ما تخرج. محدش عرف ليه.";

/**
 * The ending he gets when he goes through alone.
 *
 * Same night, same open thread, and a price he can read: the escape was always conditional on
 * her, so a run that ends without her must not close on the same line as one that ends with
 * her. It is an ending, not a failure screen - no objective changes because of it.
 */
export const ENDING_LINE_ALONE = "خرجت لوحدي. الباب قفل ورايا، ومحدش نده عليّا من جوه.";

export const STORY_BEATS: StoryBeat[] = [
  {
    id: "chapter-01-ward-c",
    chapter: 1,
    title: "الفصل ١ // العنابر",
    line: "الوردية الليلية ما قفلتش. الأسرة فاضية، واللافتات لسه منوّرة، ومحدش كتب على الباب إن الدور اتساب.",
    area: { minX: -9.2, maxX: 9.2, minZ: -15.2, maxZ: 8.5 }
  },
  {
    id: "chapter-02-security",
    chapter: 2,
    title: "الفصل ٢ // الأمن",
    line: "البوابة بتتقفل بكهربا مش بمفتاح. لو رجّعت الدايرة هتفتح، وأنا مش متأكد إني عايز أشوف اللي وراها.",
    area: { minX: -2.2, maxX: 2.2, minZ: -15.2, maxZ: -11.0 }
  },
  {
    id: "chapter-03-undercroft",
    chapter: 3,
    title: "الفصل ٣ // تحت الأرض",
    line: "الممر ده بينزل تحت المستشفى. الهوا هنا تقيل، والصوت بيرجع قبل ما أتكلم.",
    // The line is about arriving at the bottom, not about reaching the gate. The footprint used to
    // start at z -15.2, which is the security gate on the flat floor at grade - so it fired 1.2 m
    // before the first step, while the player was still standing above the descent the line
    // describes. It now starts at -22.6, on the bottom landing, with the flight behind him and the
    // undercroft in front: "this corridor goes down under the hospital" said by someone who has
    // just come down it.
    area: { minX: -5.2, maxX: 5.2, minZ: -48.9, maxZ: -22.6 }
  },
  {
    id: "chapter-04-laundry",
    chapter: 4,
    title: "الفصل ٤ // الغسيل",
    line: "الغسيل لسه مبلول. يعني الشغل وقف في نصه.",
    area: { minX: -11.2, maxX: -2.1, minZ: -33.5, maxZ: -26.5 }
  },
  {
    id: "chapter-05-records",
    chapter: 5,
    title: "الفصل ٥ // الأرشيف والعزل",
    line: "الورق هنا فيه اسم كل واحد عدّى من هنا. أنا مش عارف اسمي هيتكتب فين.",
    area: { minX: 2.1, maxX: 10.2, minZ: -37.6, maxZ: -31.7 }
  },
  {
    id: "chapter-06-control",
    chapter: 6,
    title: "الفصل ٦ // غرفة التحكم",
    line: "الكرسي لسه مدوّر ناحية الشاشات. اللي كان قاعد هنا قام بسرعة.",
    area: { minX: 5.1, maxX: 13.2, minZ: -48.9, maxZ: -41.4 }
  },
  {
    id: "chapter-07-exit",
    chapter: 7,
    title: "الفصل ٧ // باب الطوارئ",
    line: "الباب قدامي والسويتش جنبه. لو فتحته، مش هرجع تاني.",
    area: { minX: -2.7, maxX: 2.7, minZ: -54.7, maxZ: -48.8 }
  }
];
