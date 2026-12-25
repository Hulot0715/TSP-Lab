import itertools
import json
import random
import tempfile
import unittest
from argparse import Namespace
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from unittest.mock import patch

import numpy as np

from tsp_lab.__main__ import main
from tsp_lab.experiment import benchmark, describe
from tsp_lab.problem import delta, instance, lengths, lower_bound, nearest, polish
from tsp_lab.report import render
from tsp_lab.solvers import SOLVERS, attract, ordered, solve


class GeometryTests(unittest.TestCase):
    def test_coordinate_order_and_rng_isolation(self):
        np.random.seed(24341)
        expected = np.column_stack([np.random.uniform(0, 1000, 50) for _ in range(2)])
        state = np.random.get_state()
        points, d = instance(50, 24341)
        np.testing.assert_array_equal(points, expected)
        np.testing.assert_array_equal(np.random.get_state()[1], state[1])
        self.assertEqual(np.random.get_state()[2], state[2])
        np.testing.assert_array_equal(d, d.T)

    def test_closing_edge_on_square(self):
        xy = np.array([[0, 0], [1, 0], [1, 1], [0, 1]])
        dist = np.linalg.norm(xy[:, None] - xy[None, :], axis=2)
        self.assertEqual(lengths([0, 1, 2, 3], dist), 4)
        self.assertEqual(lengths(polish([0, 2, 1, 3], dist), dist), 4)
        self.assertEqual(lower_bound(dist, 4), 4)

    def test_delta_including_boundary(self):
        _, d = instance(10, 7)
        p = random.Random(3).sample(range(10), 10)
        for i, j in itertools.combinations(range(10), 2):
            if (i, j) != (0, 9):
                q = p[:i] + p[i:j+1][::-1] + p[j+1:]
                self.assertAlmostEqual(delta(p, d, i, j), lengths(q, d) - lengths(p, d))

    def test_small_exact_optimum_brackets(self):
        for seed in range(4):
            _, d = instance(7, seed)
            tours = [[0, *p] for p in itertools.permutations(range(1, 7))]
            exact = lengths(tours, d).min()
            upper = lengths(polish(nearest(d), d), d)
            self.assertLessEqual(lower_bound(d, upper), exact + 1e-8)
            self.assertGreaterEqual(upper, exact - 1e-8)


class SearchTests(unittest.TestCase):
    def test_operators(self):
        rng = random.Random(20)
        ref = list(range(15))
        for _ in range(40):
            a, b = rng.sample(ref, 15), rng.sample(ref, 15)
            self.assertEqual(sorted(ordered(a, b, rng)), ref)
            moves = []
            copy = a[:]
            attract(a, b, 1, rng, moves)
            self.assertEqual(a, b)
            for i, j in moves:
                copy[i], copy[j] = copy[j], copy[i]
            self.assertEqual(copy, b)

    def test_partial_generations_replay_and_monotonicity(self):
        _, d = instance(9, 7)
        for name, budget in itertools.product(SOLVERS, (1, 17, 239)):
            with self.subTest(name=name, budget=budget):
                a, _ = solve(name, d, budget, 13)
                b, _ = solve(name, d, budget, 13)
                self.assertEqual(a.used, budget)
                self.assertEqual(a.trace, b.trace)
                self.assertEqual(a.path, b.path)
                self.assertEqual(sorted(a.path), list(range(9)))
                self.assertEqual(a.trace[-1], (budget, a.best))
                self.assertAlmostEqual(a.best, lengths(a.path, d))
                self.assertTrue(all(i < j and v >= w for (i, v), (j, w)
                                    in zip(a.trace, a.trace[1:])))
                self.assertLessEqual(lengths(polish(a.path, d), d), a.best + 1e-8)

    def test_invalid_input(self):
        with self.assertRaises(ValueError):
            instance(3, 7)
        _, d = instance(4, 7)
        for kwargs in [{"size": 2}, {"mutation": 1.1}, {"selection": "bogus"}]:
            with self.assertRaises(ValueError):
                solve("GA", d, 100, 0, **kwargs)


class ResultsTests(unittest.TestCase):
    def test_algorithm_subsets_from_cli(self):
        for size in (1, 2, 3):
            for names in itertools.combinations(SOLVERS, size):
                with self.subTest(names=names), tempfile.TemporaryDirectory() as folder:
                    argv = ["tsp_lab", "--algorithms", *names, "--cities", "6",
                            "--budget", "90", "--repeats", "2", "--sweep", "--out", folder]
                    with patch("sys.argv", argv), redirect_stdout(StringIO()):
                        main()
                    out = Path(folder)
                    data = json.loads((out / "results.json").read_text(encoding="utf-8"))
                    self.assertEqual(list(data["settings"]), list(names))
                    self.assertEqual([r["algorithm"] for r in data["summary"]], list(names))
                    self.assertEqual({r["algorithm"] for r in data["sweeps"]}, set(names))
                    runs = data["instances"][0]["runs"]
                    self.assertCountEqual([(r["algorithm"], r["seed"]) for r in runs],
                                          itertools.product(names, (42, 43)))
                    self.assertEqual((out / "routes.svg").read_text().count("<polygon"), size)
                    self.assertTrue((out / "index.html").is_file())

    def test_end_to_end(self):
        with tempfile.TemporaryDirectory() as directory:
            args = Namespace(out=directory, cities=8, seed=20, instances=[3, 7],
                             algorithms=list(SOLVERS), budget=155, repeats=1, sweep=True)
            result = benchmark(args)
            out = Path(directory)
            render(result, out)
            self.assertEqual(len(result["sweeps"]), 21)
            self.assertEqual(len(result["summary"]), 8)
            self.assertIsNone(result["summary"][0]["std"])
            self.assertNotIn("__RESULTS__", (out / "index.html").read_text(encoding="utf-8"))
            self.assertEqual(len((out / "runs.csv").read_text().splitlines()), 9)

    def test_published_results(self):
        folder = Path(__file__).resolve().parents[1] / "results"
        data = json.loads((folder / "results.json").read_text(encoding="utf-8"))
        for case in data["instances"]:
            points = np.array(case["points"])
            self.assertEqual(len(case["runs"]), len(data["settings"]) * data["repeats"])
            for row in case["runs"]:
                for path, key in [("route", "length"), ("refined", "polished")]:
                    tour = row[path]
                    self.assertEqual(sorted(tour), list(range(data["n"])))
                    # Independent scalar check including the closing edge.
                    actual = sum(np.linalg.norm(points[i] - points[j])
                                 for i, j in zip(tour, tour[1:] + tour[:1]))
                    self.assertAlmostEqual(actual, row[key])
                self.assertLessEqual(case["lower"], row["polished"] + 1e-7)
                self.assertLessEqual(row["polished"], row["length"] + 1e-7)
                self.assertEqual(row["trace"][-1][0], data["budget"])
                self.assertAlmostEqual(row["trace"][-1][1], row["length"])
            for s in data["summary"]:
                if s["city_seed"] == case["city_seed"]:
                    subset = [r for r in case["runs"] if r["algorithm"] == s["algorithm"]]
                    for k, value in describe(subset, case["lower"]).items():
                        self.assertAlmostEqual(value, s[k])


if __name__ == "__main__":
    unittest.main()
