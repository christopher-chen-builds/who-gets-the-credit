import io
import unittest

import numpy as np
from scipy.linalg import lstsq

from build import compute, summarize
from model import (SEED, PERM_SEED, COLUMNS, draws, generate, fit, sums_of_squares,
                   permute, read_panel)


class ModelTests(unittest.TestCase):
    def setUp(self):
        self.panel = generate(draws(SEED), 8, 8, 2)

    def test_projection_reference(self):
        # Compare with successive reductions in least-squares error on a tiny panel.
        y = np.array([[[1, 3, -2], [4, 5, 6]], [[3, 0, 9], [7, 11, 3]]], float)
        i, j, k = np.indices(y.shape).reshape(3, -1)
        target = y.ravel()
        design = np.ones((target.size, 1))
        errors = [np.sum((target-target.mean())**2)]
        for group in [i, 2*i+j, k]:
            design = np.column_stack([design, np.eye(group.max()+1)[group]])
            residual = target - design @ lstsq(design, target)[0]
            errors.append(residual @ residual)
        ss, df = sums_of_squares(y[None])
        np.testing.assert_allclose(ss[0], [*(-np.diff(errors)), errors[-1]])
        np.testing.assert_array_equal(df, [1, 2, 2, 6])

    def test_shuffle(self):
        order = np.random.default_rng(PERM_SEED).permutation(96)[None]
        moved = permute(self.panel, order)
        self.assertEqual(moved.shape, (1, 24, 4, 8))
        self.assertEqual(moved.size, 768)
        np.testing.assert_array_equal(np.sort(moved.ravel()), np.sort(self.panel.ravel()))
        np.testing.assert_allclose(moved.mean((1, 2)), self.panel.mean((1, 2)))
        np.testing.assert_array_equal(permute(moved, order.argsort(axis=1)), self.panel)
        self.assertAlmostEqual(fit(self.panel)[1][0, 0], 74.059249, places=5)
        self.assertAlmostEqual(fit(moved)[1][0, 0], 4.895708, places=5)
        with self.assertRaises(ValueError):
            permute(self.panel, np.zeros_like(order))

    def test_recovery(self):
        for t, parent, noise in [(8, 8, 2), (8, 1, 2), (3, 4, 10)]:
            raw, shares = fit(generate(draws(972, 800), t, parent, noise))
            expected = np.square([parent, 4, 1.5, noise])
            np.testing.assert_allclose(raw.mean(0), expected, rtol=.09, atol=.16)
            np.testing.assert_allclose(shares.sum(1), 100)
            np.testing.assert_allclose(shares.mean(0), expected/expected.sum()*100, atol=2)

    def test_boundaries(self):
        for v in [0, 0.1, np.nan, np.inf]:
            constant = np.full_like(self.panel, v)
            self.assertIsNone(summarize(constant, self.panel))
        raw, shares = fit(generate(draws(SEED), 8, 1, 2))
        self.assertLess(raw[0, 0], 0)
        self.assertEqual(shares[0, 0], 0)
        self.assertAlmostEqual(shares.sum(), 100)
        with self.assertRaises(ValueError):
            generate(draws(SEED), 9, 8, 2)

    def test_csv(self):
        header = ','.join(COLUMNS) + '\n'
        lines = [f'{i//4+1},{i+1},{t+1},{v}\n'
                 for i, row in enumerate(self.panel.reshape(96, 8)) for t, v in enumerate(row)]
        np.testing.assert_array_equal(read_panel(io.StringIO(header + ''.join(lines))), self.panel)
        for bad in ['', '1,1,1,nan\n', '1,1,1,1\n'*2, '1,1,1,1\n2,1,2,3\n',
                    '1,97,1,1\n', ''.join(lines[:-1])]:
            with self.assertRaises(ValueError):
                read_panel(io.StringIO(header + bad))

    def test_entire_grid(self):
        data = compute()
        self.assertEqual(len(data['scenarios']), 27)
        for scenario in data['scenarios'].values():
            self.assertAlmostEqual(sum(scenario['known']), 100)
            for key in ('original', 'shuffled'):
                result = scenario[key]
                self.assertAlmostEqual(sum(result['estimate']), 100)
                self.assertTrue(all(0 <= a <= b <= 100 for a, b in result['ranges']))


if __name__ == '__main__':
    unittest.main()
