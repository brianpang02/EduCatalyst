# How the question-drafting design was chosen

EduCatalyst's value rests on one promise: every wrong option in a quiz exists to catch a named student
misconception, so a wrong answer tells the instructor something. This document records how we
tested which way of generating drafts keeps that promise best, and why the current design
(`backend/src/drafting.py`) is what it is. The rubric used throughout is in
[`evaluation_rubric.md`](evaluation_rubric.md).

## The question

Is a multi-agent workflow worth it for this task, and if so, which parts earn their place? The
alternatives ranged from a single prompt to an autonomous agent that plans and calls other agents
itself.

## How we measured

- **Main measure:** the share of questions that are flawless on a strict rubric. That means the
  answer is correct, there's only one right answer, nothing in the wording gives the answer away, the
  question is sound, and every wrong option's misconception passes five tests (it points to its
  option, names a real confusion, is false, is believable, and is distinct). In the final round,
  questions a version failed to produce counted as failures.
- **Supporting measures:** what students see (the parts above that a student experiences, with every
  wrong option believable), the share of individual wrong options with a sound misconception, the
  rater's overall "usable as-is" judgement, calls per draft, and time per draft.
- **Lectures:** real slides from four courses: IS4401 (generative AI), IS2103 (enterprise Java),
  BT1101 (business analytics) and ST2334 (probability and statistics). Prompts were tuned on three
  development lectures only. Each round used lectures that no version had been tuned on, 31 test
  lectures in all.
- **Raters:** questions from every version were pooled, shuffled and stripped of their source, then
  rated by AI raters from a different model family from the generator. A second, independent set of
  raters re-scored a sample (agreement κ 0.49–0.74, raw agreement 74–88%). Questions shared between
  versions were rated once. Anchor questions re-rated in later batches measured drift between rater
  batches.
- **Decision rules:** each round's rules were written before its results. A component stayed only if
  it beat run-to-run noise (a paired 95% interval from a bootstrap over lectures and repeats above
  zero); simpler won ties.
- **Generator:** the product's own model, run through the same code paths as the product.

## Stage 1: can the checkers be trusted?

Feedback only helps if the critics are right, so the checkers were tested first: 107 quiz items,
most with one deliberately planted flaw of 15 known types. A blind rater agreed with the answer key
on 66 of the first 69 items. Each checker ran twice; a fresh item set re-tested any prompt that was
redesigned.

| Checker | Planted flaws caught | False alarms on clean items | Decision |
|---|---|---|---|
| Slide check | 12 of 12 (wrong keys, second right answers from the slides) | 1–2% | Keep |
| Misconception check | 77% overall; 29 of 30 on the core cases (reworded, points elsewhere, leads to the answer) | 2% | Keep |
| Question check | 72–87% | 33–50%, almost all from a "difficulty" test | Not kept as a gate |
| Code: question repeats the answer; answer much longer than the wrong options | 6 of 6 | 0% | Keep |

## Stages 2–5: which design?

Each round compared versions on lectures they hadn't seen.

| Round | Lectures | What it tested | Main finding |
|---|---|---|---|
| 1 | 6 | Today's single writer, a plain prompt, a prompt asking for misconceptions, and the proposed pipeline with each part added or removed | Today's version (29%) was no better than one well-phrased prompt (32%). Splitting out a dedicated misconception writer was the step that helped. Revision loops, a question check and a planner showed no quality effect. |
| 2 | 8 | Higher reasoning effort, best-of-3 drafts with a verifier, a minimal change to today's writer, misconception-first, and the pipeline with fixes for wording giveaways and believability | The pipeline with the fixes scored 62% (fresh-rater confirmation: 57%), against 33% for one prompt and 21% for today. Neither the extra reasoning nor best-of-3 helped. |
| 3 | 8 | Add-ons to the pipeline (revision loops, worked examples, a ranking judge, larger models) and an autonomous lead agent that plans and calls the specialists itself | No add-on beat the pipeline beyond noise. Worked examples had the best scores. Loops cut unfinished questions from 10% to about 1%. The autonomous agent was no better and used about 28 tool calls per draft. |
| 4 | 6 | The shipped code against the best single prompt given the same worked examples, plus three more add-ons: course and level context with personas, a synthesis agent choosing 5 of 7 parallel drafts, and chain-of-thought | Pre-registered result below. No add-on helped; chain-of-thought made it worse (−18). |
| End to end | 3 | The implemented branch against today's main, through the product's real code path | Below. |

### The deciding comparison (round 4)

| | Best single prompt | Shipped design | Difference (95% interval) |
|---|---|---|---|
| Main measure | 47% | 64% | +18 (+8 to +29) |
| Same questions, re-rated by fresh raters | 41% | 71% | +30 (+18 to +43) |
| What students see | 62% | 71–77% | +9 to +14 |
| Wrong options with a sound misconception | 82% | 91–92% | +9 to +10 |
| Usable as-is | 84% | 93% | |

### End to end against today's version

On 3 lectures no version had seen, 2 drafts each, rated by two independent raters (κ 0.74):

| | Today | Shipped design |
|---|---|---|
| Main measure | 10% | 47–63% |
| What students see | 20–27% | 67–73% |
| Wrong options with a sound misconception | 56–64% | 81–89% |
| Usable as-is | 70–77% | 80–87% |
| Seconds per 5-question draft | 37–69 | 27–39 |

## What the evidence decided

| Part | Kept? | Why |
|---|---|---|
| Separate misconception writer that drafts about 5 options | Yes | The largest single gain in misconception quality |
| Slide check and misconception check, blind to the answer | Yes | Reliable on planted flaws; lets weak options be dropped |
| Free code checks (quotes, giveaway words, answer overlap, length) | Yes | Caught every planted case at no cost |
| Worked examples in the misconception writer, select-all rules | Yes | Best add-on in round 3; part of the version that won round 4 |
| Revision loops (checkers' reasons go back to the writer) | Yes | No quality effect either way, but far fewer unfinished questions |
| Planner and spare concepts | Yes | No quality effect; keeps coverage and replaces concepts that can't be finished |
| Question check as a gate | No | Too many false alarms |
| Autonomous lead agent, synthesis agent, ranking judge, best-of-n | No | Not better, and more calls |
| Chain-of-thought, personas, higher reasoning effort | No | Not better; chain-of-thought was worse |

The result is a structured multi-agent workflow: specialist agents with distinct roles and only the
information each needs, in sequence and in parallel, with independent critics, feedback to the
agent responsible, and the instructor's review before anything reaches students. More autonomous
designs were built and tested, and didn't produce better questions.

## Other findings

- **Real instructor quizzes:** 45 real quiz questions from one course were rated on the same rubric.
  Only 41% of their wrong options were judged believable, which matches the published finding that
  weak distractors are common in human-written exams.
- **Reliability:** today's version failed whole drafts on 3 of 36 test runs; the shipped design
  replaces a failed concept with a spare instead.
- **Rewriting can make things worse:** in line with published work on self-correction, rewriting
  questions that already passed never helped, so revision happens only when a question can't ship.

## Limits

- The raters are AI. A blind human calibration sample is the next step before quoting absolute
  figures.
- Nothing yet shows the misconceptions match what real students think. A study with students who
  explain their answers would test that directly.
- One generator model, medium difficulty, and lecture text without diagrams.
- 30–120 questions per version per round, so intervals are wide. The decisions rely on differences
  that held across rounds, rather than on any single number.

The scripts, prompts, raw drafts and every rating are kept in the team's evaluation folder, outside
this repository.
