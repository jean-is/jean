# Kinds of work: jean-is/kev-0.6b-reflexes-ONNX on test/reflexes/kinds/

Written by `npm run reflexes -- --kinds --write`. Whether Kev, fine-tuned on Jean's other questions and never on this one,
tells what kind of work a request asks for (D773): 40 requests in each of 4 languages, 5 kinds, eight of each, q4 weights on the CPU.
Asked one way, as a choice among the five; the other, as a yes or no for each kind but the last, in one pass; then that yes
or no with the kinds in a person's own words, in their language, as the kinds they add to Auto are (D777). Kinds would
need nine in ten right before Auto leans on them.

| Asked and read | en | ar | fr | ja | All |
|---|---:|---:|---:|---:|---:|
| One choice, its likeliest | 88% | 78% | 85% | 85% | **84%** |
| One choice, at 0.6 or other | 83% | 78% | 83% | 85% | **82%** |
| A yes or no for each, the surest at 0.6 or other | 95% | 83% | 90% | 95% | **91%** |
| In the person's words, "Is this request about …?", the surest at 0.6 or other | 80% | 73% | 83% | 60% | **74%** |
| In the person's words, "Does this request fit this description: …?", the surest at 0.6 or other | 70% | 68% | 75% | 65% | **69%** |
| In the person's words, one choice among them or something else, at 0.6 or other, as Jean asks it | 88% | 78% | 95% | 68% | **82%** |

## One choice, its likeliest: what each kind was read as, every language

| Request's kind | writing | numbers | making | research | other |
|---|---:|---:|---:|---:|---:|
| writing | 25 |  | 2 |  | 5 |
| numbers |  | 27 |  |  | 5 |
| making |  |  | 29 |  | 3 |
| research |  |  |  | 21 | 11 |
| other |  |  |  |  | 32 |

## One choice, at 0.6 or other: what each kind was read as, every language

| Request's kind | writing | numbers | making | research | other |
|---|---:|---:|---:|---:|---:|
| writing | 23 |  | 2 |  | 7 |
| numbers |  | 27 |  |  | 5 |
| making |  |  | 29 |  | 3 |
| research |  |  |  | 20 | 12 |
| other |  |  |  |  | 32 |

## A yes or no for each, the surest at 0.6 or other: what each kind was read as, every language

| Request's kind | writing | numbers | making | research | other |
|---|---:|---:|---:|---:|---:|
| writing | 31 |  |  |  | 1 |
| numbers |  | 31 |  |  | 1 |
| making | 2 |  | 27 |  | 3 |
| research | 2 |  |  | 24 | 6 |
| other |  |  |  |  | 32 |

## In the person's words, "Is this request about …?", the surest at 0.6 or other: what each kind was read as, every language

| Request's kind | writing | numbers | making | research | other |
|---|---:|---:|---:|---:|---:|
| writing | 20 |  |  |  | 12 |
| numbers |  | 28 |  |  | 4 |
| making | 2 | 2 | 22 |  | 6 |
| research | 1 | 2 | 1 | 16 | 12 |
| other |  |  |  |  | 32 |

## In the person's words, "Does this request fit this description: …?", the surest at 0.6 or other: what each kind was read as, every language

| Request's kind | writing | numbers | making | research | other |
|---|---:|---:|---:|---:|---:|
| writing | 25 |  |  |  | 7 |
| numbers |  | 26 |  |  | 6 |
| making | 3 | 1 | 20 |  | 8 |
| research | 3 |  | 1 | 9 | 19 |
| other | 1 |  |  |  | 31 |

## In the person's words, one choice among them or something else, at 0.6 or other, as Jean asks it: what each kind was read as, every language

| Request's kind | writing | numbers | making | research | other |
|---|---:|---:|---:|---:|---:|
| writing | 22 |  | 1 |  | 9 |
| numbers |  | 29 |  |  | 3 |
| making | 1 |  | 29 |  | 2 |
| research | 1 |  | 1 | 19 | 11 |
| other |  |  |  |  | 32 |
