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

## What stays on screen

| Element | Why it is always visible |
| --- | --- |
| `#survival-status` (health) | the only number that can kill you |
| `#fear-status` (fear) | drives the dhikr voice and the Stalker's hearing |
| `#enemy-state` in `#threat-chip` | coloured by state; quiet when dormant, red and pulsing in a chase |
| `#objective` + `#objective-count` | one line: what you are doing next |
| `#interaction-prompt` | only while something is in front of you |

The dhikr subtitle (`#voice-line`, `#voice-text`, `#voice-mode`) appears only while the survivor
is speaking, and keeps its `PLACEHOLDER VOICE` label.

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
