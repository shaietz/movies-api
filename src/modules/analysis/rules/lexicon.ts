import type { Aspect } from '../analysis.schema';

/**
 * Word lists for the rules analyzer. Entries are lowercase, and may be phrases (words
 * separated by single spaces). The longest matching entry wins.
 */
const list = (entries: string): string[] =>
  entries
    .split(/[,\n]/)
    .map((entry) => entry.trim())
    .filter(Boolean);

export const ASPECT_KEYWORDS: Record<Aspect, string[]> = {
  acting: list(`
    acting, acted, well-acted, actor, actors, actress, actresses, cast, casting,
    performance, performances, performer, performers`),
  plot: list(`
    plot, plots, story, stories, storyline, storytelling, script, screenplay, writing,
    well-written, narrative, dialogue, dialog, characters, ending, twist, twists`),
  directing: list(`
    directing, directed, well-directed, direction, director, directors, director's,
    filmmaking, pacing`),
  cinematography: list(`
    cinematography, cinematographer, camera, camerawork, visuals, visually, imagery,
    lighting, photography, shots, well-shot, beautifully shot, well shot, poorly shot, badly shot`),
  music: list(`
    music, musical score, soundtrack, soundtracks, score, songs, song, composer`),
};

export const POSITIVE_WORDS = list(`
  amazing, astonishing, awesome, beautiful, beautifully, best, better, breathtaking, brilliant,
  brilliantly, captivating, charming, clever, compelling, convincing, couldn't be better,
  delightful, engaging, enjoyable, enjoyed, excellent, exceptional, exciting, fantastic, fine,
  flawless, fresh, fun, funny, good, gorgeous, great, gripping, haunting, impressive,
  incredible, inspired, love, loved, lovely, loves, magnificent, masterful, masterfully,
  masterpiece, memorable, moving, original, outstanding, perfect, perfectly, phenomenal,
  powerful, recommend, recommended, remarkable, riveting, smart, solid, spectacular, strong,
  stunning, sublime, superb, superbly, talented, tense, terrific, thrilling, top-notch, touching,
  unforgettable, well, well-acted, well-directed, well-shot, well-written, wonderful, wonderfully`);

export const NEGATIVE_WORDS = list(`
  amateurish, annoying, atrocious, awful, bad, badly, bland, bored, boring, cheap, cliche,
  cliched, clichéd, clumsy, confusing, could have been better, disappointed, disappointing,
  disappointment, did not like, didn't like, dreadful, dull, fails, fell flat, falls flat, flat, forced, forgettable, garbage,
  generic, hate, hated, horrible, incoherent, irritating, lacked, lacking, lacks, laughable,
  lazy, let down, letdown, lifeless, mediocre, mess, messy, nonsensical, nothing special, overhyped, overrated, painful,
  pathetic, pointless, poor, poorly, predictable, ridiculous, rushed, shallow, slow, sloppy,
  stupid, tedious, terrible, terribly, tiresome, trash, ugly, unbearable, unconvincing, uneven,
  uninspired, unwatchable, waste, wasted, weak, wooden, worse, worst`);

/** Phrases that contain an opinion or negation word but express neither. */
export const NEUTRAL_PHRASES = list(`
  as well, bad guy, bad guys, good guy, good guys, love interest, love story, not only,
  nothing short of`);

/** Flip an opinion word that follows shortly after. Words ending in "n't" count too. */
export const NEGATIONS = list(`
  not, never, no, nothing, without, hardly, barely, neither, nor, cannot, isnt, wasnt, dont, didnt`);

/** Start a new clause and signal contrast. */
export const CONTRAST_WORDS = list(`
  but, however, although, though, yet, while, whereas, despite, except`);

/** A clause opening with one of these has its own subject, not the previous clause's aspect. */
export const NEW_SUBJECT_WORDS = list(`
  i, i'm, i've, we, you, he, she, they, it, it's, its, this, that, the, these, those, my, our,
  overall`);

/**
 * Deliberately blunt: "the ending was great" is flagged although it reveals nothing. This
 * is the no-LLM baseline, and telling the two apart is what the LLM versions are for.
 */
export const SPOILER_PHRASES = list(`
  the ending, turns out, turned out, dies, died, the twist, plot twist, gets killed, is killed,
  was killed, killed by, the killer is, the killer was, the real killer, is revealed, was dead,
  all along, the whole time, all a dream, in the end, final scene, spoiler alert, spoilers ahead`);
