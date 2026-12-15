# Partial search test

Each cell is: **answered** / passages found but without the answer (the model is told not to guess) /
no passage at all (the user is told the file is still being prepared). The share is of the pieces of each
document (these documents have 12 to 81 pieces; a real large book has about 450). "Current" waits for every piece, so it answers 0% until the whole file is prepared.
Questions left out for lack of a saved embedding: 2.

| Questions | Count | All prepared | 5% in order | 5% priority | 10% in order | 10% priority | 25% in order | 25% priority | 50% in order | 50% priority |
|---|---|---|---|---|---|---|---|---|---|---|
| **All questions** | 80 | 100% / 0% / 0% | 91% / 9% / 0% | 91% / 9% / 0% | 91% / 9% / 0% | 91% / 9% / 0% | 89% / 11% / 0% | 91% / 9% / 0% | 94% / 6% / 0% | 95% / 5% / 0% |
| heading | 10 | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 90% / 10% / 0% | 100% / 0% / 0% | 90% / 10% / 0% | 100% / 0% / 0% |
| table | 6 | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% |
| code | 2 | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% |
| other words | 12 | 100% / 0% / 0% | 50% / 50% / 0% | 50% / 50% / 0% | 50% / 50% / 0% | 50% / 50% / 0% | 42% / 58% / 0% | 50% / 50% / 0% | 67% / 33% / 0% | 67% / 33% / 0% |
| several sections | 7 | 100% / 0% / 0% | 86% / 14% / 0% | 86% / 14% / 0% | 86% / 14% / 0% | 86% / 14% / 0% | 86% / 14% / 0% | 86% / 14% / 0% | 100% / 0% / 0% | 100% / 0% / 0% |
| tables | 8 | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% |
| similar names | 8 | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% |
| exact words and numbers | 8 | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% |
| Word files | 5 | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% |
| text files | 6 | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% |
| large file | 8 | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% | 100% / 0% / 0% |

## Documents

| Document | Pieces |
|---|---|
| manual | 51 |
| handbook | 25 |
| catalogue | 19 |
| styled | 24 |
| unstyled | 18 |
| large | 81 |
| notes | 12 |
