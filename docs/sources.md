# Sources and assumptions

## Historical context

Christopher Chen, [Applied Statistical Models for Evaluating Firm Operating Performance and Investment Returns](https://elischolar.library.yale.edu/yurj/vol1/iss1/16/), *The Yale Undergraduate Research Journal*, volume 1, issue 1, article 16 (2020). Abstract accessed 28 December 2026.

The abstract describes US public companies over 2010–18. It reports 32.9% of segment profit variation associated with business segment effects and 0.11% with year effects. These published percentages appear only as historical context. The paper also examined CEO, industry and firm components. The experiment excludes these components and uses none of the underlying observations or fitted coefficients. The historical figures were transcribed as percentages without conversion. Rights to the paper remain with its rights holders. No text, figures or dataset from the paper are distributed here.

## Fictional observations

Original simulation for this experiment, specified 28 December 2026. There is no outside data feed or calendar period. Years are consecutive indices from 1 through 3, 5 or 8. The CSV contains one row per segment and year. Parent IDs run from 1 to 24 in the alphabetical order of the fictional parent labels. Segment IDs run from 1 to 96 across the entire panel.

| Story | Years | Parent SD | Segment SD | Year SD | Noise SD |
| --- | ---: | ---: | ---: | ---: | ---: |
| Family resemblance | 8 | 8 | 4 | 1.5 | 2 |
| Independent divisions | 8 | 1 | 4 | 1.5 | 2 |
| Short & noisy | 3 | 4 | 4 | 1.5 | 10 |

All SDs are in percentage points. The plot and CSV report margins in percent, raw variances in the drawer use squared percentage points, and shares describe percentages of total variance. The three adjustable settings span all 27 combinations of the values in their respective columns. Only these settings are available. Query strings are ignored.

[The generator](../model.py) uses NumPy’s default PCG64 generator. It draws parent, segment, year and residual arrays in that order. Each scenario rescales the same standard normal draws, starting from a fixed 12% level. Short samples take the earliest years. The result is rounded to six decimals without clipping before any fit. Segment means determine the dot positions. Nearby dots are offset vertically for legibility.

| Stream | Seed | Use |
| --- | ---: | --- |
| Example | 2408 | One balanced panel |
| Reassignment | 430 | Permutation of whole trajectories into 24 groups of four |
| Repeated draws | 117 | 400 independent panels per setting |
| Repeated permutations | 118 | One fresh permutation per repeat |

The permutation preserves year means, the entire set of margins and every business’s time path. The remaining family resemblance varies by chance. The [builder](../build.py) takes empirical 5th and 95th percentiles using linear interpolation. They have finite simulation error and describe repeated fits under these assumptions. They do not measure the uncertainty of the paper’s results.

These data assume balanced groups, independent shocks and stable parent and segment effects. Real companies can change ownership, restructure or share other exposures. There is no causal identification, portfolio backtest or estimate of management quality.

## Rights and software

The original text, code, graphics, fictional observations and captures are © 2026 Christopher Chen. The site uses system fonts and original SVG graphics. No third-party library, font, image or recording is distributed in the static build.

The development tools retain their own licenses and bundled notices. NumPy and SciPy use BSD-3-Clause licenses, Playwright Core uses Apache-2.0 and axe-core uses MPL-2.0. See the installed distributions for their complete licenses, including notices for software included in binary wheels. The [Python lock](../requirements.txt) and [browser test lock](../package-lock.json) pin the installed versions.
