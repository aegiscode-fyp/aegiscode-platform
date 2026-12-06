// Background for the hero: rows of "code" that has already been redacted, the same bars the
// demo shows after the Strip step. Deterministic, so server and client render the same thing.

const ROWS = 30;

/** Small seeded pseudo-random generator (mulberry32). */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Row = { indent: number; bars: number[] };

function buildRows(): Row[] {
  const next = random(20261206);
  const rows: Row[] = [];
  let indent = 0;
  for (let i = 0; i < ROWS; i++) {
    // Code-like shape: blocks open and close, some lines are empty.
    if (next() < 0.12) {
      rows.push({ indent, bars: [] });
      continue;
    }
    const step = next();
    if (step < 0.25 && indent < 3) indent += 1;
    else if (step > 0.8 && indent > 0) indent -= 1;
    const count = 1 + Math.floor(next() * 4);
    rows.push({ indent, bars: Array.from({ length: count }, () => 3 + Math.floor(next() * 11)) });
  }
  return rows;
}

const BAR_ROWS = buildRows();

export function RedactedBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden [mask-image:radial-gradient(ellipse_75%_70%_at_85%_20%,black,transparent_75%)]"
    >
      <div className="absolute top-10 right-0 w-[min(760px,90%)] space-y-[14px] pr-6">
        {BAR_ROWS.map((row, index) => (
          <div key={index} className="flex h-3 items-center gap-2" style={{ paddingLeft: `${row.indent * 2.5}rem` }}>
            <span className="w-6 shrink-0 text-right text-[10px] leading-none text-foreground/10 tabular-nums">
              {index + 1}
            </span>
            {row.bars.map((width, b) => (
              <span key={b} className="h-2.5 rounded-[3px] bg-foreground/[0.07]" style={{ width: `${width}ch` }} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
