// Decides what to tell someone who is aiming the camera, from a quick look at
// one frame. Pure logic, so it can be tested without a camera.

/** probe -> {hint, good}; hint is a "say.cam.*" key. */
export function framing(p) {
    if (p.light < 45) return { hint: "say.cam.dark", good: false };
    if (p.dots < 8 || !p.cells) return { hint: "say.cam.none", good: false };
    const readable = p.quality > 0.15 && p.cells >= 3;
    const px = p.pitch * 1200;                       // dot spacing at the reader's working size
    if (px < 7.5) return { hint: "say.cam.closer", good: false };
    if (px > 60) return { hint: "say.cam.farther", good: false };
    const [x0, y0, x1, y1] = p.box || [0.1, 0.1, 0.9, 0.9], m = 0.035;
    const cut = { left: x0 < m, right: x1 > 1 - m, up: y0 < m, down: y1 > 1 - m };
    const sides = Object.keys(cut).filter((k) => cut[k]);
    if ((cut.left && cut.right) || (cut.up && cut.down) || sides.length > 2) return { hint: "say.cam.farther", good: false, usable: readable };
    if (sides.length) return { hint: "say.cam." + sides[0], good: false, usable: readable };
    if (!readable) return { hint: "say.cam.unclear", good: false };
    // Real pages score 0.25-1.05 here and pictures without Braille below 0. A
    // faint page is still taken, only after holding still a little longer.
    return { hint: "say.cam.hold", good: p.quality > 0.55, usable: true };
}

/** Remembers recent looks: speaks only when useful, shoots only when steady. */
export class Coach {
    constructor() { this.last = ""; this.at = -1e9; this.prev = null; this.steady = 0; this.sharp = 0; this.usable = 0; }
    /** -> {say, hint, shoot} for a look at time `now` (ms). */
    look(p, now) {
        const f = framing(p);
        const box = p.box || [0, 0, 0, 0];
        const still = this.prev && box.every((v, i) => Math.abs(v - this.prev[i]) < 0.035);
        this.prev = box;
        this.sharp = Math.max(this.sharp * 0.97, p.sharp);
        const crisp = p.sharp > 0.55 * this.sharp;
        this.steady = f.good && still && crisp ? this.steady + 1 : 0;
        // A page larger than the view is still worth reading once held steady for longer.
        this.usable = f.usable && still && crisp ? this.usable + 1 : 0;
        const shoot = this.steady >= 2 || this.usable >= 5;
        const changed = f.hint !== this.last, wait = changed ? 1600 : f.hint === "say.cam.hold" ? 6000 : 4500;
        const speak = !shoot && now - this.at >= wait;
        if (speak) { this.last = f.hint; this.at = now; }
        return { hint: f.hint, good: f.good, say: speak ? f.hint : null, shoot };
    }
    reset() { this.steady = this.usable = 0; this.prev = null; }
}

/** Flash cards: names a card once two looks in a row agree on it. */
export class CardCoach {
    constructor() { this.key = ""; this.told = ""; this.toldAt = -1e9; this.missing = 0; this.at = 0; }
    /** {light, card} -> {read: card or null, hint, say} */
    look(p, now) {
        const key = p.card ? p.card.cells.map((c) => c.pattern.join("")).join("+") : "", twice = key && key === this.key;
        this.key = key;
        this.missing = key ? 0 : this.missing + 1;
        if (this.missing > 4) this.told = "";            // card taken away: the same one may be shown again
        if (twice) {
            if (key === this.told && now - this.toldAt < 12000) return { hint: null, say: null, read: null };
            this.told = key; this.toldAt = this.at = now;
            return { hint: null, say: null, read: p.card };
        }
        const hint = p.light < 45 ? "say.cam.dark" : key ? null : "say.cam.cardstart";
        const say = hint && now - this.at > (p.light < 45 ? 3000 : 10000) ? hint : null;
        if (say) this.at = now;
        return { hint, say, read: null };
    }
}
