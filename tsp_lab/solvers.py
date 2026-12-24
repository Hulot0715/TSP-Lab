"""Four solvers with the same candidate accounting and best-so-far trace."""
import math
import random
from time import perf_counter

import numpy as np

from .problem import delta, lengths


class Search:
    def __init__(self, dist, budget):
        self.dist = dist
        self.n = len(dist)
        self.budget = budget
        self.used = 0
        self.best = math.inf
        self.path = None
        self.trace = []
        self.checkpoints = iter(np.unique(np.linspace(1, budget, 101, dtype=int)))
        self.next = next(self.checkpoints)

    @property
    def remaining(self):
        return self.budget - self.used

    def record(self, path, score):
        self.used += 1
        if score < self.best:
            self.best = float(score)
            self.path = list(map(int, path))
        if self.used == self.next:
            self.trace.append((self.used, self.best))
            self.next = next(self.checkpoints, None)

    def batch(self, paths):
        costs = lengths(paths, self.dist)
        for tour, cost in zip(paths, costs):
            self.record(tour, cost)
        return costs


def anneal(s, seed, cooling=0.95):
    """Geometric cooling every 100 proposals, O(1) cost delta for 2-opt."""
    rng = random.Random(seed)
    cities = range(s.n)
    path = rng.sample(cities, s.n)
    d = s.dist.tolist()
    score = float(lengths(path, s.dist))
    s.record(path, score)
    temperature = 0.35 * s.dist.mean()
    while s.remaining:
        i, j = sorted(rng.sample(cities, 2))
        if i == 0 and j == s.n - 1:
            continue
        change = delta(path, d, i, j)
        if change <= 0 or rng.random() < math.exp(-change / temperature):
            path[i:j+1] = path[i:j+1][::-1]
            score += change
        # A rejected proposal cannot improve the incumbent.
        s.record(path, score)
        if (s.used - 1) % 100 == 0:
            temperature = max(1e-10, temperature * cooling)


def ordered(a, b, rng):
    """Order crossover (OX), keeping the cyclic order of the other parent."""
    i, j = sorted(rng.sample(range(len(a)), 2))
    j += 1
    block = set(a[i:j])
    rest = [v for v in b[j:] + b[:j] if v not in block]
    split = len(a) - j
    return rest[split:] + a[i:j] + rest[:split]


def genetic(s, seed, mutation=0.35, size=80, selection="tournament", crossover=0.9):
    rng = random.Random(seed)
    cities = range(s.n)
    pop = [rng.sample(cities, s.n) for _ in range(min(size, s.remaining))]
    costs = s.batch(pop)
    while s.remaining:
        order = np.argsort(costs).tolist()
        count = min(size - 2, s.remaining)
        if selection == "tournament":
            parents = [min(rng.choices(order, k=4), key=costs.__getitem__)
                       for _ in range(2 * count)]
        else:
            weights = range(size, 0, -1) if selection == "rank" else 1 / costs[order]
            parents = rng.choices(order, weights=weights, k=2 * count)
        children = []
        for p, q in zip(parents[::2], parents[1::2]):
            child = ordered(pop[p], pop[q], rng) if rng.random() < crossover else pop[p][:]
            if rng.random() < mutation:
                i, j = sorted(rng.sample(cities, 2))
                child[i:j+1] = child[i:j+1][::-1]
            children.append(child)
        # Preserve two elites without charging for them twice.
        pop = [pop[i] for i in order[:2]] + children
        costs = np.concatenate([costs[order[:2]], s.batch(children)])


def colony(s, seed, evaporation=0.3, size=40, beta=3.0):
    """Ant System with symmetric deposits from every ant."""
    rng = np.random.default_rng(seed)
    pheromone = np.ones_like(s.dist)
    heuristic = (s.dist.mean() / np.maximum(s.dist, 1e-9)) ** beta
    np.fill_diagonal(heuristic, 0)
    while s.remaining:
        m = min(size, s.remaining)
        rows = np.arange(m)
        paths = np.empty((m, s.n), dtype=int)
        paths[:, 0] = rng.integers(s.n, size=m)
        available = np.ones((m, s.n), dtype=bool)
        desirability = pheromone * heuristic
        for k in range(1, s.n):
            last = paths[:, k-1]
            available[rows, last] = False
            cumulative = np.cumsum(desirability[last] * available, axis=1)
            draw = rng.random(m) * cumulative[:, -1]
            paths[:, k] = (cumulative <= draw[:, None]).sum(axis=1)
        costs = s.batch(paths)
        pheromone *= 1 - evaporation
        following = np.roll(paths, -1, axis=1)
        amount = s.dist.mean() / costs[:, None]
        np.add.at(pheromone, (paths, following), amount)
        np.add.at(pheromone, (following, paths), amount)
        np.maximum(pheromone, 1e-6, out=pheromone)


def attract(path, target, strength, rng, moves):
    """Apply a random subset of the positional swaps toward a target tour."""
    where = [0] * len(path)
    for i, city in enumerate(path):
        where[city] = i
    for i, city in enumerate(target):
        j = where[city]
        if i != j and rng.random() < strength:
            where[path[i]], where[city] = j, i
            path[i], path[j] = city, path[i]
            moves.append((i, j))


def swarm(s, seed, inertia=0.35, size=40):
    """Discrete PSO. A velocity is an ordered list of transpositions."""
    rng = random.Random(seed)
    cities = range(1, s.n)
    m = min(size, s.remaining)
    # City zero anchors rotations, so positional differences are meaningful.
    paths = [[0] + rng.sample(cities, s.n-1) for _ in range(m)]
    personal = [p[:] for p in paths]
    scores = s.batch(paths)
    velocity = [[] for _ in paths]
    while s.remaining:
        leader = s.path
        active = paths[:s.remaining]
        for k, path in enumerate(active):
            moves = [(i, j) for i, j in velocity[k] if rng.random() < inertia]
            for i, j in moves:
                path[i], path[j] = path[j], path[i]
            attract(path, personal[k], rng.random() * 0.55, rng, moves)
            attract(path, leader, rng.random() * 0.8, rng, moves)
            velocity[k] = moves[-s.n:]
            if not moves or rng.random() < 0.25:
                i, j = sorted(rng.sample(cities, 2))
                path[i:j+1] = path[i:j+1][::-1]
        for k, score in enumerate(s.batch(active)):
            if score < scores[k]:
                personal[k] = paths[k][:]
                scores[k] = score


SOLVERS = {"SA": anneal, "GA": genetic, "ACO": colony, "PSO": swarm}


def solve(name, dist, budget, seed, **params):
    if budget < 1:
        raise ValueError("Budget must be positive")
    if "size" in params and params["size"] < 3:
        raise ValueError("Population must have at least three members")
    if params.get("selection", "rank") not in ("rank", "roulette", "tournament"):
        raise ValueError("Unknown selection")
    for key in ("mutation", "crossover", "inertia", "cooling", "evaporation"):
        if key in params and not 0 <= params[key] <= 1:
            raise ValueError(f"{key} must be in [0, 1]")
    start = perf_counter()
    run = Search(dist, budget)
    SOLVERS[name](run, seed, **params)
    elapsed = perf_counter() - start
    if run.used != budget or sorted(run.path) != list(range(len(dist))):
        raise RuntimeError(f"{name} returned an invalid tour or evaluation count")
    actual = float(lengths(run.path, dist))
    if not math.isclose(actual, run.best, abs_tol=1e-7):
        raise RuntimeError("Inconsistent tracked tour length")
    return run, elapsed
