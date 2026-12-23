"""
Scale-adaptive Braille dot detection and cell layout.

Nothing here assumes a pixel size. Everything is measured in units of the
dot pitch ``d`` (distance between neighbouring dots inside one cell), which is
estimated from each image:

1. Dots are local maxima of the preprocessor's dot-response map. The cut-off
   between real dots and paper texture is found per image (Otsu on log peak
   strength), because the strength of embossing shadows depends on lighting.
2. A small skew is removed, dots are grouped into scan rows, and every three
   rows (spaced ~d apart) form one Braille text line.
3. Inside a line, dots are grouped into columns; two columns ~d apart form one
   cell. A lone column is the left or right half of a cell, whichever gives a
   known letter.
4. Cells are read left to right (Urdu Braille is written left to right on the
   paper). A gap of more than ~1.5 cell widths becomes a space.
"""

from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np

from src.mapping.urdu_braille_mapping import KNOWN_PATTERNS

Pattern = Tuple[int, ...]


class BrailleDetector:

    def __init__(self, min_strength: float = 4.0, nms_size: int = 7, known_patterns=None):
        self.min_strength = min_strength
        self.nms_size = nms_size
        # Patterns that mean something; used to tell whether a lone column of
        # dots is the left or the right half of its cell.
        self.known_patterns = frozenset(known_patterns) if known_patterns is not None else KNOWN_PATTERNS

    # ------------------------------------------------------------- dot peaks
    def find_dot_peaks(self, response: np.ndarray) -> np.ndarray:
        """Returns an (N, 3) array of x, y, strength for every detected dot."""
        if response is None or response.size == 0:
            return np.empty((0, 3), np.float32)
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (self.nms_size, self.nms_size))
        local_max = cv2.dilate(response, kernel)
        ys, xs = np.nonzero((response >= local_max) & (response > 0.5))
        if len(xs) == 0:
            return np.empty((0, 3), np.float32)
        strength = response[ys, xs]
        threshold = self._peak_threshold(strength)
        keep = strength >= threshold
        return np.stack([xs[keep], ys[keep], strength[keep]], axis=1).astype(np.float32)

    def _peak_threshold(self, strength: np.ndarray) -> float:
        """Splits peak strengths into paper texture vs. dots (1D Otsu on log)."""
        if len(strength) < 4:
            return self.min_strength
        log_s = np.log(strength)
        hist, edges = np.histogram(log_s, bins=64)
        centers = (edges[:-1] + edges[1:]) / 2
        w0 = np.cumsum(hist)[:-1].astype(np.float64)
        w1 = hist.sum() - w0
        s0 = np.cumsum(hist * centers)[:-1]
        s1 = (hist * centers).sum() - s0
        valid = (w0 > 0) & (w1 > 0)
        if not valid.any():
            return self.min_strength
        m0 = np.where(valid, s0 / np.maximum(w0, 1), 0)
        m1 = np.where(valid, s1 / np.maximum(w1, 1), 0)
        between = np.where(valid, w0 * w1 * (m0 - m1) ** 2, -1)
        cut = float(np.exp(edges[1 + int(np.argmax(between))]))
        noise = float(np.median(strength))
        return max(cut, self.min_strength, 4.0 * noise)

    # --------------------------------------------------------------- spacing
    @staticmethod
    def estimate_pitch(points: np.ndarray, fallback: float = 15.0) -> float:
        """Typical distance between neighbouring dots of the same cell."""
        if len(points) < 3:
            return fallback
        xy = points[:, :2].astype(np.float64)
        if len(xy) > 3000:
            # Large inputs: sample to keep memory bounded.
            xy = xy[np.random.default_rng(0).choice(len(xy), 3000, replace=False)]
        d2 = ((xy[:, None, :] - xy[None, :, :]) ** 2).sum(-1)
        np.fill_diagonal(d2, np.inf)
        nn = np.sqrt(d2.min(axis=1))
        nn = nn[np.isfinite(nn) & (nn > 2)]
        if len(nn) == 0:
            return fallback
        m = float(np.median(nn))
        core = nn[(nn > 0.6 * m) & (nn < 1.4 * m)]
        return float(np.median(core)) if len(core) else m

    @staticmethod
    def merge_close_peaks(points: np.ndarray, radius: float) -> np.ndarray:
        """One dot can give two peaks (shadow and highlight); keep the stronger."""
        if len(points) < 2:
            return points
        order = np.argsort(-points[:, 2])
        kept: List[int] = []
        r2 = radius * radius
        for i in order:
            p = points[i]
            if not kept:
                kept.append(int(i))
                continue
            k = points[kept]
            if (((k[:, 0] - p[0]) ** 2 + (k[:, 1] - p[1]) ** 2) > r2).all():
                kept.append(int(i))
        return points[sorted(kept)]

    @staticmethod
    def drop_torn_edges(points: np.ndarray, pitch: float) -> np.ndarray:
        """A dot that tore the paper leaves a dark mark and a faint one beside it,
        nearer than two dots can ever be. The faint one is not a dot."""
        if len(points) < 2:
            return points
        dx = points[:, None, 0] - points[None, :, 0]
        dy = points[:, None, 1] - points[None, :, 1]
        near = dx * dx + dy * dy <= (0.72 * pitch) ** 2
        torn = (near & (points[:, None, 2] < 0.4 * points[None, :, 2])).any(axis=1)
        return points[~torn]

    @staticmethod
    def _best_skew_slope(centers: np.ndarray, bin_size: float = 4.0) -> float:
        """Slope (y per x) that best aligns dots into horizontal rows.

        Each candidate slope projects the dots onto the y axis in bins of
        ``bin_size`` pixels; the score is sum(count^2) over bins. All slopes are
        scored at once with array operations (first maximum wins ties).
        """
        slopes = np.linspace(-0.08, 0.08, 321)
        if len(centers) == 0:
            return 0.0
        bins = np.round((centers[None, :, 1] - slopes[:, None] * centers[None, :, 0]) / bin_size).astype(np.int64)
        bins.sort(axis=1)
        new_run = np.ones_like(bins, dtype=bool)
        new_run[:, 1:] = bins[:, 1:] != bins[:, :-1]
        run_ids = np.cumsum(new_run.ravel()) - 1
        run_sizes = np.bincount(run_ids)
        row_of_run = np.repeat(np.arange(len(slopes)), new_run.sum(axis=1))
        scores = np.bincount(row_of_run, weights=run_sizes.astype(np.float64) ** 2, minlength=len(slopes))
        return float(slopes[int(np.argmax(scores))])

    # ---------------------------------------------------------------- layout
    @staticmethod
    def _cluster_1d(values: np.ndarray, gap: float) -> List[np.ndarray]:
        """Groups indices of ``values`` so that sorted neighbours closer than
        ``gap`` share a group."""
        if len(values) == 0:
            return []
        order = np.argsort(values)
        splits = np.nonzero(np.diff(values[order]) > gap)[0] + 1
        return np.split(order, splits)

    @staticmethod
    def _fit_row_lattice(py_bands: List[np.ndarray], d: float) -> Tuple[float, List[float]]:
        """Finds the row pitch (shared by the page) and, per band, the offset
        of evenly spaced scan rows that the most dots sit on."""
        # Soft score with a fixed tolerance: a dot exactly on a row scores 1,
        # one 0.3d away scores 0. (A tolerance that grew with the pitch would
        # always favour the largest pitch tried.)
        tol = 0.3 * d
        best = (-1.0, d, [0.0] * len(py_bands))
        for dy in np.linspace(0.8 * d, 1.25 * d, 37):
            total, offsets = 0.0, []
            for py in py_bands:
                offs = np.arange(0.0, dy, 0.5)
                resid = (py[None, :] - offs[:, None]) % dy
                resid = np.minimum(resid, dy - resid)
                score = np.clip(1.0 - (resid / tol) ** 2, 0.0, None).sum(axis=1)
                j = int(np.argmax(score))
                total += float(score[j])
                offsets.append(float(offs[j]))
            if total > best[0]:
                best = (total, float(dy), offsets)
        return best[1], best[2]

    @staticmethod
    def _drop_ruled_runs(pts: np.ndarray, members: np.ndarray, d: float, run: int = 5) -> np.ndarray:
        """Removes dotted rules from one scan row.

        Inside a Braille row, gaps alternate between the intra-cell pitch and
        the larger gap to the next cell, so five or more dots in a row at
        ~1 pitch apart cannot be text; they are a ruled separator line.
        """
        if len(members) < run:
            return members
        order = members[np.argsort(pts[members, 0])]
        close = np.diff(pts[order, 0]) <= 1.25 * d
        keep = np.ones(len(order), bool)
        start = 0
        for i in range(len(close) + 1):
            if i == len(close) or not close[i]:
                if i - start + 1 >= run:
                    keep[start:i + 1] = False
                start = i + 1
        return order[keep]

    @staticmethod
    def _dense_bands(py: np.ndarray, d: float) -> List[np.ndarray]:
        """Indices of dots in each horizontal band that holds one Braille text
        line (three scan rows).

        1. Find dense scan rows: heights where at least ~2.5 dots stack up.
           Stray dots, and vertical runs of false dots along a paper edge or
           background cloth, are sparse at any one height. The bar is absolute,
           so a very dense decorative border cannot hide a short text line.
        2. Group dense rows into lines: rows ~d apart, at most three rows tall.
        3. Attach the remaining dots (e.g. a bottom row with only two dots) to
           the nearest line within one line height.
        """
        lo = float(py.min()) - 2 * d
        size = int(np.ceil(float(py.max()) - lo + 2 * d)) + 1
        bins = np.clip((py - lo).astype(int), 0, size - 1)
        hist = np.bincount(bins, minlength=size).astype(np.float32)
        sigma = 0.35 * d
        radius = max(1, int(3 * sigma))
        kernel = np.exp(-0.5 * (np.arange(-radius, radius + 1) / sigma) ** 2)
        kernel /= kernel.sum()
        density = np.convolve(hist, kernel, mode="same")
        dense = density >= 2.5 * kernel.max()

        # Dense runs -> scan rows (start, end, centre).
        edges = np.diff(np.concatenate([[0], dense.astype(np.int8), [0]]))
        starts, ends = np.nonzero(edges == 1)[0], np.nonzero(edges == -1)[0] - 1
        rows = []
        for s0, e0 in zip(starts, ends):
            w = density[s0:e0 + 1]
            rows.append((s0, e0, s0 + float((w * np.arange(len(w))).sum() / max(w.sum(), 1e-9))))
        if not rows:
            return []

        # Rows -> lines.
        groups: List[List[Tuple[int, int, float]]] = []
        for row in rows:
            if groups and row[2] - groups[-1][-1][2] <= 1.6 * d and row[2] - groups[-1][0][2] <= 2.6 * d:
                groups[-1].append(row)
            else:
                groups.append([row])
        ranges = np.array([[g[0][0] - 0.5 * d, g[-1][1] + 0.5 * d] for g in groups]) + lo

        members: List[List[int]] = [[] for _ in groups]
        for i, y in enumerate(py):
            dist = np.maximum(ranges[:, 0] - y, 0) + np.maximum(y - ranges[:, 1], 0)
            j = int(np.argmin(dist))
            if dist[j] <= 1.6 * d:
                members[j].append(i)
        return [np.array(m) for m in members if m]

    def _build_lines(self, pts: np.ndarray, d: float) -> List[Dict[str, Any]]:
        """Groups dots into Braille text lines and gives every dot its row
        (0, 1, 2) inside its line. Dots that sit between scan rows are dropped."""
        bin_size = max(2.0, d / 4)
        global_slope = self._best_skew_slope(pts[:, :2], bin_size=bin_size)
        x_mid = float(np.median(pts[:, 0]))

        # 1) Coarse bands: dots of one text line sit within ~2d of each other
        #    vertically, lines are further apart. 2) Each band gets its own
        #    skew, because a curled or tilted page is not skewed uniformly.
        bands, slopes, pys = [], [], []
        py_global = pts[:, 1] - global_slope * pts[:, 0]
        for band in self._dense_bands(py_global, d):
            if len(band) < 2:
                continue
            slope = self._best_skew_slope(pts[band, :2], bin_size=bin_size) if len(band) >= 6 else global_slope
            bands.append(band)
            slopes.append(slope)
            pys.append(pts[band, 1] - slope * pts[band, 0])
        if not bands:
            return []

        # 3) Scan rows are evenly spaced: fit that lattice instead of clustering
        #    (dots spread a few pixels, which makes clustering merge rows).
        dy, offsets = self._fit_row_lattice(pys, d)

        candidates: List[Dict[str, Any]] = []
        for band, slope, py, off in zip(bands, slopes, pys, offsets):
            k = np.round((py - off) / dy).astype(int)
            on_row = np.abs(py - (off + k * dy)) <= 0.38 * dy
            band, k = band[on_row], k[on_row]
            if len(band) == 0:
                continue
            row_ids, counts = np.unique(k, return_counts=True)
            if row_ids[-1] - row_ids[0] <= 4:
                # One text line: keep the three consecutive rows holding the
                # most dots rather than cutting rows that have only a few.
                starts = range(int(row_ids[0]), max(int(row_ids[0]), int(row_ids[-1]) - 2) + 1)
                best = max(starts, key=lambda w: counts[(row_ids >= w) & (row_ids <= w + 2)].sum())
                keep = (row_ids >= best) & (row_ids <= best + 2)
                row_ids, counts = row_ids[keep], counts[keep]
                floor = 1
            else:
                biggest = sorted(counts, reverse=True)[:3]
                floor = max(2, int(0.2 * float(np.median(biggest)))) if max(biggest) >= 6 else 1
            rows = []
            for r, c in zip(row_ids, counts):
                if c < floor:
                    continue
                members = self._drop_ruled_runs(pts, band[k == r], d)
                if len(members):
                    rows.append({"k": int(r), "idx": members, "n": len(members)})
            # Chain rows into lines spanning at most three lattice rows.
            chains: List[List[Dict[str, Any]]] = []
            for row in rows:
                if chains and row["k"] - chains[-1][0]["k"] <= 2 and row["k"] - chains[-1][-1]["k"] <= 2:
                    chains[-1].append(row)
                else:
                    chains.append([row])
            for chain in chains:
                candidates.append({"rows": chain, "slope": slope, "off": off})

        if not candidates:
            return []

        def top_at_mid(c: Dict[str, Any], first_k: int) -> float:
            return c["off"] + first_k * dy + c["slope"] * x_mid

        full = [c for c in candidates if c["rows"][-1]["k"] - c["rows"][0]["k"] == 2]
        full_tops = sorted(top_at_mid(c, c["rows"][0]["k"]) for c in full)
        line_pitches = np.diff(full_tops)
        line_pitch = float(np.median(line_pitches)) if len(line_pitches) else None
        biggest_line = max(sum(r["n"] for r in c["rows"]) for c in candidates)

        result = []
        for cand in sorted(candidates, key=lambda c: top_at_mid(c, c["rows"][0]["k"])):
            ln, slope = cand["rows"], cand["slope"]
            line_idx = np.concatenate([r["idx"] for r in ln])
            # A single row of many evenly spaced dots is a ruled separator /
            # end-of-page line, not text.
            if len(ln) == 1 and len(line_idx) >= 8:
                continue
            # One or two isolated specks on a page with real lines are noise.
            if len(line_idx) < 3 and biggest_line >= 10:
                continue
            first_k = ln[0]["k"]
            span = ln[-1]["k"] - first_k
            if span < 2 and full_tops and line_pitch:
                # Missing top row(s): pick the row offset that puts this line's
                # top where the neighbouring full lines predict it.
                mid = top_at_mid(cand, first_k)
                nearest = min(full_tops, key=lambda t: abs(t - mid))
                predicted = nearest + round((mid - nearest) / line_pitch) * line_pitch
                first_k = min((first_k - j for j in range(3 - span)),
                              key=lambda kk: abs(top_at_mid(cand, kk) - predicted))
            row_of = np.concatenate([np.full(len(r["idx"]), r["k"] - first_k) for r in ln])
            row_of = np.clip(row_of, 0, 2).astype(int)
            top = cand["off"] + first_k * dy
            result.append({"idx": line_idx, "row": row_of, "top": top, "dy": dy, "slope": slope})
        return result

    def _line_cells(self, pts: np.ndarray, line: Dict[str, Any], d: float, dx: float) -> List[Dict[str, Any]]:
        idx, rows = line["idx"], line["row"]
        xs = pts[idx, 0]
        columns = []
        for group in self._cluster_1d(xs, 0.45 * d):
            columns.append({
                "x": float(np.mean(xs[group])),
                "rows": sorted(set(int(r) for r in rows[group])),
                "members": idx[group],
            })
        columns.sort(key=lambda c: c["x"])

        cells = []
        i = 0
        while i < len(columns):
            left = columns[i]
            if i + 1 < len(columns):
                gap = columns[i + 1]["x"] - left["x"]
                if 0.55 * dx <= gap <= 1.25 * dx:
                    right = columns[i + 1]
                    pattern = tuple(sorted([r + 1 for r in left["rows"]] + [r + 4 for r in right["rows"]]))
                    cells.append({"left_x": left["x"], "right_x": right["x"], "pattern": pattern,
                                  "col_members": (left["members"], right["members"]),
                                  "members": np.concatenate([left["members"], right["members"]])})
                    i += 2
                    continue
            as_left = tuple(r + 1 for r in left["rows"])
            as_right = tuple(r + 4 for r in left["rows"])
            single = {"single_x": left["x"], "as_left": as_left, "as_right": as_right, "members": left["members"]}
            if self._prefer_right(as_left, as_right):
                cells.append({**single, "left_x": left["x"] - dx, "pattern": as_right})
            else:
                cells.append({**single, "left_x": left["x"], "pattern": as_left})
            i += 1
        return cells

    def _regrid_line(self, cells: List[Dict[str, Any]], dx: float, cell_pitch: float) -> Optional[List[Dict[str, Any]]]:
        """Re-assigns a line's dot columns to a fitted cell grid.

        Slates and braillers emboss cells on a fixed grid: column x =
        phase + k * pitch (+ dx for the right column). Pairing columns greedily
        goes wrong when one dot column sits a little off (it gets read as the
        right half of the previous cell); fitting the grid to the whole line
        and snapping every column to its nearest grid position does not.
        Returns None (keep the greedy cells) when the line does not fit a grid.
        """
        columns = []
        default: List[float] = []  # side the greedy pass chose (0 left, 1 right)
        for cell in cells:
            if "single_x" in cell:
                columns.append((cell["single_x"], list(cell["as_left"]), cell["members"]))
                default.append(1.0 if cell["pattern"] == cell["as_right"] and cell["as_right"] != cell["as_left"] else 0.0)
                continue
            left_m, right_m = cell["col_members"]
            columns.append((cell["left_x"], [p for p in cell["pattern"] if p <= 3], left_m))
            columns.append((cell["right_x"], [p - 3 for p in cell["pattern"] if p >= 4], right_m))
            default.extend([0.0, 1.0])
        paired = [c["left_x"] for c in cells if "single_x" not in c]
        if len(paired) < 2 or len(columns) < 4:
            return None

        xs = np.array([c[0] for c in columns], dtype=float)
        pitch = float(cell_pitch)
        angles = 2 * np.pi * np.array(paired) / pitch
        phase = float(np.angle(np.exp(1j * angles).mean())) * pitch / (2 * np.pi)
        gap = float(dx)
        k = side = None
        for _ in range(4):
            k_left = np.round((xs - phase) / pitch)
            k_right = np.round((xs - phase - gap) / pitch)
            r_left = np.abs(xs - (phase + k_left * pitch))
            r_right = np.abs(xs - (phase + k_right * pitch + gap))
            # Only overrule the greedy choice when the grid is clearly for it.
            side = np.where(np.abs(r_left - r_right) < 0.4 * gap, np.array(default), (r_right < r_left).astype(float))
            k = np.where(side > 0, k_right, k_left)
            a = np.column_stack([np.ones_like(xs), k, side])
            if side.min() == side.max():
                a = a[:, :2]
            sol, *_ = np.linalg.lstsq(a, xs - (0 if a.shape[1] == 3 else side * gap), rcond=None)
            phase, pitch = float(sol[0]), float(sol[1])
            if a.shape[1] == 3:
                gap = float(sol[2])
            if not (0.6 * cell_pitch <= pitch <= 1.4 * cell_pitch and 0.6 * dx <= gap <= 1.4 * dx):
                return None
        resid = np.abs(xs - (phase + k * pitch + side * gap))
        if resid.max() > 0.45 * dx:
            return None

        slots: Dict[int, Dict[str, Any]] = {}
        for (x, rows, members), kk, s in zip(columns, k.astype(int), side.astype(int)):
            slot = slots.setdefault(kk, {"cols": {}, "members": []})
            if s in slot["cols"]:
                return None  # two columns on one grid position: not a clean grid
            slot["cols"][s] = rows
            slot["members"].append(members)
        out = []
        for kk in sorted(slots):
            slot = slots[kk]
            pattern = tuple(sorted([r for r in slot["cols"].get(0, [])] + [r + 3 for r in slot["cols"].get(1, [])]))
            out.append({"left_x": phase + kk * pitch, "pattern": pattern,
                        "members": np.concatenate(slot["members"])})
        return out

    def _prefer_right(self, as_left: Pattern, as_right: Pattern) -> bool:
        """Without geometry to go on, read a lone column as the half that
        gives a basic alphabet letter (ں over بھ), then any known pattern."""
        for group in (KNOWN_PATTERNS, self.known_patterns):
            left_ok, right_ok = as_left in group, as_right in group
            if left_ok != right_ok:
                return right_ok
        return False

    def _resolve_single_columns(self, cells: List[Dict[str, Any]], dx: float, cell_pitch: float) -> None:
        """Decides left/right for lone columns from the position of an
        adjacent two-column cell: cells of one word sit exactly one cell pitch
        apart, so the lone column's offset from that grid tells its side."""
        for j, cell in enumerate(cells):
            if "single_x" not in cell:
                continue
            options = {"left": cell["single_x"], "right": cell["single_x"] - dx}
            best = None
            for k, direction in ((j - 1, 1), (j + 1, -1)):
                if not (0 <= k < len(cells)) or "single_x" in cells[k]:
                    continue
                expected = cells[k]["left_x"] + direction * cell_pitch
                resid = {side: abs(x - expected) for side, x in options.items()}
                side = min(resid, key=resid.get)
                margin = abs(resid["left"] - resid["right"])
                if resid[side] <= 0.4 * dx and margin >= 0.3 * dx and (best is None or margin > best[1]):
                    best = (side, margin)
            if best is None:
                continue
            pattern = cell["as_left"] if best[0] == "left" else cell["as_right"]
            if pattern in self.known_patterns:
                cell["pattern"] = pattern
                cell["left_x"] = options[best[0]]

    @staticmethod
    def _cell_pitch(per_line: List[List[Dict[str, Any]]], dx: float) -> float:
        advances = [b["left_x"] - a["left_x"] for cells in per_line for a, b in zip(cells, cells[1:])]
        typical = [a for a in advances if 1.8 * dx <= a <= 3.2 * dx]
        return float(np.median(typical)) if typical else 2.45 * dx

    def _column_pitch(self, pts: np.ndarray, lines: List[Dict[str, Any]], d: float) -> float:
        gaps: List[float] = []
        for line in lines:
            xs = pts[line["idx"], 0]
            centers = sorted(float(np.mean(xs[g])) for g in self._cluster_1d(xs, 0.45 * d))
            gaps.extend(np.diff(centers))
        core = [g for g in gaps if 0.6 * d <= g <= 1.35 * d]
        return float(np.median(core)) if core else d

    @staticmethod
    def _recover_faint_dots(cells: List[Dict[str, Any]], line: Dict[str, Any], response: np.ndarray,
                            d: float, dx: float, min_strength: float) -> None:
        """Second look at empty dot positions of two-column cells.

        Once the cell grid is known, a faint dot (shallow embossing, glare)
        that missed the global cut-off can be accepted at an exact expected
        position with a lower bar, without letting random texture in elsewhere.
        """
        h, w = response.shape[:2]
        r = max(1, int(round(0.25 * d)))
        for cell in cells:
            pattern = set(cell["pattern"])
            has_left = any(p <= 3 for p in pattern)
            has_right = any(p >= 4 for p in pattern)
            if not (has_left and has_right):
                continue
            for col, x in ((0, cell["left_x"]), (1, cell["left_x"] + dx)):
                for row in range(3):
                    dot = row + 1 + 3 * col
                    if dot in pattern:
                        continue
                    y = line["top"] + row * line["dy"] + line["slope"] * x
                    xi, yi = int(round(x)), int(round(y))
                    if not (r <= xi < w - r and r <= yi < h - r):
                        continue
                    if float(response[yi - r:yi + r + 1, xi - r:xi + r + 1].max()) >= min_strength:
                        pattern.add(dot)
            cell["pattern"] = tuple(sorted(pattern))

    def layout(self, points: np.ndarray, d: Optional[float] = None,
               response: Optional[np.ndarray] = None, faint_ratio: float = 0.3) -> List[List[Dict[str, Any]]]:
        """Turns dot peaks into lines of cells, each line ordered left to right.

        Each cell: bbox (x, y, w, h), dots [(x, y)], pattern, line, space_before.
        With ``response`` given, empty positions inside two-column cells get a
        second look for faint dots (see _recover_faint_dots).
        """
        if len(points) == 0:
            return []
        d = d or self.estimate_pitch(points)
        lines = self._build_lines(points, d)
        dx = self._column_pitch(points, lines, d)

        per_line = [self._line_cells(points, line, d, dx) for line in lines]
        cell_pitch = self._cell_pitch(per_line, dx)
        per_line = [self._regrid_line(cells, dx, cell_pitch) or cells for cells in per_line]
        if response is not None and len(points) >= 10:
            min_strength = faint_ratio * float(np.median(points[:, 2]))
            for line, cells in zip(lines, per_line):
                self._recover_faint_dots(cells, line, response, d, dx, min_strength)
        cell_pitch = self._cell_pitch(per_line, dx)
        for cells in per_line:
            self._resolve_single_columns(cells, dx, cell_pitch)

        out: List[List[Dict[str, Any]]] = []
        for line_no, (line, cells) in enumerate(zip(lines, per_line)):
            row_cells = []
            prev_x = None
            for cell in cells:
                members = cell["members"]
                # line["top"] is in deskewed coordinates; shift back at this x.
                top = line["top"] + line["slope"] * cell["left_x"] - 0.6 * d
                x0 = cell["left_x"] - 0.6 * d
                row_cells.append({
                    "bbox": (int(round(x0)), int(round(top)), int(round(dx + 1.2 * d)), int(round(2 * line["dy"] + 1.2 * d))),
                    "dots": [(float(points[m, 0]), float(points[m, 1])) for m in members],
                    "pattern": cell["pattern"],
                    "line": line_no,
                    "space_before": prev_x is not None and cell["left_x"] - prev_x > 1.5 * cell_pitch,
                })
                prev_x = cell["left_x"]
            out.append(row_cells)
        return out

    # ------------------------------------------------- backwards compatibility
    def decode_cell_pattern(self, cell: Dict[str, Any]) -> Pattern:
        return tuple(cell.get("pattern", ()))
