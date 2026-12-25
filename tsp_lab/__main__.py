"""Run with python -m tsp_lab."""
import argparse
from pathlib import Path

from .experiment import benchmark
from .solvers import SOLVERS


def main():
    parser = argparse.ArgumentParser(description="Euclidean TSP benchmarking lab")
    parser.add_argument("--cities", type=int, default=50)
    parser.add_argument("--instances", type=int, nargs="+", default=[24341])
    parser.add_argument("--algorithms", choices=SOLVERS, nargs="+", default=list(SOLVERS),
                        help="Run one solver or compare a subset, e.g. SA GA (default: all)")
    parser.add_argument("--seed", type=int, default=42, help="First search seed")
    parser.add_argument("--repeats", type=int, default=10)
    parser.add_argument("--budget", type=int, default=20000)
    parser.add_argument("--sweep", action="store_true", help="Sweep on first instance only")
    parser.add_argument("--out", default="runs/latest")
    args = parser.parse_args()
    if args.cities < 4 or min(args.budget, args.repeats) < 1:
        parser.error("Require cities >= 4, budget and repeats >= 1")
    if min(args.instances + [args.seed]) < 0 or max(args.instances) >= 2**32:
        parser.error("Use nonnegative seeds and city seeds below 2**32")
    if len(set(args.instances)) != len(args.instances) or len(set(args.algorithms)) != len(args.algorithms):
        parser.error("Repeated instances or algorithms would bias the summary")
    out = Path(args.out)
    if (out / "sweeps.csv").exists() and not args.sweep:
        parser.error("Choose a different output directory to avoid stale sweep results")
    data = benchmark(args)
    from .report import render
    render(data, out)
    print((out / "index.html").resolve())


if __name__ == "__main__":
    main()
