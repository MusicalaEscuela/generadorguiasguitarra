"use strict";

const pitchNames = [
  ["Do", "C"], ["Do♯ / Re♭", "C♯ / D♭"], ["Re", "D"], ["Mi♭ / Re♯", "E♭ / D♯"],
  ["Mi", "E"], ["Fa", "F"], ["Fa♯ / Sol♭", "F♯ / G♭"], ["Sol", "G"],
  ["La♭ / Sol♯", "A♭ / G♯"], ["La", "A"], ["Si♭ / La♯", "B♭ / A♯"], ["Si", "B"],
];

const qualities = {
  maj: ["mayor", "", "Básicos"],
  min: ["menor", "m", "Básicos"],
  dom7: ["séptima dominante", "7", "Séptimas"],
  maj7: ["séptima mayor", "maj7", "Séptimas"],
  min7: ["menor con séptima", "m7", "Séptimas"],
  sus2: ["suspendido de segunda", "sus2", "Suspendidos"],
  sus4: ["suspendido de cuarta", "sus4", "Suspendidos"],
  dom7sus4: ["séptima suspendida", "7sus4", "Suspendidos"],
  dim: ["disminuido", "dim", "Disminuidos y aumentados"],
  aug: ["aumentado", "aug", "Disminuidos y aumentados"],
  sixth: ["sexta", "6", "Sextas y extensiones"],
  min6: ["menor con sexta", "m6", "Sextas y extensiones"],
  add9: ["novena añadida", "add9", "Sextas y extensiones"],
  ninth: ["novena dominante", "9", "Sextas y extensiones"],
};

// De la sexta a la primera cuerda. x = apagada. Los dedos 1–4 van del índice al meñique.
const openShapes = [
  [4, "min", "022000", "023000"], [4, "maj", "022100", "023100"],
  [9, "min", "x02210", "002310"], [9, "maj", "x02220", "001230"],
  [2, "min", "xx0231", "000231"], [2, "maj", "xx0232", "000132"],
  [0, "maj", "x32010", "032010"], [7, "maj", "320003", "210003"],
  [7, "maj", "320033", "210034"], [11, "dom7", "x21202", "021304"],
  [0, "maj7", "x32000", "032000"], [7, "dom7", "320001", "320001"],
  [2, "dom7", "xx0212", "000213"], [0, "add9", "x32033", "021034"],
  [2, "sus2", "xx0230", "000130"], [2, "sus4", "xx0233", "000134"],
];

// Formas transportables con la tónica en la sexta cuerda (E) o quinta (A).
const movableShapes = [
  [4, "maj", "022100", "134211"], [9, "maj", "x0222x", "013330"],
  [4, "min", "022000", "134111"], [9, "min", "x02210", "013421"],
  [4, "dom7", "020100", "131211"], [9, "dom7", "x02020", "013141"],
  [4, "maj7", "02110x", "143210"], [9, "maj7", "x02120", "013241"],
  [4, "min7", "020000", "131111"], [9, "min7", "x02010", "013121"],
  [9, "sus2", "x02200", "013411"], [4, "sus4", "022200", "133311"],
  [9, "sus4", "x02230", "012341"], [4, "dom7sus4", "020200", "131411"],
  [4, "dim", "0120xx", "124100"], [9, "dim", "x0121x", "012430"],
  [9, "aug", "x03221", "014332"], [4, "aug", "03211x", "143220"],
  [4, "sixth", "02x120", "130241"], [9, "sixth", "x02222", "013333"],
  [4, "min6", "02x02x", "130140"], [9, "min6", "x04210", "014321"],
  [9, "add9", "x02420", "012421"], [4, "add9", "02410x", "134210"],
  [9, "ninth", "x02423", "012423"],
];
const chordFamilies = [...new Set(Object.values(qualities).map((quality) => quality[2]))];
const CATALOG = [];
const chordById = new Map();

function addShape(root, quality, shape, fingering, shift, position) {
  const frets = Array.from(shape, (value) => value === "x" ? -1 : Number(value) + shift);
  const fingers = Array.from(fingering, (finger, index) => frets[index] > 0 ? Number(finger) : 0);
  const id = [root, quality, frets.join(",")].join(":");
  if (chordById.has(id)) return;
  const [title, suffix, family] = qualities[quality];
  const [names, symbols] = pitchNames[root].map((value) => value.split(" / "));
  const firstFret = Math.min(...frets.filter((fret) => fret > 0));
  const symbol = symbols[0] + suffix;
  const name = names[0] + " " + title;
  const label = name + " (" + symbol + ")";
  const aliases = symbols.map((note) => note + suffix);
  const search = [...names.map((note) => note + " " + title), ...aliases].join(" ");
  const chord = { id, root, quality, name, label, symbol, family, search, aliases, frets, fingers, firstFret, position };
  CATALOG.push(chord);
  chordById.set(id, chord);
}

