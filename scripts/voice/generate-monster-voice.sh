#!/usr/bin/env bash
# NIGHTFALL — generate the monsters' spoken lines.
#
# One voice identity per creature so each is recognisable with your eyes closed. Run this
# where the tools CLI is available (main agent); it writes one WAV per line into
# /tmp/nightfall-monster-voice with ids the build can use directly.
#
# HOW THESE FIT THE AUDIO LAYER (agreed split):
# - MonsterVoices (procedural) carries movement, presence and the sound of a creature in the
#   room: footsteps, breath, the drone under the Presence. It never stops for these lines.
# - These clips carry the moments: what a creature says when it has noticed you. They play
#   once, at the moment, and the procedural layer ducks under them for their length so the
#   two never talk over each other.
# - The Presence is the exception: its line is three takes of the same words in three voices,
#   meant to be played simultaneously. Mix them; never pitch-shift one take to fake the others.
#
# The hard line holds here too: no creature quotes or mocks a verse, and the invented tongue
# is its own language, never a real sacred or liturgical text.
set -u
OUT="${OUT:-/tmp/nightfall-monster-voice}"
mkdir -p "$OUT"
ok=0; fail=0

gen () {
  local id="$1"; local voice="$2"; local instructions="$3"; local text="$4"
  echo "== $id ($voice)"
  if tools speak --voice "$voice" --instructions "$instructions" --json --text-stdin > "$OUT/$id.json" <<EOF
$text
EOF
  then
    local path
    path=$(jq -r '.audio.file_path // empty' "$OUT/$id.json")
    if [ -n "$path" ] && [ -f "$path" ]; then
      mv "$path" "$OUT/$id.wav"
      ok=$((ok+1))
      return 0
    fi
  fi
  fail=$((fail+1))
  echo "FAILED: $id" >&2
}

# --- THE STALKER: gravelly, wet, slow, close. Never shouts.
S_STALKER="A tall patient-thing in a dark hospital corridor. Arabic broken and slow, as if the mouth is wet and the throat is not used to words. Egyptian Arabic pronunciation of the fragments, the invented words spat low and drawn out. No emotion, no shouting, very close to the microphone."
gen stalker-1 Algenib "$S_STALKER" "<whispering> سَكِين… سَكِين…"
gen stalker-2 Algenib "$S_STALKER" "<whispering> خَزْوَلَك…"
gen stalker-3 Algenib "$S_STALKER" "<whispering> أنت… أنت اللي… فاضل."
gen stalker-4 Algenib "$S_STALKER" "<whispering> مَشْيَك… بَسْمَعُه."

# --- THE CRAWLER: youthful, dry, fast, from above. Childlike repetition.
S_CRAWLER="A childlike thing hanging from a ceiling, speaking fast and dry with almost no breath, Egyptian Arabic from Cairo, playful in the worst way, ending sentences on a click of the tongue. Close to the ear."
gen crawler-1 Leda "$S_CRAWLER" "<whispering> فوق… أنا فوق… مش تحت."
gen crawler-2 Leda "$S_CRAWLER" "<whispering> بتنفس… بتنفس… سامعك."
gen crawler-3 Leda "$S_CRAWLER" "<whispering> تعالى… تعالى… مش هتعب."

# --- THE PRESENCE: no Arabic at all. Three takes to be played together.
S_PRESENCE="Something without a body speaking its own invented language. No breath, no emotion, no rhythm, words spaced far apart as if each one costs something. Not Arabic, not any real language, never melodic."
gen presence-1-low Schedar "$S_PRESENCE" "سَمْخَر… نَغْثُور… أُوبَال."
gen presence-1-mid Charon "$S_PRESENCE" "سَمْخَر… نَغْثُور… أُوبَال."
gen presence-1-high Achernar "$S_PRESENCE" "سَمْخَر… نَغْثُور… أُوبَال."

# --- THE NURSE: flat, clinical, no breath. She never raises her voice.
S_NURSE="A night nurse still doing her rounds. Flat clinical Egyptian Arabic from Cairo, no breath, no threat in the tone, every sentence cut off hard at the end. Quiet and level, which is what makes it frightening."
gen nurse-1 Erinome "$S_NURSE" "الجرعة… الجرعة فاتت."
gen nurse-2 Erinome "$S_NURSE" "اقعد… اقعد في السرير."
gen nurse-3 Erinome "$S_NURSE" "صوتك… صوتك عالي."

# --- THE PATIENT: soft, wet, apologetic.
S_PATIENT="A patient who is sorry about what is happening. Soft, wet, apologetic Egyptian Arabic from Cairo, short breaths between phrases, the voice trailing off at the end of each line."
gen patient-1 Umbriel "$S_PATIENT" "أنا آسف… أنا آسف… مكانش قصدي."
gen patient-2 Umbriel "$S_PATIENT" "مش عايز أمسكك… بس مش قادر أقف."
gen patient-3 Umbriel "$S_PATIENT" "ساعدني… ساعدني… أنا برد."

# --- THE WARDEN: metallic, official, decaying announcement.
S_WARDEN="A recorded announcement that has been playing for years. Metallic, slow, official Egyptian Arabic from Cairo, every word separate, no threat stated, a second quieter echo of the same voice just behind it."
gen warden-1 Alnilam "$S_WARDEN" "التصريح… التصريح لو سمحت."
gen warden-2 Alnilam "$S_WARDEN" "المنطقة دي… مقفولة."
gen warden-3 Alnilam "$S_WARDEN" "كَشْرُوم… كَشْرُوم…"
gen warden-4 Alnilam "$S_WARDEN" "أنا… أنا المسؤول هنا."

echo
echo "generated: $ok   failed: $fail"
ls -1 "$OUT"/*.wav 2>/dev/null | sed "s#$OUT/##"
