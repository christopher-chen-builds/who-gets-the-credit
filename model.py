"""Balanced synthetic margins. Run 'python model.py --help' for the CSV interface."""
import argparse
import csv
import json
import sys

import numpy as np

PARENTS, SIZE, YEARS = 24, 4, 8
MEAN, SEGMENT, YEAR = 12, 4, 1.5
SEED, PERM_SEED, REPEAT_SEED = 2408, 430, 117
LENGTHS, PARENT_SD, NOISE_SD = (3, 5, 8), (1, 4, 8), (2, 5, 10)
COLUMNS = ['parent', 'segment', 'year', 'margin_pct']


def draws(seed, n=1):
    rng = np.random.default_rng(seed)
    return [rng.standard_normal((n, *shape)) for shape in (
        (PARENTS, 1, 1), (PARENTS, SIZE, 1), (1, 1, YEARS), (PARENTS, SIZE, YEARS))]


def generate(z, years, parent, noise):
    if years not in LENGTHS or parent not in PARENT_SD or noise not in NOISE_SD:
        raise ValueError('Unknown scenario')
    a, b, c, d = z
    margins = MEAN + parent*a + SEGMENT*b + YEAR*c + noise*d
    return margins[..., :years].round(6)


def permute(panels, order):
    """Each new slot gets one intact trajectory. Order maps slots to original IDs."""
    n, p, s, t = panels.shape
    if order.shape != (n, p*s) or not np.all(np.sort(order) == np.arange(p*s)):
        raise ValueError('Expected one permutation per panel')
    return panels.reshape(n, p*s, t)[np.arange(n)[:, None], order].reshape(panels.shape)


def sums_of_squares(y):
    """Return orthogonal sums and degrees of freedom, components last."""
    y = np.asarray(y, dtype=float)
    if y.ndim != 4 or min(y.shape[1:]) < 2 or not np.isfinite(y).all():
        raise ValueError('Expected finite balanced panels with replicated levels')
    _, p, s, t = y.shape
    grand = y.mean((1, 2, 3), keepdims=True)
    family = y.mean((2, 3), keepdims=True)
    business = y.mean(3, keepdims=True)
    time = y.mean((1, 2), keepdims=True)
    def norm(x):
        return (x*x).sum((1, 2, 3))
    ss = np.stack([s*t*norm(family-grand), t*norm(business-family),
                   p*s*norm(time-grand), norm(y-business-time+grand)], axis=1)
    df = np.array([p-1, p*(s-1), t-1, (p*s-1)*(t-1)])
    return ss, df


def fit(y):
    ss, df = sums_of_squares(y)
    _, p, s, t = y.shape
    a, b, c, e = (ss / df).T
    raw = np.stack([(a-b)/(s*t), (b-e)/t, (c-e)/(p*s), e], axis=1)
    positive = np.maximum(raw, 0)
    totals = positive.sum(axis=1, keepdims=True)
    if np.any(totals <= 0) or np.any(np.ptp(y, axis=(1, 2, 3)) == 0):
        raise ValueError('No variation. Shares are undefined.')
    return raw, positive / totals * 100


def read_panel(stream):
    reader = csv.DictReader(stream)
    if reader.fieldnames != COLUMNS:
        raise ValueError('Expected ' + ','.join(COLUMNS))
    rows = {}
    owners = {}
    for row in reader:
        if len(rows) >= PARENTS*SIZE*YEARS or len(row) != 4:
            raise ValueError('Too many rows or fields')
        p, i, t = int(row['parent']), int(row['segment']), int(row['year'])
        if not (1 <= p <= PARENTS and 1 <= i <= PARENTS*SIZE and 1 <= t <= YEARS):
            raise ValueError('Invalid ID or year')
        if (i, t) in rows or owners.setdefault(i, p) != p:
            raise ValueError('Duplicate or inconsistent trajectory')
        value = float(row['margin_pct'])
        if not abs(value) <= 1e6:
            raise ValueError('Invalid margin')
        rows[i, t] = value
    length, rem = divmod(len(rows), PARENTS*SIZE)
    if rem or length not in LENGTHS or any(list(owners.values()).count(p) != SIZE
                                         for p in range(1, PARENTS+1)):
        raise ValueError('Incomplete panel')
    try:
        data = [[rows[i, t] for t in range(1, length+1)] for i in sorted(owners, key=owners.get)]
    except KeyError as exc:
        raise ValueError('Incomplete trajectory') from exc
    return np.array(data).reshape(1, PARENTS, SIZE, length)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(required=True, dest='action')
    gen = commands.add_parser('generate')
    gen.add_argument('--years', type=int, choices=LENGTHS, default=8)
    gen.add_argument('--parent', type=int, choices=PARENT_SD, default=8)
    gen.add_argument('--noise', type=int, choices=NOISE_SD, default=2)
    gen.add_argument('--shuffle', action='store_true')
    commands.add_parser('fit', help='Read one CSV from standard input')
    args = cli.parse_args()
    if args.action == 'fit':
        try:
            raw, shares = fit(read_panel(sys.stdin))
        except (ValueError, TypeError, csv.Error) as exc:
            cli.error(f'Fit failed. {exc}')
        print(json.dumps(dict(components=['parent', 'segment', 'year', 'residual'],
                              variance=raw[0].tolist(), percent=shares[0].tolist()), indent=2))
        return
    panel = generate(draws(SEED), args.years, args.parent, args.noise)
    order = np.arange(PARENTS*SIZE)
    if args.shuffle:
        order = np.random.default_rng(PERM_SEED).permutation(order)
    writer = csv.writer(sys.stdout)
    writer.writerow(COLUMNS)
    for slot, i in enumerate(order):
        for t, value in enumerate(panel.reshape(-1, args.years)[i]):
            writer.writerow([slot//SIZE + 1, i+1, t+1, f'{value:.6f}'])


if __name__ == '__main__':
    main()
