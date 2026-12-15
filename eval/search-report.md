# Search evaluation report

15 December 2026. Compares the baseline (`search-baseline.md`, unchanged) with the current code
(`search-score.md`), which adds the typo detection and Word heading fixes.

## Before and after

| Questions | Measure | Baseline | Now |
|---|---|---|---|
| First 30 (regression) | answer found / top 3 | 100% / 100% | 100% / 100% |
| New, harder (52) | answer found | 89% | 100% |
| New, harder (52) | top 3 | 71% | 80% |
| New, harder (52) | ranked first | 42% | 48% |
| New, harder (52) | read in full instead of searched | 7 | 2 |
| Word files | answer found | 25% | 100% |
| Not in the document (8) | honest answers | 7 | 8 |
| Answer accuracy check (48) | passed | not run | 48 |
| Automated tests | passing | 319 | 338 |

## Table questions: top 3 from 100% to 88%

**Not a change in ranking.** The six table questions searched before have the same ranks now.

| Question (maximum load) | Baseline | Now |
|---|---|---|
| KX-705 | read in full | rank 1 |
| KY-55 | read in full | rank 7 |

Both were read in full before because "load" was taken for a misspelled "lead". With that bug
fixed they are searched, so the score covers 8 questions instead of 6: 7 of 8 is 88%.

**Why KY-55 ranks 7th** (this weakness was already there): the PDF reader joins table cells with
nothing between them, so the row reads `KY-55315 kg1.59 m/s1.49 kWBL-4403`. The word search cannot
find "KY-55" in it. It picks the prose sections about similar drives, and the row is left to the
search by meaning, which is weak on rows of numbers.

**Effect:** the right row was still among the passages sent to the model, and the real answer was
correct (315 kg). In a larger table a row like this could fall outside the passages sent.

**Possible fix, not made:** put a space between table cells in the text that is searched, then
measure again.

## After the table fix

Cells of a PDF table are now separated by " | ", and a table that runs on to the next page gets its
column titles again. Chunk size and overlap are unchanged.

| Questions | Measure | Before the fix | After |
|---|---|---|---|
| First 30 | answer found | 100% | 100% |
| First 30 | top 3 | 100% | **97%** |
| New, harder (52) | answer found | 100% | 100% |
| New, harder (52) | top 3 | 80% | 82% |
| Table questions (8) | top 3 | 88% | 100% |
| KY-55 maximum load | rank | 7 | 2 |
| Not in the document (8) | honest answers | 8 | 8 |
| Automated tests | passing | 338 | 345 |

**The one that left the top 3:** "What does fault E-37 mean on the HX-200 Conveyor?" went from rank
3 to 4. The changed text moved it one place in the search by meaning. The word search puts it
first, but the two searches are not yet combined into one ranking (step 4).

**Answer accuracy check:** 45 of 47 passed, and 3 questions on the 200,000 character text report
could not be verified: the free daily limit for indexing (1,000 requests) ran out during testing.
The report is a text file, which the table fix does not touch. To be run again after the reset.

## Passages with the codes in the question come first

The one regression above is undone. Passages holding more of the codes typed in the question (letters
with digits, such as E-37, HX-200 or KY-55) are now put first. No passage is added or removed, and
chunk size and overlap are unchanged.

| Questions | Measure | Before | After |
|---|---|---|---|
| E-37 on the HX-200 | rank | 4 | 1 |
| First 30 | top 3 / first | 97% / 90% | 100% / 100% |
| New, harder (52) | top 3 / first | 82% / 48% | 92% / 74% |
| Table questions (8) | top 3 / first | 100% | 100% / 100% |

21 questions rank better and none ranks worse. Most questions in this set name a code, so the gain on
everyday questions without one is nil. This is a small part of step 4, done early.

## Known limits, not fixed

- A table in a Word file is read one cell to a line: rows are not kept together.
- An empty cell in a PDF table is not marked: the values after it move one column left.

Both are listed in the README and held by tests in `src/lib/tables.test.ts`, which will fail when
either is fixed.

## Indexing on the live site

Not yet verified. Earlier check: the whole flow passed with real database, search index and Gemini,
but in a copy on this computer with a faked sign-in.