for (const [root, quality, shape, fingers] of openShapes) {
  const alternate = CATALOG.some((chord) => chord.root === root && chord.quality === quality);
  addShape(root, quality, shape, fingers, 0, alternate ? "Abierta · variante" : "Abierta");
}
for (const [anchor, quality, shape, fingers] of movableShapes) {
  for (let shift = 1; shift <= 12; shift++) {
    const root = (anchor + shift) % 12;
    addShape(root, quality, shape, fingers, shift, "Traste " + shift + " · forma " + (anchor === 4 ? "Mi" : "La"));
  }
}

// Los borradores anteriores guardaban el nombre del JPG. Se conserva el acorde
// seleccionado y la segunda posición de Sol mayor mediante su ID de digitación.
function chordFromLegacyFile(file) {
  if (chordById.has(file)) return file;
  const match = /^Acorde de (.+?) en Guitarra( 2)?\.jpg$/u.exec(file);
  if (!match) return null;
  const name = match[1].replace(" sostenido", "♯").replace(" bemol", "♭");
  const quality = name.includes("con séptima") ? "dom7" : name.endsWith("menor") ? "min" : "maj";
  const note = name.split(" ")[0];
  const root = pitchNames.findIndex(([names]) => names.split(" / ").includes(note));
  const positions = CATALOG.filter((chord) => chord.root === root && chord.quality === quality);
  return positions[match[2] ? 1 : 0]?.id || null;
}

function chordDiagram(chord) {
  const ns = "http://www.w3.org/2000/svg";
  function shape(tag, attributes, text = "") {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    node.textContent = text;
    return node;
  }
  const diagram = shape("svg", {
    viewBox: "0 0 112 128", class: "chord-diagram", role: "img",
    "aria-label": chord.label + ", " + chord.position + ". De sexta a primera: " +
      chord.frets.map((fret) => fret < 0 ? "apagada" : fret === 0 ? "al aire" : "traste " + fret).join(", "),
  });
  const x = (string) => 25 + string * 15;
  const y = (fret) => 26 + fret * 19;
  const highest = Math.max(...chord.frets);
  const start = chord.frets.includes(0) && highest <= 5 ? 1 : chord.firstFret;
  const rows = Math.max(4, highest - start + 1);
  diagram.setAttribute("viewBox", "0 0 112 " + (rows === 5 ? 146 : 128));

  for (let row = 0; row <= rows; row++) {
    diagram.append(shape("line", { x1: x(0), x2: x(5), y1: y(row), y2: y(row), class: row === 0 && start === 1 ? "chord-nut" : "chord-gridline" }));
  }
  for (let string = 0; string < 6; string++) {
    diagram.append(shape("line", { x1: x(string), x2: x(string), y1: y(0), y2: y(rows), class: "chord-gridline" }));
    const fret = chord.frets[string];
    if (fret <= 0) {
      diagram.append(shape("text", { x: x(string), y: 18, class: "chord-marker" }, fret === 0 ? "○" : "×"));
    }
    diagram.append(shape("text", { x: x(string), y: y(rows) + 15, class: "chord-string" }, "EADGBe"[string]));
  }
  if (start > 1) diagram.append(shape("text", { x: 10, y: 39, class: "chord-fret" }, start));

  const groups = new Map();
  chord.frets.forEach((fret, string) => {
    if (fret < 1) return;
    const key = fret + ":" + chord.fingers[string];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(string);
  });
  for (const [key, strings] of groups) {
    if (strings.length < 2) continue;
    const fret = Number(key.split(":")[0]);
    const center = y(fret - start) + 9.5;
    diagram.append(shape("line", { x1: x(strings[0]), x2: x(strings.at(-1)), y1: center, y2: center, class: "chord-barre" }));
  }
  chord.frets.forEach((fret, string) => {
    if (fret < 1) return;
    const center = y(fret - start) + 9.5;
    diagram.append(shape("circle", { cx: x(string), cy: center, r: 6.4, class: "chord-dot" }));
    diagram.append(shape("text", { x: x(string), y: center + 2.8, class: "chord-finger" }, chord.fingers[string]));
  });
  return diagram;
}
