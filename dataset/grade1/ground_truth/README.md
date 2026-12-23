# Grade 1 ground truth

`alphabet_sheet.txt` is the text embossed on the Grade 1 sheet photographed in
`dataset/grade1/*.jpeg`: the Urdu alphabet in chart order, one Braille line per
text line, letters separated by spaces (the sheet leaves a blank cell between
letters). Braille is read **left to right** on the paper, so the leftmost cell
of each line is the first letter.

Codes were read from `printed/Grade1.png` and checked against the embossed
sheet. Two things differ from a naive reading of the chart:

- ژ is written as two cells: dot 5, then ز (1-3-5-6).
- ڑ on the embossed sheet is 1-2-4-5-6. The printed chart shows 1-2-3-4-5 for
  ڑ, which is also ق's code; we follow the sheet.

`manifest.json` says which ground-truth lines each photo shows.
