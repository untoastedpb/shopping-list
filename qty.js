// Amounts on the shopping-list page: read "1 1/2 cups chicken broth", scale it, and add up the same
// ingredient across lines and recipes ("3 cups chicken broth" needed by Taco Soup and Rice).
// Plain functions, no page access, so the same file runs in the browser and in the tests (node).
(function (root) {
  "use strict";

  // ---- units ---------------------------------------------------------------------------------
  // Volume is counted in teaspoons, weight in ounces; anything else is a count ("3 cloves", "2 cans").
  const VOLUME = [
    [/^(?:tsps?|teaspoons?)\.?$/, 1, "tsp"],
    [/^(?:tbsps?|tbs|tbl|tablespoons?)\.?$/, 3, "tbsp"],
    [/^cups?\.?$/, 48, "cup"],
    [/^(?:fl\.?\s*oz|fluid\s+ounces?)\.?$/, 6, "fl oz"],
    [/^(?:ml|millilit(?:er|re)s?)\.?$/, 1 / 4.92892159375, "ml"],
    [/^(?:l|lit(?:er|re)s?)\.?$/, 1000 / 4.92892159375, "l"],
    [/^(?:pints?|pts?)\.?$/, 96, "pint"],
    [/^(?:quarts?|qts?)\.?$/, 192, "quart"],
    [/^(?:gallons?|gal)\.?$/, 768, "gallon"],
  ];
  const WEIGHT = [
    [/^(?:oz|ounces?)\.?$/, 1, "oz"],
    [/^(?:lbs?|pounds?)\.?$/, 16, "lb"],
    [/^(?:g|grams?|gr)\.?$/, 1 / 28.349523125, "g"],
    [/^(?:kg|kilograms?)\.?$/, 1000 / 28.349523125, "kg"],
  ];
  const COUNT = ["clove", "slice", "can", "package", "packet", "jar", "bottle", "stick", "bunch", "head",
    "sprig", "piece", "pinch", "dash", "handful", "block", "bag", "box", "container", "envelope", "loaf",
    "sheet", "stalk", "rib", "fillet", "scoop", "splash", "drop", "shot", "strip", "cube", "wedge", "tube", "carton", "inch"];
  const COUNT_RE = new RegExp("^(?:" + COUNT.join("|") + "|pkgs?|leaves|loaves|boxes|bunches|pinches|dashes)$", "i");
  const PLURAL = { box: "boxes", bunch: "bunches", pinch: "pinches", dash: "dashes", inch: "inches", loaf: "loaves", leaf: "leaves" };
  const singular = (w) => {
    w = w.toLowerCase().replace(/\.$/, "");
    if (/^pkgs?$/.test(w)) return "package";
    if (w === "leaves") return "leaf";
    if (w === "loaves") return "loaf";
    if (/(?:box|bunch|pinch|dash|inch)es$/.test(w)) return w.slice(0, -2);
    return w.replace(/s$/, "");
  };
  const plural = (u, n) => (n > 1 ? PLURAL[u] || u + "s" : u);

  function unitOf(word) {
    if (!word) return null;
    // one letter: capital T is tablespoon, small t teaspoon, c cup, g gram, l liter; others are not units
    if (/^T\.?$/.test(word)) return { kind: "vol", f: 3, name: "tbsp" };
    if (/^t\.?$/.test(word)) return { kind: "vol", f: 1, name: "tsp" };
    if (/^c\.?$/i.test(word)) return { kind: "vol", f: 48, name: "cup" };
    if (/^[a-z]\.?$/i.test(word) && !/^[gl]\.?$/i.test(word)) return null;
    word = word.toLowerCase();
    for (const [re, f, name] of VOLUME) if (re.test(word)) return { kind: "vol", f, name };
    for (const [re, f, name] of WEIGHT) if (re.test(word)) return { kind: "wt", f, name };
    if (COUNT_RE.test(word) || COUNT.includes(singular(word))) return { kind: "count", f: 1, name: singular(word) };
    return null;
  }

  // ---- numbers -------------------------------------------------------------------------------
  const N = String.raw`(?:\d+\s+(?:and\s+)?\d+/\d+|\d+/\d+|\d*\.\d+|\d+)`;
  function num(s) {
    s = s.trim();
    let m = s.match(/^(\d+)\s+(?:and\s+)?(\d+)\/(\d+)$/);
    if (m) return +m[1] + m[2] / m[3];
    m = s.match(/^(\d+)\/(\d+)$/);
    if (m) return m[2] > 0 ? m[1] / m[2] : NaN;
    return parseFloat(s);
  }

  // "1 1/2" etc. for kitchen amounts; null when the number has no friendly fraction.
  // dens: the fractions a measure is sold or measured in (cups: thirds and quarters; tbsp: halves)
  const DENS = { cup: [1, 2, 4, 3], tbsp: [1, 2], tsp: [1, 2, 4, 8], lb: [1, 2, 4], oz: [1, 2, 4], any: [1, 2, 4, 3, 8] };
  function nice(x, dens = DENS.any) {
    if (!(x > 0)) return null;
    if (typeof dens === "number") dens = DENS.any.filter((d) => d <= dens);
    for (const d of dens) {
      const n = Math.round(x * d);
      if (n > 0 && Math.abs(n / d - x) <= 0.015 * Math.max(x, 0.25)) {
        const whole = Math.floor(n / d), rest = n % d;
        if (!rest) return String(whole);
        const g = gcd(rest, d), frac = rest / g + "/" + d / g;
        return whole ? whole + " " + frac : frac;
      }
    }
    return null;
  }
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  // Always gives something: a fraction when one fits, else a short decimal.
  function show(x) {
    return nice(x) || (x >= 10 ? String(Math.round(x)) : String(+x.toFixed(x < 1 ? 2 : 1)));
  }

  // a package size the way labels print it: "14.5 oz", not "14 1/2 oz"
  const label = (x) => String(+x.toFixed(2));

  // ---- reading one line ----------------------------------------------------------------------
  const NUMS = new RegExp(String.raw`^(?:optional\s+)?(${N})(?:\s*(?:-|–|to|or)\s*(${N}))?(?![\d/])`, "i");
  const SIZE_AT = new RegExp(String.raw`^\s*\(\s*(${N})\s*[- ]?\s*((?:fl\.?\s*)?oz|ounces?|lbs?|pounds?|g|grams?|ml|l)\.?\s*(?:each)?\s*\)`, "i");
  const WORD = /^\s*((?:fl\.?\s*oz|fluid\s+ounces?)|[A-Za-z]+\.?)(?![A-Za-z])/;
  const ALT = new RegExp(String.raw`^(?:\s*/\s*${N}\s*(?:us\s+)?[a-z]+\.?(?![a-z]))+`, "i");  // "1 lb / 500g chicken"
  const BOX = /^\s*(cans?|box(?:es)?|jars?|packages?|pkgs?|bags?|bottles?|containers?|blocks?|cartons?|tubs?)\b/i;  // "8 ounce can"

  // {lo, hi, unit:{kind,f,name}|null, size:"15 oz"|null, rest, line}; lo null when there is no amount.
  function parse(line) {
    const text = String(line).trim();
    const m = text.match(NUMS);
    if (!m) return { lo: null, hi: null, unit: null, size: null, rest: text.replace(/^optional\s+/i, ""), line: text };
    const lo = num(m[1]), hi = m[2] ? num(m[2]) : lo;
    let rest = text.slice(m[0].length), unit = null, size = null, sizeOz = null;
    const sizeBefore = rest.match(SIZE_AT);                     // "2 (15 oz) cans"
    const afterSize = sizeBefore ? rest.slice(sizeBefore[0].length) : rest;
    const w = afterSize.match(WORD);
    if (w && (unit = unitOf(w[1]))) {
      rest = afterSize.slice(w[0].length);
      let sz = sizeBefore;
      if (unit.kind === "count" && !sz && (sz = rest.match(SIZE_AT))) rest = rest.slice(sz[0].length);   // "1 jar (24 oz)"
      if (unit.kind === "count" && sz) {
        const su = unitOf(sz[2].replace(/\s+/g, " "));
        size = label(num(sz[1])) + " " + (su?.name || sz[2]);
        if (su && su.kind === "wt") sizeOz = num(sz[1]) * su.f;   // "(8 oz) package" can join a weight total
      }
      else if (sizeBefore) rest = sizeBefore[0] + rest;           // not a can size: keep the text
      if (unit.kind !== "count") rest = rest.replace(ALT, "");
      // "1 (8 oz)" never reaches here; "8 ounce can tomato sauce" = one 8 oz can
      const box = unit.kind === "wt" && !m[2] && rest.match(BOX);
      if (box) {
        size = label(lo) + " " + unit.name; sizeOz = lo * unit.f;
        unit = { kind: "count", f: 1, name: singular(box[1]) };
        rest = rest.slice(box[0].length);
        rest = rest.replace(/^\s*of\s+/i, "");
        return { lo: 1, hi: 1, unit, size, sizeOz, rest: rest.trim(), line: text };
      }
    }
    rest = rest.replace(/^\s*of\s+/i, "").trim();
    // "1 garlic clove" = 1 clove of garlic
    if (!unit) {
      const tail = rest.match(/^([^,(]*?)\s+(cloves?)\b(.*)$/i);
      if (tail) { unit = { kind: "count", f: 1, name: "clove" }; rest = (tail[1] + tail[3]).trim(); }
    }
    if (!(lo > 0)) return { lo: null, hi: null, unit: null, size: null, rest: text, line: text };
    return { lo, hi: hi > lo ? hi : lo, unit, size, sizeOz, rest, line: text };
  }

  // ---- what an ingredient is called (so the same thing from two recipes lands on one line) --------
  const PREP = /\b(?:chopped|diced|minced|sliced|shredded|grated|crumbled|cubed|melted|softened|freshly|fresh|finely|roughly|thinly|coarsely|packed|lightly|firmly|loosely|extra[- ]large|large|medium|small|peeled|seeded|drained|rinsed|halved|quartered|beaten|divided|optional|to taste|as needed|at room temperature|room temperature|cold|warm|hot|pressed|trimmed|pitted|zested|juiced|cut)\b/gi;
  // keepCase: for showing ("Gruyere cheese"); without it, for matching
  function clean(rest, keepCase) {
    let s = (keepCase ? rest : rest.toLowerCase()).replace(/[*†]/g, "");
    for (let i = 0; i < 3; i++) s = s.replace(/\([^()]*\)/g, " ");
    s = s.replace(/[()]/g, " ");
    s = s.split(/,|\s+-\s+|\s+for\s+|\s+plus\s+|\s+such as\s+|\s+if\s+/)[0].replace(/\s*\/\s*/g, "/");
    s = s.replace(/^(?:optional\s+)?(?:of\s+)?(?:(?:can|jar|package|block|bag|box)\s+(?:of\s+)?)?/i, "").replace(PREP, " ").replace(/\s+/g, " ").replace(/^(?:and|of)\s+|\s+(?:and|or|of)$/gi, "").trim();
    return s;
  }
  function stem(w) {
    if (/(?:ss|us|is)$/.test(w) || w.length < 4) return w;
    if (/ies$/.test(w)) return w.slice(0, -3) + "y";
    if (/(?:oes|ches|shes|xes)$/.test(w)) return w.slice(0, -2);
    if (/ves$/.test(w)) return w.slice(0, -3) + "f";
    return w.replace(/s$/, "");
  }
  function keyOf(name) {
    let k = name.replace(/\bsalt (?:and|&) (?:\w+ )*pepper\b/, "salt and pepper");
    k = k.replace(/^(?:ground |cracked )*(?:black )?pepper$/, "black pepper").replace(/^cooking\/kosher salt$/, "kosher salt");
    k = k.replace(/\b(?:all[- ]purpose|ap) flour\b/, "flour").replace(/\b(?:granulated|white|granulated white|cane) sugar\b/, "sugar");
    k = k.replace(/\b(?:large )?eggs?\b/, "egg").replace(/\bextra[- ]virgin olive oil\b/, "olive oil");
    const w = k.split(" ");
    w[w.length - 1] = stem(w[w.length - 1]);
    return w.join(" ");
  }

  // ---- seasonings ----------------------------------------------------------------------------
  const SPICE = new RegExp([
    String.raw`\bsalt\b(?!\s*pork)`, String.raw`\b(?:black|white|ground|cracked|cayenne|lemon)\s+pepper\b`, String.raw`^pepper$`,
    String.raw`\bpeppercorns?\b`, String.raw`\b(?:smoked\s+)?paprika\b`, String.raw`\bcumin\b`, String.raw`\bchil[il]?[ie]?\s+powder\b`,
    String.raw`\bcayenne\b`, String.raw`\bcinnamon\b(?!\s+(?:rolls?|bread|chips?|toast))`, String.raw`\bnutmeg\b`, String.raw`\ballspice\b`,
    String.raw`\b(?:ground|whole)\s+cloves?\b`, String.raw`\bturmeric\b`, String.raw`\bcurry\s+powder\b`, String.raw`\bgaram\s+masala\b`,
    String.raw`\b(?:red\s+)?(?:pepper|chil[il]?[ie]?)\s+flakes\b`, String.raw`\bcrushed\s+red\s+pepper\b`, String.raw`\bgarlic\s+(?:powder|salt)\b`,
    String.raw`\bonion\s+(?:powder|salt)\b`, String.raw`\bseasoning\b`, String.raw`\bseasoned\s+salt\b`, String.raw`\bold\s+bay\b`,
    String.raw`\beverything\s+bagel\b`, String.raw`\b(?:dry|ground)\s+mustard\b`, String.raw`\bmustard\s+powder\b`,
    String.raw`\bground\s+(?:ginger|coriander|cardamom|cloves?)\b`, String.raw`\bginger\s+powder\b`, String.raw`\bfive[- ]spice\b`,
    String.raw`\bcelery\s+(?:salt|seeds?)\b`, String.raw`\bcardamom\b`, String.raw`\bcoriander\s+seeds?\b`, String.raw`\bfennel\s+seeds?\b`,
    String.raw`\bchipotle\s+powder\b`, String.raw`\bancho\b.*\bpowder\b`, String.raw`\bbay\s+lea(?:f|ves)\b`, String.raw`\bherbes\b`,
    String.raw`\bza'?atar\b`, String.raw`\bsumac\b`, String.raw`\bcajun\b`, String.raw`\bcreole\b`,
  ].join("|"), "i");
  const HERB = /\b(?:oregano|thyme|rosemary|sage|marjoram|basil|parsley|dill|cilantro|mint|chives|tarragon)\b/i;
  function isSeasoning(line, unit) {
    // only the ingredient itself counts, not "(or 1 tsp dried thyme)"
    let s = String(line).toLowerCase();
    for (let i = 0; i < 3; i++) s = s.replace(/\([^()]*\)/g, " ");
    s = s.split(",")[0];
    if (SPICE.test(s) || SPICE.test(clean(parse(line).rest))) return true;
    return HERB.test(s) && /\b(?:dried|ground)\b/.test(s);       // fresh herbs are produce
  }

  // ---- showing an amount ---------------------------------------------------------------------
  const same = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a));
  const cups = (n, c) => n + (c > 1 ? " cups" : " cup");
  // a volume in teaspoons, in the measures a cook would reach for: "1 1/2 cups", "1/2 cup + 2 tbsp", "2 tbsp + 1 tsp"
  function volume(tsp) {
    if (tsp >= 12) {
      const c = tsp / 48, n = nice(c, DENS.cup);
      if (n) return cups(n, c);
      const whole = Math.floor(c * 4 + 1e-9) / 4, rem = tsp - whole * 48;
      if (whole >= 1 / 4 && rem < 12) {
        const head = cups(nice(whole, DENS.cup), whole);
        if (nice(rem / 3, DENS.tbsp)) return head + " + " + nice(rem / 3, DENS.tbsp) + " tbsp";
        if (rem > 3 && nice(rem % 3, DENS.tsp)) return head + " + " + Math.floor(rem / 3) + " tbsp + " + nice(rem % 3, DENS.tsp) + " tsp";
        if (nice(rem, DENS.tsp)) return head + " + " + nice(rem, DENS.tsp) + " tsp";
      }
      if (tsp >= 48) return cups(show(c), c);
    }
    if (tsp >= 3) {
      const n = nice(tsp / 3, DENS.tbsp);
      if (n) return n + " tbsp";
      const whole = Math.floor(tsp / 3 + 1e-9), rem = tsp - whole * 3;
      if (nice(rem, DENS.tsp)) return whole + " tbsp + " + nice(rem, DENS.tsp) + " tsp";
    }
    return (nice(tsp, DENS.tsp) || show(tsp)) + " tsp";
  }
  // a weight in ounces; unitName is how the recipe wrote it (grams stay grams)
  function weight(oz, unitName) {
    const g = oz * 28.349523125;
    if (unitName === "g" || unitName === "kg") return g >= 999.5 ? show(g / 1000) + " kg" : Math.round(g) + " g";
    if (oz >= 16 || unitName === "lb") {
      const lb = oz / 16, n = nice(lb, DENS.lb);
      if (n) return n + " lb";
      if (lb >= 1) { const w = Math.floor(lb + 1e-9); return w + " lb " + (nice(oz - w * 16, DENS.oz) || show(oz - w * 16)) + " oz"; }
    }
    return (nice(oz, DENS.oz) || show(oz)) + " oz";
  }
  // a range in one unit when it fits ("6–10 tbsp", "1 1/2–2 cups", "1–1 1/2 lb"), else "a to b"
  function range(lo, hi, steps, whole) {
    for (const [f, one, many, dens, min] of steps) {
      if (lo < min) continue;
      const a = nice(lo / f, dens), b = nice(hi / f, dens);
      if (a && b) return (a === b ? a : a + "–" + b) + " " + (hi / f > 1 ? many : one);
    }
    return whole(lo) + " to " + whole(hi);
  }
  const VOL_STEPS = [[48, "cup", "cups", DENS.cup, 12], [3, "tbsp", "tbsp", DENS.tbsp, 3], [1, "tsp", "tsp", DENS.tsp, 0]];
  const WT_STEPS = [[16, "lb", "lb", DENS.lb, 16], [1, "oz", "oz", DENS.oz, 0]];
  // amount of one family {kind, lo, hi, unit, size}: lo/hi already in tsp, oz, or a count
  function amount(a) {
    const one = same(a.lo, a.hi);
    if (a.kind === "vol") {
      if (a.unit === "ml") { const ml = (t) => Math.round(t * 4.92892159375); return (one ? "" : ml(a.lo) + "–") + ml(a.hi) + " ml"; }
      return one ? volume(a.hi) : range(a.lo, a.hi, VOL_STEPS.filter((s) => s[0] === 48 || (s[0] === 3 && a.hi <= 48) || a.hi < 12), volume);
    }
    if (a.kind === "wt") {
      if (one) return weight(a.hi, a.unit);
      if (a.unit === "g" || a.unit === "kg") return Math.round(a.lo * 28.349523125) + "–" + weight(a.hi, "g");
      return range(a.lo, a.hi, a.unit === "lb" || a.lo >= 16 ? WT_STEPS : WT_STEPS.slice(1), (o) => weight(o, a.unit));
    }
    const n = one ? show(a.hi) : show(a.lo) + "–" + show(a.hi);
    const size = a.size ? " (" + a.size + ")" : "";
    return a.unit ? n + size + " " + plural(a.unit, a.hi) : n;
  }

  // ---- scaling one line ----------------------------------------------------------------------
  function family(p, x) {
    if (p.lo == null) return null;
    const u = p.unit;
    if (!u) return { kind: "count", unit: null, size: null, lo: p.lo * x, hi: p.hi * x };
    if (u.kind === "count") return { kind: "count", unit: u.name, size: p.size, sizeOz: p.sizeOz, lo: p.lo * x, hi: p.hi * x };
    // "2 oz rum" is fluid ounces: count it with the cups and tablespoons
    if (u.kind === "wt" && u.name === "oz" && LIQUID.test(p.rest)) return { kind: "vol", unit: "fl oz", lo: p.lo * 6 * x, hi: p.hi * 6 * x };
    return { kind: u.kind, unit: u.name, lo: p.lo * u.f * x, hi: p.hi * u.f * x };
  }
  const LIQUID = /\b(?:broth|stock|milk|half[- ]and[- ]half|cream(?!\s+cheese)|juice|wine|beer|rum|vodka|tequila|gin|whiske?y|bourbon|liqueur|vermouth|prosecco|champagne|soda|seltzer|tonic|ginger ale|lemonade|syrup|water|vinegar|coffee|tea|triple sec|cointreau|aperol|campari|sake|kahlua)\b/i;

  // the line as written, with its amount multiplied ("1 cup broth" x2 -> "2 cups broth")
  function scaleLine(line, x) {
    if (x === 1) return String(line).trim();
    const p = parse(line);
    const fam = family(p, x);
    if (!fam) return p.line;
    // weights keep the unit the recipe used ("16 oz" stays oz: packages are labeled that way)
    const inUnit = (k, name) => {
      const f = (v) => nice(v / k) || show(v / k);
      return (same(fam.lo, fam.hi) ? "" : f(fam.lo) + "–") + f(fam.hi) + " " + name;
    };
    let amt;
    if (fam.kind === "vol" && fam.unit === "fl oz") amt = inUnit(6, "oz");
    else if (fam.kind === "wt" && p.unit.name !== "g" && p.unit.name !== "kg") amt = inUnit(p.unit.f, p.unit.name);
    else amt = amount(fam);
    return (amt + " " + p.rest).trim();
  }

  // ---- adding up -----------------------------------------------------------------------------
  // most kitchens already have these; they get their own "check the pantry" group
  const PANTRY = /\b(?:oil|cooking spray|nonstick spray|oil spray)\b(?!\s+(?:packed|marinated))/i;
  // entries: [{text, from, x, pantry}] -> [{key, name, total, parts:[{from, x, text}], cat}]
  //   cat: "buy" | "season" | "pantry"
  function combine(entries) {
    const groups = new Map();
    for (const e of entries) {
      const x = e.x || 1, p = parse(e.text);
      const name = clean(p.rest, true) || p.rest;
      const key = keyOf(clean(p.rest) || p.rest.toLowerCase());
      let g = groups.get(key);
      if (!g) groups.set(key, g = { key, name, fams: [], loose: 0, parts: [], pantry: true, season: false });
      const fam = family(p, x);
      if (fam) {
        const same = g.fams.find((f) => f.kind === fam.kind && (fam.kind !== "count" || (f.unit === fam.unit && f.size === fam.size)));
        if (same) {
          same.lo += fam.lo; same.hi += fam.hi;
          if (same.unit !== fam.unit) same.unit = fam.kind === "wt" ? (same.unit === "lb" || fam.unit === "lb" ? "lb" : "oz") : "mixed";
        } else g.fams.push({ ...fam });
      } else g.loose++;
      g.parts.push({ from: e.from || "", x, text: scaleLine(e.text, x) });
      g.pantry = g.pantry && PANTRY.test(name);
      g.season = g.season || isSeasoning(e.text, p.unit);
    }
    return [...groups.values()].map((g) => {
      // "2 lb" + "1 (8 oz) package" -> 2 1/2 lb: a weight total can take packages that state their weight
      const wt = g.fams.find((f) => f.kind === "wt");
      if (wt) {
        for (const f of g.fams.filter((f) => f.kind === "count" && f.sizeOz)) { wt.lo += f.lo * f.sizeOz; wt.hi += f.hi * f.sizeOz; f.gone = true; }
        if (g.fams.some((f) => f.gone) && (wt.unit === "g" || wt.unit === "kg")) wt.unit = "oz";
        g.fams = g.fams.filter((f) => !f.gone);
      }
      const many = g.fams.length > 1;
      let total = g.fams.map((f) => amount(f) + (many && f.kind === "count" && !f.unit ? " whole" : "")).join(" + ");
      if (total && g.loose) total += " + more";
      // "124 eggs", not "124 egg"
      const bare = g.fams.length === 1 && g.fams[0].kind === "count" && !g.fams[0].unit && g.fams[0].hi > 1;
      if (bare && !/s$/.test(g.name)) g.name += /(?:o|ch|sh|x)$/.test(g.name) ? "es" : "s";
      const vol = g.fams.find((f) => f.kind === "vol");
      const floz = vol && vol.unit !== "ml" && vol.hi >= 48 && LIQUID.test(g.name) ? Math.round(vol.hi / 6) : 0;
      return { key: g.key, name: g.name, total, floz, parts: g.parts, cat: g.season ? "season" : g.pantry ? "pantry" : "buy" };
    });
  }

  // one-line text for a combined row
  function rowText(r) {
    return (r.total ? r.total + " " : "") + r.name + (r.floz ? " (" + r.floz + " fl oz)" : "");
  }

  const api = { parse, scaleLine, combine, rowText, isSeasoning, nice, volume, weight, amount, clean, keyOf };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Qty = api;
})(this);
