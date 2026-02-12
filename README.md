# AI Grading Calculator

A local, no-install grading app for Gemini CSV output.

## Quick use

1. Open `/Users/lnguyen2/Documents/Codex/Grading/index.html`.
2. Paste CSV (or upload file).
3. Start pasting rows; results auto-update as you type/paste.
4. Review:
   - **Summary & Insights** (class stats, distribution, missed questions)
   - **Student Results** (score, grade, bell-curve score)
5. Optional: click **Analyze Grades** to force a manual refresh.
6. Click **Download Results CSV**.

## Input format

Works with your current Gemini wide CSV format (one row per student), for example:

```csv
Student_ID,L1_Comp,L1_Composer,...,SA4,Extra_Credit_Dates,TOTAL_SCORE
101,2,1,...,5,0,
102,2,1,...,2,0,
```

Rules:

- Keep first column as `Student_ID`.
- Keep rubric columns numeric.
- `TOTAL_SCORE` is optional (if present, app will use it when numeric).
- Avoid extra note rows in the CSV body.

## Grading scale used

- `90-100` => `A`
- `85-89` => `B+`
- `80-84` => `B`
- `75-79` => `C+`
- `70-74` => `C`
- `65-69` => `D+`
- `60-64` => `D`
- `0-59` => `F`

## Bell curve method

Bell curve score uses a z-score transform targeting:

- class mean near `80`
- class standard deviation near `10`

Then scores are capped to `0-100`.

## Suggested Gemini prompt

"Return raw CSV only (no markdown/code fences). First column must be `Student_ID`. Use numeric values for rubric columns. Include `TOTAL_SCORE` as last column and leave blank if unknown."
