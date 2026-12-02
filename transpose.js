const Transpose = (() => {
  const SHARP = new Array('C','C#','D','D#','E','F','F#','G','G#','A','A#','B');
  const FLAT  = new Array('C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B');
  const KEY_NAMES = new Array('C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B');
  const IDX = { C:0,'C#':1,Db:1,D:2,'D#':3,Eb:3,E:4,F:5,'F#':6,Gb:6,G:7,'G#':8,Ab:8,A:9,'A#':10,Bb:10,B:11 };
  const CHORD = /^([A-G][#b]?)((?:maj|min|m|M|dim|aug|sus|add|[°øΔ+]|-|\d|[#b](?=\d)|\((?:maj|min|m|dim|aug|sus|add|[#b+\-\d,])+\))*)(?:\/([A-G][#b]?))?$/;

  function note(n, step, useFlat) {
    const list = useFlat ? FLAT : SHARP;
    return list.at((IDX[n] + step + 120) % 12);
  }

  function chord(text, step, useFlat = false) {
    const m = CHORD.exec(text.trim());
    if (!m) return text;
    const root = note(m.at(1), step, useFlat);
    const ext = m.at(2);
    const bass = m.at(3) ? '/' + note(m.at(3), step, useFlat) : '';
    return root + ext + bass;
  }

  function detectKey(chords) {
    const MAJ = new Array(0, 2, 4, 5, 7, 9, 11);
    const MIN = new Array(0, 2, 3, 5, 7, 8, 10);
    const Q_MAJ = new Array(0, 1, 1, 0, 0, 1, 2);
    const Q_MIN = new Array(1, 2, 0, 1, 1, 0, 0);

    const parsed = chords.map(c => CHORD.exec(c.trim())).filter(Boolean).map(m => ({
      root: IDX[m.at(1)],
      minor: /^m(?!aj)/.test(m.at(2)),
      dim: /dim|m7[-b]5|°|ø/.test(m.at(2))
    }));

    if (!parsed.length) return '-';
    let best = { score: -999, name: '-' };

    for (let k = 0; k < 12; k++) {
      for (const minor of new Array(false, true)) {
        const scale = (minor ? MIN : MAJ).map(s => (s + k) % 12);
        let score = 0;

        for (let i = 0; i < parsed.length; i++) {
          const c = parsed.at(i);
          const deg = scale.indexOf(c.root);

          if (deg < 0) {
            score -= 1;
            continue;
          }

          const expectedQ = minor ? Q_MIN.at(deg) : Q_MAJ.at(deg);
          const actualQ = c.dim ? 2 : (c.minor ? 1 : 0);

          if (actualQ === expectedQ) {
            score += 2;
          } else if (minor && deg === 4 && actualQ === 0) {
            score += 2.5;
          } else {
            score += 0.5;
          }

          if (deg === 0 || deg === 3 || deg === 4) score += 1;

          if (i > 0 && deg === 0 && parsed.at(i - 1).root === scale.at(4)) {
            score += 3;
          }
        }

        const first = parsed.at(0);
        if (first.root === k && first.minor === minor) score += 2;

        const last = parsed.at(-1);
        if (last.root === k && last.minor === minor) score += 3.5;

        if (score > best.score) {
          best = { score, name: KEY_NAMES.at(k) + (minor ? 'm' : '') };
        }
      }
    }
    return best.name;
  }

  const isChord = x => CHORD.test(x.trim());
  return { chord, detectKey, isChord, SHARP, FLAT };
})();
