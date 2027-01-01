# NIGHTFALL HUD

The HUD answers five questions and nothing else: **how hurt am I, how afraid am I, where is the
threat, what am I doing next, what is in front of me.** Everything else is either a short toast
when it changes or a line inside the status drawer.

## Layout

`#hud` in `index.html` is a single CSS grid that fills the viewport. Every block owns its own
grid cell, so blocks cannot overlap at any width; the breakpoints only rearrange the cells.

Desktop (`> 700px`, fine pointer):

```
objective        threat chip        audio + options
                 alert banner
vitals           message lane       controls hint
```

Phone (`<= 700px` or coarse pointer):

```
objective        audio + options
vitals           threat chip
alert banner (full width)
message lane (right of the virtual stick)
action dock (five buttons, full width)
```

The vitals rows take their width from the grid cell, never a fixed width: the Arabic
threat strings are wider than the English ones and a fixed 250px row ran under the chip.
Below 380px the vitals and the chip get their own rows instead of sharing one.

The message lane stacks, bottom up: interaction prompt, dhikr subtitle, toast. On a phone the
lane is inset past the virtual stick so the prompt and the survivor's voice never sit under the
player's thumb.

### The phone he plays on

873 x 393 CSS at DPR 2.75 is 2400 x 1080 device pixels: a Redmi Note 11 in landscape, touch. It is
wide enough to miss the `max-width: 700px` arm and short enough to take the `max-height: 520px`
one, so the layout there is `objective | controls` on top, `vitals | threat` in the middle and
`message | actions` on the bottom. Three things were settled against a frame at that size rather
than against a rect audit:

- **The action dock sizes to its label.** `flex: 1 1 0` split the bottom row five ways, which left
  «شغّل الكشاف» a 33 px box and broke it onto two lines inside a 44 px button. The buttons are now
  `flex: 0 0 auto` with `white-space: nowrap`, so the dock is as wide as its words and the message
  lane gives up the difference.
- **The corner controls are one row on a short landscape phone.** Stacked, the audio, settings and
  pause buttons ran 94 px down the inline-start edge and sat on the lit ward sign on the wall
  behind the player, and neither could be read. In a row they end above the sign. They are also
  near-opaque now: a control the player is meant to hit cannot depend on the set dressing under it.
- **The sound button is a button, not a sentence.** «دوس عشان تشغّل الصوت» filled the corner of a
  873 px frame like a banner; before the first tap it now reads «شغّل الصوت».

### The chapter card

The card is a plate on the top edge, sized to its words, and it is the only HUD surface that is
allowed to be a card. It used to hang at `bottom: calc(16% + 88px)` on a radial scrim that faded
to nothing at its own edges: at 873 x 393 that put its paragraph across the survivor's back and the
lit corridor behind him - the one line telling him what to do was the least legible thing in the
frame - and the scrim dimmed the character into the floor at the exact moment the card was up.
The middle of the frame belongs to the room; a beat that fires mid-play cannot take it. At the top
edge the card sits over the ceiling, the survivor stays lit, and 7.5 s later it is gone.

## What is on screen, and when

The five questions the HUD answers are still the five. What changed is that most of the answers are
not always worth a permanent block, so the CSS shows each one only when it can matter. This table is
the CSS, not the intent - keep it that way, and if a rule below changes, change the row with it.

| Element | On screen when | Where the rule lives |
| --- | --- | --- |
| `#objective` + `#objective-count` | always: one line, what you are doing next | `#objective-block` in the grid |
| `#interaction-prompt` | only while something is in front of you | `hidden` until `Interactions` arms it |
| `#survival-status` (health) | only when he is hurt - full health is not information | `styles.css` `#vitals[data-hurt="true"]` |
| `#fear-status` (fear) | the word, when fear is high; never a bar | `#vitals[data-fear="high"]` |
| `#threat-chip` (`#enemy-state`) | only while a creature is awake: dormant is silence | `#threat-chip { display: none }`, opened by the chip's own state |
| `#flashlight-action` | always, dimmed until the torch is owned | `#touch-controls`, `opacity: .42` while disabled |
| `#defense-action`, `#breath-action` | only while a creature is near | `html[data-threat="investigate"|"search"|"chase"]` |
| `#audio-action` | until the first tap teaches the gesture | `#audio-action:not(.needs-tap) { display: none }` |
| `#settings-action`, `#inventory-action` | never in the bar: both are in the pause menu | `styles.css` 413 and 416 |
| `#threat-warning` (alert banner) | 5.5 s after the event that raised it | `HudSystem` fade |
| `#chapter-card` | 7.5 s per beat; the HUD's readings stand down under it | `ChapterSystem`, `html[data-card-shown]` |

