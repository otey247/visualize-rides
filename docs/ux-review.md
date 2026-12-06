# UX review

This is the review record for applying the Human-Centered Application Design Standard, version 1.0.0, to the explainer page. Requirement IDs refer to that standard's catalog. The record covers one audit-and-fix pass. It is not a WCAG conformance statement, and no representative-user testing was done.

## Scope

| Field | Value |
| --- | --- |
| Product and build | The explainer page shell (`src/studio/director.mjs`, `director.css`, `engine/stage.mjs`) and the five built examples, on the commit that adds this file |
| Review date | 6 December 2026 |
| Reviewer | The coding agent that made the changes. This is a self-review, not an independent one |
| Environment | Local build, opened from disk in headless Chromium with software WebGL |
| Roles exercised | One: a viewer. The page has no accounts or permissions |
| Primary tasks | T1 follow the story step by step. T2 read a value while the ride moves. T3 change a preset or slider and see the effect. T4 solve the challenge. T5 change a display or sound setting |
| States exercised | Every step of all five examples (through the Chrome gate); challenge unsolved, solved and hidden; Tune open and closed; captions on and off; sound on and off; chart open and closed; ride frozen and moving; light and dark themes; reduced motion; forced colors |
| Devices and input methods | Window sizes 1280×720, 1024×700, 640×360, 390×780 and 320×640. Mouse and keyboard. No touch device and no screen reader were used |
| Data and integration boundaries | None. The page is self-contained and writes nothing |
| Applicable profile | Base standard plus its Otey visual and writing profile |

**Intended viewer (assumption):** someone curious about how a ride works, with school-level physics at most, on a laptop or a phone. They did not build the page and do not know how it was made.

## Outcome

Fourteen defects were found and fixed in the shared page shell, so every explainer inherits the fixes. All five examples pass their tests and the Chrome gate with the new shell. Three limitations remain open and are listed at the end. The storyboard text of the five examples was reviewed and kept as written.

## Coverage

| Requirement | Task and state | Status | Evidence | Limitation or follow-up |
| --- | --- | --- | --- | --- |
| TASK-01 | T1 to T5 defined above | Pass | This record; `docs/using-the-skill.md` control table | Viewer profile is an assumption |
| TASK-02 | Control and setting names | Pass | `ux-review/desktop-challenge-tune-open.webp` | "Tune" is kept as the ride-design term the challenges refer to |
| TASK-03 | T4, challenge solved | Pass | `ux-review/challenge-solved.webp`; solved state is set by the model's own check | The page creates no record; "Solved" lasts for the visit |
| TASK-04 | Roles and scopes | Not applicable | One role, no data sources, no dates | |
| COPY-01 | All shell strings | Pass | Content decisions below | |
| COPY-02 | Physics terms in narration | Pass | Storyboards of the five examples | Reviewed by reading, not with learners |
| COPY-03 | Page without `about` or `hint` | Pass | Test "renders no subtitle or hint when a page gives none" in `src/studio/director.test.mjs` | |
| COPY-04 | Costs, limits, irreversible effects | Not applicable | The page has no action with a cost or a permanent effect | |
| COPY-05 | Buttons and messages | Pass | F4, F5, F13 below | |
| COPY-06 | Orbit and key help | Pass | Hint under the title; it switches to the keyboard version while the 3D view has focus | The hint is hidden below 920 px wide |
| INT-01 | Narration progress, challenge status | Pass | Progress bar follows the audio clip or speech; status text comes from the model | |
| INT-02 | Pause narration, Freeze ride | Pass | Keyboard walkthrough: readings held while frozen, moving again after | |
| INT-03 | Sliders | Pass | Native range inputs bounded by the model's limits; the gate tries every slider extreme | |
| INT-04 | Recovery | Pass | Slider and preset state survive hiding the card, Tune or captions; Reset view restores the camera | Changing step resets sliders to the step's values by design |
| INT-05 | Context between steps | Pass | Chosen preset persists across steps | |
| INT-06 | Conventions | Pass | F3, F11 | |
| INT-07 | Shortcuts | Pass | Arrow keys and Space, shown in button tooltips | |
| INT-08 | Stale, duplicate, partial work | Not applicable | Nothing is written or submitted | |
| VIS-01 | All listed window sizes | Pass with limitation | `ux-review/narrow-390-challenge.webp`, `narrow-320-challenge.webp` | Short windows: see open item O1 |
| VIS-02 | Grouping | Pass | Top bar, cards row, bottom stack | |
| VIS-03 | Controls look like controls | Pass | F2 | |
| VIS-04 | State beyond color | Pass | Settings show state in words; `ux-review/forced-colors.webp` | Chart legend dots are not drawn in forced colors; each curve keeps its text label |
| VIS-05 | Visual profile | Pass | F9; neutral chrome in all captures | Saturated color remains in the 3D scene and chart, where it encodes physical quantities |
| VIS-06 | States | Pass with limitation | States listed in Scope; F13 | The WebGL failure message was not triggered in a real browser without WebGL |
| A11Y-01 | Names and structure | Pass | F1, F6; test "gives every control a name" | Not checked with a screen reader |
| A11Y-02 | Keyboard and focus | Pass | 21 tab stops walked, each with a visible focus ring; F7, F8 | |
| A11Y-03 | Contrast and alternatives | Pass | F10; secondary text 4.88:1 or better on both themes | Measured from token values, not from every rendered pixel over the model |
| A11Y-04 | Reflow and targets | Pass with limitation | Nothing leaves a 320 px window; step targets are 28 px tall | O1 |
| A11Y-05 | Status changes | Pass | Challenge status is a status region; live readings are no longer announced every frame (F6) | Not checked with a screen reader |
| A11Y-06 | Motion, dragging, timing | Pass | Freeze ride; starts frozen under reduced motion; keyboard orbit and Reset view alongside dragging | Orbit has no on-screen buttons for touch users who cannot drag: O2 |
| AI-01 to AI-06 | AI output in the page | Not applicable | The built page contains no AI feature. The build pipeline's use of language models is covered by its tests, gate and review lock | |
| EVAL-01 | Rendered inspection | Pass | Screens in `docs/ux-review/`; Chrome gate on all five examples | |
| EVAL-02 | This report | Pass | Statuses above | |
| EVAL-03 | Agent comparison | Not applicable | No agent comparison was run | |
| EVAL-04 | Representative users | Not tested | None | O3 |

