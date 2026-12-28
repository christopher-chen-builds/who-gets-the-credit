# Who Gets the Credit?

I built this experiment to see how much the apparent family resemblance between divisions depends on who owns them. Shuffle 96 fictional divisions among 24 parents and watch the estimated parent share change while every margin stays put.

![The shuffled panel shows four dots per parent and a drop in the estimated parent share from 74.1% to 4.9%. Vertical ticks mark the original parent means.](docs/desktop.png)

## Run locally

Use Python 3.13 from the repository root.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --require-hashes -r requirements.txt
python build.py
```

Open `dist/index.html` directly. The five files in `dist/` work offline or together in a static subdirectory. Rebuilding replaces that directory. No server, accounts or runtime packages are needed.

Start with **Family resemblance**. Guess which component dominates, skip the guess, or shuffle immediately. Focus a dot and use Left or Right to visit segments in margin order. Up and Down move between families. On a phone the six-row view follows the selection, including segments chosen from the full list below the chart. **Methods & data** includes the raw estimates and a CSV for the current grouping.

## Reproduce the first result

```sh
python model.py generate --years 8 --parent 8 --noise 2 | python model.py fit
python model.py generate --shuffle | python model.py fit
```

Read the first entry in `percent`. The default parent share is 74.0592% before the shuffle and 4.8957% after it. The model share is 64 / (64 + 16 + 2.25 + 4) ≈ 74.2%. To refit a downloaded panel, pipe the CSV into `python model.py fit`.

## What changed in the shuffle?

S61 moves from Pine to Iris with its entire eight-year history. Its average remains 29.5%. Every year keeps all 96 margins and the same mean, and every parent keeps four slots. What changes is which histories count as siblings. Restore puts every segment back, and the next shuffle replays the same assignment.

A drop in the fitted parent share suggests the original siblings looked more alike than in this particular draw. Try **Independent divisions** to see the share rise from 0.0% to 2.7% by chance. The exercise never observes a division’s performance under another owner, so neither change identifies an ownership effect.

## What the numbers mean

A margin starts at 12%. Independent normal draws add a persistent parent effect, a segment effect nested within its parent, a common year shock and observation noise. The fixed level contributes no variance. The dots average over years. The fit uses all 768 annual observations in the default panel.

For T years, let P, S, Y and E be the balanced mean squares for parents, segments within parents, years and residuals. The method-of-moments estimates are (P − S)/(4T), (S − E)/T, (Y − E)/96 and E. Negative estimates remain visible in Methods. Shares use the nonnegative parts divided by their sum, including noise. A constant panel has no defined shares.

The range is the middle 90% of estimates across 400 simulated panels per setting. Each shuffled repeat uses its own permutation. A chance grouping can still show a parent effect. The [source ledger](docs/sources.md) gives seeds, units, assumptions, rights and the connection to [my Yale paper](https://elischolar.library.yale.edu/yurj/vol1/iss1/16/). This is a teaching example with no claims about causes, skill or investment performance.

## Verify

Use Node.js 22 or later and an installed Chrome for the browser checks. Build first.

```sh
python -m unittest discover -s tests -v
npm ci --ignore-scripts
npm test
```

The numerical tests include an independent least-squares projection and recovery over repeated panels. Browser checks cover the controls, CSV invariants, offline loading, accessibility and responsive layouts. Run `CAPTURE=1 npm test` to refresh the [screenshots](docs/captures.md).