A frame of the whole HUD at 873 x 393 DPR 2.75 (three poses: start card, torch lit, a chase) shows
what that adds up to: the dock is one button until a creature is close, then three; the health row is
absent until he is hit; and the middle of the screen - the survivor, the corridor, the thing coming
down it - is never covered.

The dhikr subtitle (`#voice-line`, `#voice-text`, `#voice-mode`) appears only while the survivor
is speaking, and keeps its `PLACEHOLDER VOICE` label.

### The stick's contrast, as delivered rather than as calculated

The touch stick is judged against the corridor floor it sits on, and the delivered numbers are lower
than the ones the patch that fixed it quoted, because `.nf-touch__stick` carries `opacity: 0.8` and
the arithmetic was done on the border's own alpha. Measured from a frame at 873 x 393 DPR 2.75, floor
`rgb(23,26,28)`:

| Part | Composited pixel | Contrast |
| --- | --- | --- |
| ring border | `rgb(112,117,118)` | 3.76:1 (the note said 4.33:1) |
| knob rim | `rgb(140,146,151)` | 5.58:1 (the note said 5.97:1) |
| knob fill | `rgb(19,24,28)` | 1.02:1, deliberately darker than the floor |

Both borders clear the 3:1 non-text minimum, which is the standard that applies to a control's
outline, and the fill is meant to sit under the floor so the rim carries the shape. The lesson is the
number, not a change: a contrast ratio computed on a child's own colour is wrong whenever a parent
composites it, and this one is re-derived wrong every time it is quoted.

## What becomes a toast

`HudSystem` watches the elements the gameplay systems already write to and surfaces a change for
3.8 seconds, then drops it: checkpoint saves, substation state, circuit state, flash-burst count,
entering hiding, a dead flashlight battery, and the circuit route when the utility key is found.

## What moved into the status drawer

`#inventory-panel`, opened with **Tab**, **I**, or the dock button, holds the objective
checklist, carried items, and every system line that used to sit on screen: flashlight, flash
burst, security circuit, substation, checkpoint, hiding hint, voice mode, audio, performance,
and the full control list. Gameplay systems keep writing to those elements; only their
placement changed.

## Alerts

`#threat-warning` is set by several systems and none of them ever dismissed it, so warnings used
to stay on screen for the rest of the run. `HudSystem` fades each alert after 5.5 seconds. The
threat chip still shows the persistent state, so nothing is lost when a banner goes away.

## Preferences

Reduced Motion and High Contrast both still work. Under Reduced Motion the chase pulse stops but
the chip keeps its colour and its word; under High Contrast every HUD surface goes to black with
a white border and the type goes to `#fff2a8`. The accessibility panel and the status drawer
close each other, so two panels are never open at once.

## Verification

Screenshots at 390x844 and 1280x720 are checked with a rect audit (`overlaps`, `outOfBounds`,
`clipped`) rather than by eye. The audit is a one-off harness, not part of CI.

## The bearing tape

Added 1 Jan, under the objective line and inside `#objective-block`, because the objective line said
what to do and nothing said which way. It is one hairline scale with a gold mark for the objective's
bearing, the distance in metres, and `تحت` / `فوق` when the objective is on another floor. Full
account, including why the four alternatives were rejected and what would prove it wrong, is in
`docs/WAYFINDING.md`.

Two consequences for this document's own rules:

- It inherits the `html[data-card-shown="true"] #objective-block` stand-down, so it is off screen
  under a chapter card along with the line it belongs to.
- It is `aria-hidden`: it is the objective line's fact in a spatial form and it is rewritten ten
  times a second. A screen reader follows the line, not the tape.