## Findings

All findings are in the shared shell and are fixed. "Before" behavior is visible in `ux-review/before-desktop-challenge.webp` and `before-narrow-390.webp`.

| ID | Requirement | Defect before | Consequence for the viewer | Change | Verified by |
| --- | --- | --- | --- | --- | --- |
| F1 | A11Y-01 | Inactive step pills were named only "02", "03" | A screen-reader user could not tell the steps apart | Each pill is named "Step 02: Chain lift" | Tab-order walk |
| F2 | VIS-03, A11Y-01 | The caption was one large button whose name was the whole narration | Reading text looked and behaved like a control | The caption is text in a labelled region; a Captions setting hides it | Walk: `Captions: off` hides the box |
| F3 | INT-06, VIS-04 | Theme showed the theme it would switch to, Sound showed "Sound" or "Muted" with a faded icon | The same row mixed actions and states | All three settings read `Theme: light`, `Sound: on`, `Captions: on` | Walk |
| F4 | COPY-05, VIS-05 | "Continue →", "Finish ✓", "✓ Verified", and "Use the presets or Tune sliders below — verified live." | Symbols stood in for words; "Finish" only closed the card; the instruction named sliders on pages that have none | "Next step", "Close", "Solved", and an instruction that names only the controls the page has | `challenge-solved.webp`; shell test |
| F5 | INT-01, VIS-03 | Hiding the challenge card with the Challenge button or "Finish" did nothing: the card reappeared on the next frame | A control that appeared broken | The card stays hidden until reopened or the step changes; focus returns to the Challenge button | Walk: card hidden after hide, back after show |
| F6 | A11Y-05 | The readings strip and the whole challenge card were live regions that changed every frame | Constant screen-reader interruption | Readings are a plain labelled group; only the challenge status line is announced | Shell test: no `aria-live` in markup |
| F7 | A11Y-02, A11Y-06 | The 3D view could be orbited only by dragging | No way to change the view from the keyboard | With the view focused, arrow keys orbit and plus or minus zoom; the hint says so | Walk: step unchanged while orbiting, hint text switches |
| F8 | A11Y-02 | R, T, D and M acted as page-wide shortcuts with no way to turn them off, and also fired with Ctrl held | Dictation or stray keys changed the page; Ctrl+R reset the view | Letter shortcuts removed; arrows and Space ignore modifier keys | Shell test; walk: pressing D leaves the theme unchanged |
| F9 | VIS-05 | Green tinted "Verified" badge, green card border, orange kicker text and progress bar | Tinted status container and decorative accent, against the profile | Neutral badge with a check icon and the word "Solved"; neutral kicker, dot and progress bar | `challenge-solved.webp` |
| F10 | A11Y-03 | Small labels used a grey at about 3.3:1 (light) and 3.9:1 (dark); the orange kicker was about 3.6:1 | Hard-to-read hint, reading labels and chart text | Greys raised to 4.88:1 or better | Contrast computed from the tokens |
| F11 | A11Y-01, INT-06 | Tune and Challenge used pressed state for showing a panel; the dock claimed to be a toolbar without toolbar keys; Reset had two different names | Assistive technology announced the wrong pattern | `aria-expanded` on Tune and Challenge; the dock is a group; one name, "Reset view" | Tab-order walk |
| F12 | VIS-01, A11Y-04 | Below about 700 px the title sat under the readings, the challenge card covered the chart, and the dock scrolled sideways with no scrollbar | The page was not usable on a phone | One-column layout; chart starts closed on narrow windows and has a toggle; the dock wraps | `narrow-390-challenge.webp`, `narrow-320-challenge.webp` |
| F13 | VIS-06, COPY-05 | If the 3D view failed to start, the page showed an empty stage with no message; with JavaScript off, a blank page | No explanation and no next step | A message names the likely cause and what still works; a `noscript` note | Code path and shell test; not triggered in a real browser |
| F14 | INT-02, A11Y-06 | The ride moved continuously with no way to stop it; Play only paused narration | A value could not be read at a chosen moment; no motion control | Freeze ride holds motion and readings; it starts on under reduced motion | Walk: readings identical after 1.2 s frozen |

