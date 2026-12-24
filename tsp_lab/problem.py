"""Shared symmetric TSP instance, local moves and reference bounds."""
import numpy as np


def instance(n, seed):
    if n < 4:
        raise ValueError("At least four cities are required")
    # Match both original scripts: draw the entire x column, then y.
    points = np.random.RandomState(seed).uniform(0, 1000, (2, n)).T
    dist = np.linalg.norm(points[:, None] - points[None, :], axis=2)
    return points, dist


def lengths(tours, dist):
    a = np.asarray(tours)
    return dist[a, np.roll(a, -1, axis=-1)].sum(axis=-1)


def nearest(dist, start=0):
    left = set(range(len(dist))) - {start}
    path = [start]
    while left:
        nxt = min(left, key=lambda i: (dist[path[-1], i], i))
        path.append(nxt)
        left.remove(nxt)
    return path


def delta(path, d, i, j):
    """Cost of reversing path[i:j+1], excluding reversal of the whole cycle."""
    a, b, c, e = path[i-1], path[i], path[j], path[(j+1) % len(path)]
    return (d[a][c] + d[b][e]) - (d[a][b] + d[c][e])


def polish(path, dist):
    """Steepest 2-opt descent to a local optimum. Never alter the input."""
    tour = np.array(path)
    n = len(tour)
    i, j = np.triu_indices(n, 2)
    keep = (i != 0) | (j != n - 1)
    i, j = i[keep], j[keep]
    while True:
        a, b, c, e = tour[i], tour[i+1], tour[j], tour[(j+1) % n]
        change = dist[a, c] + dist[b, e] - dist[a, b] - dist[c, e]
        k = change.argmin()
        if change[k] >= -1e-9:
            return tour.tolist()
        segment = slice(i[k]+1, j[k]+1)
        tour[segment] = tour[segment][::-1]


def lower_bound(dist, upper, steps=160):
    """Held-Karp Lagrangian bound. Each degree-two tour is also a 1-tree."""
    n = len(dist)
    prices = np.zeros(n)
    best = 0.0
    for step in range(steps):
        cost = dist + prices[:, None] + prices[None, :]
        # Prim on vertices 1..n-1, plus two cheapest distinct edges at 0.
        edges = [(0, v) for v in np.argsort(cost[0, 1:])[:2] + 1]
        key = cost[1].copy()
        key[:2] = np.inf
        parent = np.ones(n, dtype=int)
        for _ in range(n-2):
            v = key.argmin()
            edges.append((parent[v], v))
            update = (cost[v] < key) & np.isfinite(key)
            parent[update] = v
            key[update] = cost[v, update]
            key[v] = np.inf
        residual = np.bincount(np.ravel(edges), minlength=n) - 2
        value = sum(dist[a, b] for a, b in edges) + prices @ residual
        best = max(best, float(value))
        if not residual.any():
            break
        scale = 1.5 * (1 - step / steps)
        prices += scale * (upper - value) / (residual @ residual) * residual
    return best
