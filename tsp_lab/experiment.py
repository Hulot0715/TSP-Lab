"""Matched trials, parameter sweeps, provenance and machine-readable exports."""
import csv
import inspect
import json
import platform
import statistics
from pathlib import Path
from time import perf_counter

import numpy as np

from .problem import instance, lengths, lower_bound, nearest, polish
from .solvers import SOLVERS, solve

SWEEPS = {
    "SA": {"cooling": [0.90, 0.95, 0.99]},
    "GA": {"selection": ["roulette", "rank", "tournament"],
           "size": [40, 80, 120], "crossover": [0.7, 0.9, 0.95]},
    "ACO": {"evaporation": [0.1, 0.3, 0.6], "beta": [2, 3, 5]},
    "PSO": {"inertia": [0.15, 0.35, 0.7]},
}


def defaults(name):
    return {k: v.default for k, v in inspect.signature(SOLVERS[name]).parameters.items()
            if v.default is not inspect.Parameter.empty}


def trial(name, dist, budget, seed, params):
    run, seconds = solve(name, dist, budget, seed, **params)
    start = perf_counter()
    refined = polish(run.path, dist)
    extra = perf_counter() - start
    return dict(algorithm=name, seed=seed, evaluations=run.used,
                length=float(lengths(run.path, dist)), seconds=seconds,
                polished=float(lengths(refined, dist)), extra_seconds=extra,
                route=run.path, refined=refined, trace=run.trace)


def describe(rows, bound):
    values = [r["length"] for r in rows]
    mean = statistics.mean(values)
    return dict(runs=len(rows), mean=mean, median=statistics.median(values),
                std=statistics.stdev(values) if len(rows) > 1 else None,
                best=min(values), worst=max(values), gap_pct=100 * (mean / bound - 1),
                seconds=statistics.mean(r["seconds"] for r in rows),
                polished=statistics.mean(r["polished"] for r in rows),
                extra_seconds=statistics.mean(r["extra_seconds"] for r in rows))


def write_csv(path, rows):
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def benchmark(args):
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    data = dict(n=args.cities, budget=args.budget, repeats=args.repeats,
                seed=args.seed, python=platform.python_version(), numpy=np.__version__,
                platform=platform.platform(), settings={a: defaults(a) for a in args.algorithms},
                instances=[], sweeps=[])
    raw, summary = [], []
    for index, city_seed in enumerate(args.instances):
        points, dist = instance(args.cities, city_seed)
        nn = nearest(dist)
        improved = polish(nn, dist)
        reference = float(lengths(improved, dist))
        bound = lower_bound(dist, reference)
        case = dict(city_seed=city_seed, points=points.tolist(), lower=bound,
                    nearest=float(lengths(nn, dist)), baseline=reference,
                    nn_route=nn, baseline_route=improved, runs=[])
        data["instances"].append(case)
        print(f"Cities {city_seed} | bound {bound:.2f} | NN+2opt {reference:.2f}", flush=True)
        for k in range(args.repeats):
            # Rotate order to spread first-run overhead across solvers.
            names = args.algorithms
            shift = k % len(names)
            for name in names[shift:] + names[:shift]:
                row = trial(name, dist, args.budget, args.seed+k, {})
                case["runs"].append(row)
                raw.append(dict(city_seed=city_seed, **{
                    key: value for key, value in row.items()
                    if key not in ("trace", "route", "refined")}))
        for name in args.algorithms:
            subset = [r for r in case["runs"] if r["algorithm"] == name]
            stats = describe(subset, bound)
            summary.append(dict(city_seed=city_seed, algorithm=name, **stats))
            print(f"  {name:4} mean {stats['mean']:.2f} | best {stats['best']:.2f}", flush=True)
            if index or not args.sweep:
                continue
            for key, values in SWEEPS[name].items():
                for value in values:
                    rows = subset[:5] if defaults(name)[key] == value else [
                        trial(name, dist, args.budget, r["seed"], {key: value})
                        for r in subset[:5]]
                    data["sweeps"].append(dict(algorithm=name, parameter=key, value=value,
                                               **describe(rows, bound),
                                               lengths=[r["length"] for r in rows]))
    data["summary"] = summary
    write_csv(out / "runs.csv", raw)
    write_csv(out / "summary.csv", summary)
    if data["sweeps"]:
        write_csv(out / "sweeps.csv", data["sweeps"])
    (out / "results.json").write_text(json.dumps(data, ensure_ascii=False,
        separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
    return data