Also changed: slider values are announced with their unit (`44 m`); the step pills are 28 px tall; forced-colors mode outlines the current step and pressed controls; title, caption and challenge text can be selected and copied; the `about` line wraps instead of being cut off.

## Content decisions

| String and location | Decision | Information preserved | After |
| --- | --- | --- | --- |
| "Use the presets or Tune sliders below — verified live." (challenge card) | Rewrite | Which controls solve it; that the model checks | "Change a preset or move a Tune slider. The ride model checks the result as you go." Variants exist for pages with only sliders or only presets |
| "Verified with the live simulation." (fallback success line) | Rewrite | The model confirmed it | "Target reached. The ride model confirms it." |
| "✓ Verified" (badge) | Rewrite | Solved state | Check icon and "Solved" |
| "Continue →" / "Finish ✓" | Rewrite | Next action | "Next step" / "Close" |
| "Dark" / "Light", "Sound" / "Muted" | Rewrite | Current setting | "Theme: light", "Sound: on" |
| "Click to toggle captions" (tooltip on the caption) | Remove | None lost: replaced by the Captions setting | Setting reads "Captions: on" |
| "Drag to orbit · Scroll to zoom" (hint) | Keep, extended | Pointer instructions | "Drag to orbit · Scroll or pinch to zoom"; keyboard version on focus |
| "Now you try" (challenge kicker) | Keep | Marks the card as the viewer's turn | Unchanged |
| Example `about` lines, such as "One chain lift, then gravity does everything" | Keep | States the idea of the ride before the story starts | Unchanged |
| Narration, labels, prompts and success text of the five examples | Keep | Physics terms a learner needs, each explained once; live numbers; restraint and safety wording added by earlier reviews | Unchanged. No em dashes or emoji were present |
| Script messages such as "review: NOT valid — …" | Rewrite | Same facts | Plain punctuation |

## Verification performed

| Check | Procedure | Result | Scope limitation |
| --- | --- | --- | --- |
| Unit tests | `npm test` | 314 pass, 0 fail | Shell markup and logic, not rendering |
| Chrome gate | `npm run check` | 5 of 5 examples pass at 1280×720 and 1024×700 | The gate's own list of checks; see `references/studio-qa.md` |
| Keyboard walkthrough | Scripted Tab, arrow, Space and letter keys on the built lift-hill page | 21 tab stops, all named and with a focus ring; orbit, step, play and slider keys behave as described | One example, one browser engine |
| Interaction states | Scripted clicks on every setting and dock control | Each control changed the state it names and reported it | Same |
| Narrow and short windows | Screens at 390×780, 320×640 and 640×360 | No element outside a 320 px window; overlap at 640×360 (O1) | Emulated viewports, not devices |
| Reduced motion, forced colors | Emulated media settings | Page starts frozen; pressed and current states are outlined | Emulation only |
| Contrast | Computed from the color tokens | Secondary text 4.88:1 to 5.83:1 | Text over the moving model was not sampled |
| Screen reader | Not run | Not tested | |
| Touch device | Not run | Not tested | |
| Representative users | Not run | Not tested | |

## Remaining decisions and exceptions

- **O1, short windows.** At 640×360, which is what 200% zoom gives on a 1280×720 window, the caption, Tune panel and dock cover most of the model and overlap the challenge card. Every control stays reachable and the viewer can close captions, Tune or the card, but the layout is poor. A fix would need a different arrangement for short windows. Requirement: A11Y-04, VIS-01. Status: open.
- **O2, orbit on touch without dragging.** Keyboard users can orbit and Reset view works for everyone, but a touch user who cannot drag has no orbit control. Each step's camera already frames what the step is about. Requirement: A11Y-06. Status: open, low priority.
- **O3, no testing with learners or assistive technology.** Names, roles and announcements were checked in markup and by script, not with a screen reader, and nobody from the intended audience has used the page. Requirement: EVAL-04, A11Y-01, A11Y-05. Status: not tested.
- **Independent reviews are void.** Changing the shared shell changed every built page, so the wave swinger's review no longer matches its page. See [examples/REVIEW-STATUS.md](../examples/REVIEW-STATUS.md). Starting new review cycles is left to a person.
