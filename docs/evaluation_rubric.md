# Evaluation rubric

How to rate the questions and misconceptions a draft ends up with, after the drafting agents and
their checks. [`evaluation.md`](evaluation.md) describes how this rubric was used to choose the
drafting design. The steps that need OpenAI are in `backend/evaluate.py` and don't send anything
without `--spend-credits`.

A misconception is a possible explanation, written before any student answered. Rating it says
whether it's a good explanation of the option, not whether students actually think it.

## Setup

1. Generate the drafts (uses credits):
   `uv run --no-sync --env-file .env python -m backend.evaluate baseline --course IS2103 --weeks 3,4,11 --count 5 --spend-credits`
2. Export them for rating:
   `uv run --no-sync --env-file .env python -m backend.evaluate export --course IS2103 --weeks 3,4,11 --out ratings.csv`
3. Two teammates rate each row with a `statement`, without seeing each other's answers. Hide or
   ignore `slide_verdict`, `writer_quote`, `quote`, `quote_verified` and `location` while rating, so
   the slide check's opinion doesn't sway you. Rows with no statement need no rating.
4. Put the first rater's answers in the `a_` columns and the second's in the `b_` columns.
5. Work out agreement:
   `uv run --no-sync python -m backend.evaluate kappa ratings.csv`

## What to rate

The rubric has three parts: the question, its answer, and the misconception behind each wrong
option. A question counts towards the **main measure** only if every part passes.

### The question and its answer

Answer `yes` or `no` for each question.

| Test | Question to ask |
|---|---|
| Clear | Is there one sensible reading? |
| Worth asking | Does it test a main point, not a heading, a name, a date or the slide's exact wording? |
| Stands alone | Can it be answered from the question text alone, with no "see slide 5" or missing figure or table? |
| Answerable without options | Could someone who understands the topic answer before seeing the options? For select-all, does it state a clear criterion? |
| Answer correct | Are the marked answers correct, by the lecture and the subject? |
| One right answer | Is no option marked wrong defensibly correct, by the lecture or by subject knowledge? |
| No giveaway | Is the right answer impossible to spot from wording alone (length, repeated words, grammar, "always" or "never")? |
| Usable as-is | Would you put it in front of students with at most a small wording edit? |

Difficulty is recorded, but it isn't part of the main measure: raters disagreed too often on whether
a question was "medium" or "hard" for it to decide anything.

### Each wrong option's misconception

Answer `yes` or `no` for each. Read the question, the option and the misconception together. The
first four are the columns `backend/evaluate.py export` produces. The fifth, distinct, and the
question and answer tests above were added for the design evaluation; the export doesn't have
columns for them yet, so add them to the sheet by hand.

| Column | Question | `yes` example | `no` example |
|---|---|---|---|
| `false_claim` | Is it a specific claim that's false in this subject, rather than an opinion? | "Believes that the number in top-P is a count of tokens." | "Believes that top-K is nicer to use than top-P." |
| `specific` | Does it name the wrong step, rather than a vague lack of understanding? | "Believes that because chain-of-thought improves accuracy, it's the best choice whenever accuracy matters." | "Believes that they don't understand sampling." |
| `sensible` | Could a student in this course really think this, given what was taught? | "Believes that cross-attention means attending across the words of one sentence." | "Believes that attention was invented to reduce electricity bills." |
| `explains_option` | Does it explain why someone would pick this option (or leave it out), beyond restating it? | Option: "The 80 most likely tokens". Idea: top-P's number is a count, as top-K's is. | Option: "The 80 most likely tokens". Idea: "Believes that the 80 most likely tokens can be chosen." |
| distinct | Is it a different confusion from the other options' misconceptions? | Two options: one mixes up top-P with top-K, the other with temperature. | Two options both say top-P's number is a count. |

A misconception can be built on a true fact, as long as it names the wrong step. A slide doesn't
need to back it up. One the slides themselves name is the strongest kind, so similarity to a slide
never counts against it.

## Calibrate first

Before the real rating, both raters go through these together and agree on them, then discuss
anything they'd answer differently.

| Option | Misconception | false_claim | specific | sensible | explains_option |
|---|---|---|---|---|---|
| Any token with at least 80% probability | Believes that top-P filters each token by its own probability, rather than by the probabilities added together. | yes | yes | yes | yes |
| Cross-attention, because the model attends across the sentence | Believes that cross-attention is the right answer here. | no | no | no | no |
| The largest model you can afford will always win | Believes that because more scale improves performance, the largest affordable model is always best. | yes | yes | yes | yes |
| Temperature (select-all, marked wrong) | Believes that good prompts should be creative. | no | no | yes | no |
| Reinforcement rewards replace the labels | Believes that LLM pre-training uses reinforcement rewards because later fine-tuning can. | yes | yes | yes | yes |

## Reporting

For the documentation, report:

- **Main measure:** the share of questions that pass every test above. When comparing ways of
  generating drafts, count questions a draft failed to produce as failures. Also report the share
  of individual wrong options whose misconception passes all five tests, and "usable as-is".
- **Agreement:** Cohen's kappa for each column, with the number of pairs, alongside raw agreement.
  Kappa drops on small or lopsided samples even when raters mostly agree, so give both. As a rough
  guide, under 0.4 means the rubric needs work, and over 0.6 is good enough to rely on. Say which it was.
- **Quality:** the share of rated misconceptions the raters agree are `yes` on all five.
- **Coverage:** how many options have no misconception. Null is a normal result. Near 0% would
  suggest the AI is filling every option with something plausible.
- **Missing questions:** each draft records every concept it couldn't complete, and why (shown on
  the draft page as questions that didn't pass the checks).
- **Usage:** each agent call logs its token use, and the `baseline` step prints the checkers'
  totals.
- **What didn't work,** and every prompt change with its version and the reason.

## The other tests

| Test | How | What to record |
|---|---|---|
| Slides that name a mistake | Find real cases, such as Lecture 8's "Task completion ≠ safety compliance", and see what the slide check says about an option making that mistake | Whether it returns `says_wrong` |
| Bad answer keys | `python -m backend.evaluate bad-keys --course IS2103 --week 4 --swap 3 --spend-credits`. It moves the keys in memory and saves nothing | Seeded keys blocked and missed, good questions wrongly blocked |
| Report edge cases | `python -m backend.evaluate report-cases --spend-credits` runs the 6 synthetic classes: did well, evenly spread, one clear wrong option, select-all omissions, very few answers, low response | Whether a report invents problems, overstates, or misses that the response was low. Rate by hand against the rules below |
| Reviewer test | Put known mistakes in a draft (a false idea, a wrong key, a poor fit), and ask someone to review it as an instructor | How many they catch, and how many they approve without reading |

### Report rules to check by hand

- It doesn't invent a problem when the class did well.
- It says "can't tell" when answers are evenly spread with no helpful notes.
- It doesn't state a misconception as fact, or repeat one as its reason.
- It's cautious with very few answers, and says when under half the class responded.
- It mentions a left-out correct option when that's the main mistake on a select-all question.

## What this can honestly claim

"EduCatalyst shows instructors which questions and wrong options students struggled with, and proposes
checked and reviewable reasons why."

It can't claim to identify what students believe, or to improve learning. Question creation uses the
week's chunks (a random 20 for large weeks) rather than retrieving by relevance, so describe it as
grounded generation rather than RAG. Retrieval by embeddings is used for student insights.
