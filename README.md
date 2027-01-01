# Ask your numbers

[![Tests](https://github.com/AdnaneRkik/ask-your-numbers/actions/workflows/tests.yml/badge.svg)](https://github.com/AdnaneRkik/ask-your-numbers/actions/workflows/tests.yml)

Ask a shop's data a question in plain words and get an answer from BigQuery. AI writes the query and nothing else. Fixed rules check the query before it runs, and every number comes from BigQuery. Uses the BigQuery REST API, Cloudflare Workers AI and plain Node, no packages to install.

Quillbrook Coffee Gear is an example shop with sample data. [Try it in the browser](https://adnaneautomations.com/demos/ask-your-numbers/).

![A question, the chart and how it was counted](public/answer.png)

## What happens to a question
1. AI gets the question, a description of four tables and the counting rules. It writes one query and a title. If the data cannot answer the question, it says what is missing.
2. Fixed rules read the query. Only one SELECT is allowed. Amounts have to be added up, shares have to be fractions.
3. BigQuery plans the query without running it and reports the tables and the size. Other tables, joins that would count rows twice, and large reads are refused.
4. A refused query goes back to AI once, with the reason. After a second refusal there is no answer.
5. The query runs with an account that can read the prepared tables and nothing else.
6. The page draws the result and lists the filters and counting rules, read from the query. AI never sees the result, so it cannot change a number or invent a reason for it.

## Why the data is prepared first
![The prepared tables in BigQuery, with a query and its result](public/bigquery.png)

The raw tables look like a shop export: test orders, cancelled orders, two currencies, times in UTC, refunds in another table. The revenue of November 2026, step by step:

| What is counted | Revenue |
|---|---|
| Every price times quantity, added up | $217,801 |
| Without test orders | $166,883 |
| Without cancelled orders | $162,763 |
| After discounts | $153,202 |
| After refunds | $146,215 |
| Euros changed to dollars | $154,561 |
| Days in the shop's own time zone | $155,397 |

[bigquery/prepare.sql](bigquery/prepare.sql) applies these rules once. The totals are worked out a second time in JavaScript while the data is made, and `load.mjs` stops with an error if the two differ in any of the 28 store months.

## Results
<!-- results -->
The right answers were written as SQL before the AI was asked, then compared with what came back.

| | Right | Wrong number shown | No answer |
|---|---|---|---|
| First 30 questions | 30 of 30 | 0 | 0 |
| 12 questions not used to improve the rules | 12 of 12 | 0 | 0 |
| Follow-up questions | 5 of 6 | 1 | 0 |

The rules were improved after the first runs on the 30 questions, not after the 12 others. The table shows the last run. In the run before it, with the same rules for the numbers, one of the 42 was wrong: the refund rate of one product was shown for all products. AI does not write the same query each time, so expect a miss now and then.

Every question and query is in [eval/results.md](eval/results.md). All questions were written for this project, so real ones will score differently.
<!-- end -->

The checks got stricter after the runs. All 47 stored queries were put through them again, and all of them still pass.

## What we found on the way
- **A query can be valid and still wrong.** Asked for the best day, AI once sorted single order lines instead of adding them up. It would have shown $254 instead of $10,804. Now an amount that is not added up is refused, also inside MAX, MIN or AVG.
- **Joins count twice.** Joined with the refunds table, a refund rate came out at 100%. The prepared tables already hold what belongs together, so joining them is refused.
- **A title can promise more than the query does.** AI once wrote "refund rate for Electric Grinder", but the query covered all products. Since then a query is refused when the question names a product, store, country or channel and the query never looks at that column. This catches the common cases, not every one.
- **A follow-up can lose its subject.** After a question about one product, "Why do people send that one back?" got the refund reasons of all products. This is the miss in the table. The rule above only sees names that are written in the question itself.
- **"October" is not a date.** Without a rule, AI may pick the wrong year. The rule is: the latest one.

## Run it
The tests need no account:
```
npm test
```
For the rest you need a Google Cloud project (the free BigQuery sandbox is enough, no card) and a Cloudflare account for the AI.

1. Create two service accounts. The loader gets "BigQuery Data Editor" and "BigQuery Job User". The reader gets only "BigQuery Job User".
2. Set `LOADER_KEY` and `READER_KEY` to the paths of their key files, and `CF_ACCOUNT` and `CF_TOKEN` (a token with Workers AI rights).
3. Run:
```
node bigquery/load.mjs                  makes the data, loads and prepares it, checks the totals
node bigquery/access.mjs                lets the reader read the prepared tables, then proves that the rest is refused
node eval/run.mjs prepared first        asks the test questions
node scripts/page.mjs                   makes the files of the page
```
The page needs `functions/api/numbers.js` on Cloudflare Pages, with the Workers AI binding `AI` and the reader's key in the secret `NUMBERS_READER_KEY`.

In the sandbox BigQuery deletes tables after 60 days, so the load has to run about once a month.

## Limits
- AI can still misread a question. The query may answer something else than was meant. That is why the title, the filters and the counting rules are shown with each answer.
- The rules know the tables of this shop. For other data the tables, the rules and the test questions have to be written again, and that is most of the work.
- It gives numbers, no advice and no forecasts.
