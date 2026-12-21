# Sprint 19 — Environmental Narrative Expansion

**Status:** first in-level expansion delivered; the full chapter structure remains in progress.

## Delivered

- Added a third interactable document, `night-shift-log`, on the nurses' station counter.
- The log records a self-triggered call from room C-12 after its bed was transferred downstairs; after the third call the generator stops again.
- The handwritten warning asks staff not to open the service door before security returns.
- The document links the existing Patient Note ("the lights began answering back") to the Substation Incident Report (the breaker was opened deliberately) without explaining THE STALKER's origin.
- The story-note layout now preserves paragraph breaks for multi-line documents.
- Updated Story Bible, GDD, QA checklist, and content verification to include the new item.

## Narrative guardrails

- The Survivor remains unnamed.
- THE STALKER's origin remains unresolved.
- The Night Shift Log does not prove that C-12 is haunted or identify the voice.
- No new NPC, objective, save field or chapter transition is implied by this pickup.
- Arabic voice and religious-text rules remain in docs/ARABIC-VOICE-SCRIPT.md; browser speech is still a placeholder, not actor recording.

## Remaining Sprint 19 work

- Create the laundry/service story beat only when its room and route are implemented.
- Add a transfer manifest and security log with consistent dates/authors.
- Add localization parity and narrative continuity checks.
- Consider a journal/evidence list only after playtesting confirms that document discovery needs additional support.

## Acceptance

- [x] Three unique story pickup IDs exist in the candidate.
- [x] Each opens the correct authored document.
- [x] Line breaks are preserved.
- [x] Static content verifier checks the Night Shift Log handler.
- [ ] Manual in-level reachability and reading test on desktop and touch.
