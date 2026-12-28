"""Precompute all scenarios and create a portable static directory."""
import json
from itertools import product
from pathlib import Path
import shutil

import numpy as np

from model import (LENGTHS, PARENT_SD, NOISE_SD, PARENTS, SIZE, SEED, PERM_SEED,
                   REPEAT_SEED, SEGMENT, YEAR, draws, generate, permute, fit)

REPEATS = 400


def summarize(panel, repeats):
    try:
        raw, estimate = fit(panel)
        _, simulated = fit(repeats)
    except ValueError:
        return None
    return dict(raw=raw[0].tolist(), estimate=estimate[0].tolist(),
                ranges=np.percentile(simulated, [5, 95], axis=0).T.round(4).tolist())


def compute():
    sample = draws(SEED)
    repeats = draws(REPEAT_SEED, REPEATS)
    order = np.random.default_rng(PERM_SEED).permutation(PARENTS*SIZE)
    rng = np.random.default_rng(REPEAT_SEED + 1)
    orders = np.stack([rng.permutation(PARENTS*SIZE) for _ in range(REPEATS)])
    scenarios = {}
    for years, parent, noise in product(LENGTHS, PARENT_SD, NOISE_SD):
        panel = generate(sample, years, parent, noise)
        sims = generate(repeats, years, parent, noise)
        v = np.square([parent, SEGMENT, YEAR, noise])
        scenarios[f'{years}-{parent}-{noise}'] = dict(
            trajectories=panel.reshape(-1, years).tolist(), known=(100*v/v.sum()).tolist(),
            original=summarize(panel, sims),
            shuffled=summarize(permute(panel, order[None]), permute(sims, orders)))
    return dict(order=order.tolist(), scenarios=scenarios)


if __name__ == '__main__':
    out = Path('dist')
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree('site', out)
    payload = json.dumps(compute(), allow_nan=False, separators=(',', ':'))
    (out / 'panels.js').write_text('const panels = ' + payload + ';\n', encoding='utf8')
