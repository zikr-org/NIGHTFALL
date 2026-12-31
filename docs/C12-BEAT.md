# C-12 — the room the ending refuses to explain

Beat sheet for the last open thread in the story. Written against `caf14d6`.

## 1. The correction this sheet starts with

`docs/LEVEL-MAP.md` says, in the row for C-12: *"Nothing. No door, no plate, no room anywhere
carries that number."* **The room is built.** `GrayboxLevel.ts:1458` builds the right-hand ward at
centre z -10 and leaves it deliberately empty: the architecture kit draws the worn rectangle where
the beds stood, and the greybox bed boxes are skipped for that one cell so the room does not contain
a bed the kit did not draw. The bed itself is in the laundry, `Laundry_Bed_C12` at (-8.5, -30.4),
parked by the washers.

So the gap is not a room. It is a **number** and a **beat**: nothing in that room says C-12, and
nothing happens when the player walks into it.

The sealed ward in the map's own count is a different cell - the right-hand ward at **z +10**, which
cannot be entered. It is not C-12 and this sheet does not touch it.

## 2. The decision

**C-12 is the right-hand ward at centre z -10, and the player can walk into it.**

The fiction calls it a room; the documents call it a bed. Both are true and that ambiguity is the
thread: a room that is a bed number, with the bed gone. Making it a room he can enter is what turns
the ending's line from a fact he was told into something he stood in.

What he finds:

- the ward's door open, like the other five, and the room empty;
- the worn rectangle on the floor where two beds stood, already drawn;
- one plate on that doorway reading **C-12** (the only thing missing, see §5);
- the call he can silence is at the nurses' station, and the room it comes from is this one.

What he does not find: a bed, a body, a document, a door that opens into anything, or an
explanation.

## 3. The line

One line, on first entry to that ward, in his voice:

> «مكان السرير لسه باين في الأرض. C-12 نزل الغسيل.»

It states only what he can see and what he already read in the transfer manifest. It does not
explain who moved the bed, why the call came back, or who answered the third call from inside an
empty room. Those are the ending's open thread and they stay open.

Rules it follows, from the bible: no mechanic, no gate, no objective; the room is optional and a
player who never enters it loses only the line.

## 4. What the ending gains

`ENDING_LINE` reads «النداء اللي في الغرفة C-12 وقف قبل ما تخرج. محدش عرف ليه.» After this beat the
line is a thing the player has been to. Before it, it named a room that did not exist anywhere he
could stand.

The call system's own rule already holds and does not change: the call goes dead when the exit door
opens, on every path, whether or not the player ever touched the panel (`C12Call.ts`, states
lit / silenced / relit / dead).

## 5. What each lane owes

- **Environment:** one plate on the right-hand ward doorway at centre z -10, reading `C-12`, hung
  the way the kit already hangs a plate on every doorway it labels. Nothing else - no bed, no
  props, no new room. The worn rectangle is already drawn.
- **Audio:** nothing new. The ring exists at the station; whether the same ring should be audible
  faintly from this ward is a question for the audio lane and not a requirement of the beat.
- **Story (next patch from this lane):** the line above, the register entry in the same patch, a
  first-entry trigger on that ward's footprint, and a state read that shows it fires once and does
  not fire again.

## 6. What stays unexplained, on purpose

Who moved the bed. Why the call came back after it was silenced. Who answered the third call from
inside an empty room. The generator stopping at the same moment. None of these are answered here,
in any document, or in the ending. The room exists so that the refusal has a place to happen.
