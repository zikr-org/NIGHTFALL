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
