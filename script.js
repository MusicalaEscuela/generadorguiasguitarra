"use strict";

const blockNames = {
  notas: "Notas",
  nota: "Notación numérica",
  tab: "Tablatura",
  cifrado: "Cifrado y letra",
  texto: "Texto explicativo",
  imagen: "Imagen",
  rasgueo: "Acompañamiento / Rasgueo",
  seccion: "Sección",
};
const strokes = { "↓": "Hacia abajo", "↑": "Hacia arriba", X: "Apagado", "–": "Silencio" };
const storageKey = "musicala.guia-guitarra.v1";
const $ = (selector) => document.querySelector(selector);

function element(tag, className = "", text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function button(text, action, label = text) {
  const control = element("button", "button", text);
  control.type = "button";
  control.setAttribute("aria-label", label);
  control.addEventListener("click", action);
  return control;
}

function blankGuide() {
  return { title: "", chords: [], blocks: [] };
}

function readDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(storageKey));
    if (draft && Array.isArray(draft.blocks) && Array.isArray(draft.chords)) {
      const { title, chords, blocks } = { ...blankGuide(), ...draft };
      return { title, chords: [...new Set(chords.map(chordFromLegacyFile).filter(Boolean))], blocks };
    }
  } catch {
    $("#save-status").textContent = "No se pudo recuperar el borrador";
  }
  return blankGuide();
}

let state = readDraft();
let saveTimer;
const chordSearch = $("#chord-search");
const chordFamily = $("#chord-family");
const tabDialog = $("#tab-dialog");
const expandedTab = $("#expanded-tab");
const headerFields = { title: "#inp-title" };

function saveDraft() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    $("#save-status").textContent = "Borrador guardado en este navegador";
  } catch {
    $("#save-status").textContent = "No se pudo guardar el borrador";
  }
}

function updatePreview() {
  renderDocument();
  clearTimeout(saveTimer);
  $("#save-status").textContent = "Guardando…";
  saveTimer = setTimeout(saveDraft, 250);
}

function loadHeaderFields() {
  for (const [key, selector] of Object.entries(headerFields)) {
    $(selector).value = state[key];
  }
}

function normalizeSearch(value) {
  return value.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .replaceAll("♭", "b").replaceAll("♯", "#");
}

function renderChords(refreshOptions = true) {
  const matches = normalizeSearch(chordSearch.value.trim()).split(/\s+/);
  const options = $("#chord-options");
  const selected = $("#selected-chords");
  if (refreshOptions) {
    const exact = matches.length === 1 && CATALOG.some((chord) => chord.aliases.some((alias) => normalizeSearch(alias) === matches[0]));
    const filtered = CATALOG.filter((chord) => {
      const search = chord.search + " " + chord.position;
      const direct = normalizeSearch(search);
      const spelled = normalizeSearch(search.replaceAll("♯", " sostenido ").replaceAll("♭", " bemol "));
      if (chordFamily.value && chord.family !== chordFamily.value) return false;
      return exact ? chord.aliases.some((alias) => normalizeSearch(alias) === matches[0])
        : matches.every((part) => direct.includes(part) || spelled.includes(part));
    });
    $("#chord-results").textContent = filtered.length === 1 ? "1 posición" : filtered.length + " posiciones";
    options.replaceChildren(...filtered.map((chord) => {
      const control = button("", () => toggleChord(chord.id), chord.label + ", " + chord.position);
      control.dataset.chord = chord.id;
      control.classList.add("chord-option");
      control.append(element("strong", "", chord.symbol), element("small", "", chord.name), element("small", "", chord.position));
      return control;
    }));
    options.scrollTop = 0;
    if (!filtered.length) options.append(element("p", "muted", "No se encontraron acordes."));
  }
  options.querySelectorAll("button").forEach((control) => {
    control.setAttribute("aria-pressed", state.chords.includes(control.dataset.chord));
  });
  selected.replaceChildren(...state.chords.map((file) => {
    const chord = chordById.get(file);
    if (!chord) return document.createTextNode("");
    return button(chord.symbol + " · " + chord.position + " ×", () => {
      toggleChord(file);
      Array.from(options.querySelectorAll("button"))
        .find((control) => control.dataset.chord === file)?.focus();
      if (!options.contains(document.activeElement)) chordSearch.focus();
    }, "Quitar " + chord.label + ", " + chord.position);
  }));
  if (state.chords.length > 1) {
    selected.append(button("Quitar todos", () => {
      state.chords = [];
      renderChords(false);
      chordSearch.focus();
      updatePreview();
    }));
  }
  $("#chord-count").textContent = state.chords.length + (state.chords.length === 1 ? " elegido" : " elegidos");
}

function toggleChord(file) {
  const index = state.chords.indexOf(file);
  if (index === -1) state.chords.push(file);
  else state.chords.splice(index, 1);
  renderChords(false);
  updatePreview();
}

const tabStrings = [
  ["e", "Mi agudo"], ["B", "Si"], ["G", "Sol"], ["D", "Re"], ["A", "La"], ["E", "Mi grave"],
];
const tabSteps = 4;
const tabCellWidth = 3;
const tabCellPattern = /^[- ]*(?:\d{1,2}|[xX])?[- ]*$/;
const tabPositions = new WeakMap();

function tabTemplate(bars) {
  const emptyBar = "-".repeat(tabSteps * tabCellWidth) + "|";
  return tabStrings.map(([note]) => note + "|" + emptyBar.repeat(bars)).join("\n");
}

function parseTabGrid(text) {
  const rows = text.trimEnd().split(/\r?\n/u);
  if (rows.length !== tabStrings.length) return null;
  const score = [];
  for (const [index, [note]] of tabStrings.entries()) {
    const line = rows[index].split("|");
    if (line.shift() !== note || line.pop() !== "" || !line.length
      || (score.length && line.length !== score[0].length)) return null;
    if (line.some((bar) => bar.length !== tabSteps * tabCellWidth)) return null;
    const row = line.map((bar) => bar.match(/.{3}/gu));
    if (row.some((bar) => bar.some((cell) => !tabCellPattern.test(cell)))) return null;
    score.push(row);
  }
  return score;
}

function writeTabGrid(score) {
  return score.map((row, string) => tabStrings[string][0] + "|"
    + row.map((bar) => bar.join("")).join("|") + "|").join("\n");
}

function textField(tag, value, label, update) {
  const control = element(tag);
  control.value = value;
  control.setAttribute("aria-label", label);
  control.addEventListener("input", () => {
    update(control.value);
    updatePreview();
  });
  return control;
}

function renderUpload(block, label) {
  const section = element("div", "upload");
  const wrapper = element("label", "", label);
  const input = element("input");
  input.type = "file";
  input.accept = "image/*";
  wrapper.append(input);
  section.append(wrapper);

  if (block.imgSrc) {
    section.append(button("Quitar imagen", () => {
      block.imgSrc = "";
      block.imageName = "";
      renderBlocks();
      updatePreview();
    }));
  }
  const message = element("p", "muted", block.imageName || "");
  message.setAttribute("role", "status");
  section.append(message);

  input.addEventListener("change", async () => {
    const file = input.files[0];
    if (!file) return;
    input.disabled = true;
    message.textContent = "Preparando imagen…";
    try {
      const source = URL.createObjectURL(file);
      try {
        const image = new Image();
        image.src = source;
        await image.decode();
        const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d", { alpha: false });
        context.fillStyle = "white";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        if (!state.blocks.includes(block)) return;
        block.imgSrc = canvas.toDataURL("image/jpeg", .88);
        block.imageName = file.name;
        if (block.type === "tab") block.mode = "image";
        renderBlocks();
        updatePreview();
      } finally {
        URL.revokeObjectURL(source);
      }
    } catch {
      message.textContent = "No se pudo abrir la imagen. Prueba con un archivo PNG o JPEG.";
      input.value = "";
      input.disabled = false;
    }
  });
  return section;
}

let activeTab;
function renderTabEditor(block, editor) {
  const tools = element("div", "actions");
  const upload = renderUpload(block, block.imgSrc ? "Cambiar imagen de tablatura" : "Usar una imagen de tablatura");
  if (block.mode === "image" && block.imgSrc) {
    tools.append(button("Volver a tablatura escrita", () => {
      block.mode = "text";
      renderBlocks();
      updatePreview();
    }));
    editor.append(tools, upload);
    return;
  }

  const gridArea = element("div", "tab-grid-area");
  const raw = element("details", "tab-raw");
  const textarea = textField("textarea", block.value, "Tablatura escrita", (value) => {
    block.value = value;
    redraw();
  });
  textarea.rows = 6;
  textarea.wrap = "off";
  textarea.spellcheck = false;
  textarea.className = "tab-input";

  let score;
  let bar = tabPositions.get(block) || 0;
  let selectedCell;

  function sync() {
    block.value = textarea.value = writeTabGrid(score);
    updatePreview();
  }

  function redraw() {
    score = parseTabGrid(block.value || tabTemplate(1));
    gridArea.replaceChildren();
    selectedCell = undefined;
    if (!score) {
      gridArea.append(element("p", "muted", "Esta tablatura tiene un formato libre. Puedes seguir editándola como texto."));
      raw.open = true;
      return;
    }

    bar = Math.min(bar, score[0].length - 1);
    tabPositions.set(block, bar);
    const nav = element("div", "tab-grid-nav");
    const measure = element("strong", "", "Compás " + (bar + 1) + " de " + score[0].length);
    measure.setAttribute("role", "status");
    const move = (direction) => () => {
      bar += direction;
      redraw();
      gridArea.querySelector(".tab-grid-cell").focus();
    };
    const previous = button("‹", move(-1), "Compás anterior");
    previous.disabled = bar === 0;
    const next = button("›", move(1), "Compás siguiente");
    next.disabled = bar === score[0].length - 1;
    nav.append(previous, measure, next);

    const table = element("table", "tab-grid");
    table.setAttribute("aria-label", "Cuadrícula del compás " + (bar + 1));
    const head = table.createTHead().insertRow();
    head.append(element("th", "", "Cuerda"));
    for (let step = 0; step < tabSteps; step++) head.append(element("th", "", String(step + 1)));

    const body = table.createTBody();
    const cells = [];
    for (const [string, [, name]] of tabStrings.entries()) {
      const row = body.insertRow();
      const heading = element("th", "", name);
      heading.scope = "row";
      row.append(heading);
      cells.push(score[string][bar].map((cell, step) => {
        const input = element("input", "tab-grid-cell");
        input.value = cell.replace(/[- ]/gu, "").toLowerCase();
        input.inputMode = "numeric";
        input.autocomplete = "off";
        input.placeholder = "–";
        input.maxLength = 2;
        input.setAttribute("aria-label", name + ", posición " + (step + 1));
        input.addEventListener("focus", () => {
          selectedCell = input;
          input.select();
        });
        input.addEventListener("input", () => {
          const value = input.value.toLowerCase();
          input.value = /x/u.test(value) ? "x" : value.replace(/\D/gu, "").slice(0, 2);
          score[string][bar][step] = input.value.padEnd(tabCellWidth, "-");
          sync();
        });
        input.addEventListener("keydown", (event) => {
          const movement = {
            ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Enter: [0, 1],
          }[event.key];
          if (!movement) return;
          event.preventDefault();
          const target = cells[string + movement[0]]?.[step + movement[1]];
          if (target) target.focus();
          else if (movement[1] && score[0][bar + movement[1]]) {
            bar += movement[1];
            redraw();
            const position = movement[1] > 0 ? 0 : tabSteps - 1;
            gridArea.querySelectorAll(".tab-grid-cell")[string * tabSteps + position].focus();
          }
        });
        row.insertCell().append(input);
        return input;
      }));
    }

    const actions = element("div", "actions tab-grid-actions");
    actions.append(button("Añadir compás", () => {
      for (const row of score) row.splice(bar + 1, 0, Array(tabSteps).fill("-".repeat(tabCellWidth)));
      bar++;
      sync();
      redraw();
      gridArea.querySelector(".tab-grid-cell").focus();
    }));
    const remove = button("Quitar compás", () => {
      if (score.some((row) => row[bar].some((cell) => /[0-9x]/iu.test(cell)))
        && !confirm("¿Quitar este compás y sus notas?")) return;
      for (const row of score) row.splice(bar, 1);
      sync();
      redraw();
      gridArea.querySelector(".tab-grid-cell").focus();
    });
    remove.disabled = score[0].length < 2;
    actions.append(remove, button("Marcar apagada (×)", () => {
      const cell = selectedCell || cells[0][0];
      cell.value = "x";
      cell.dispatchEvent(new Event("input"));
      cell.focus();
    }));

    gridArea.append(nav, table, actions);
  }

  for (const bars of [4, 8, 12]) {
    tools.append(button(bars + " compases", () => {
      if (block.value.trim() && ![1, 4, 8, 12].some((count) => block.value === tabTemplate(count))
        && !confirm("¿Reemplazar la tablatura escrita por una plantilla vacía?")) return;
      block.value = textarea.value = tabTemplate(bars);
      bar = 0;
      redraw();
      updatePreview();
    }));
  }
  tools.append(button("Ampliar editor de texto", () => {
    activeTab = { block, textarea, redraw };
    expandedTab.value = block.value;
    tabDialog.returnValue = "cancel";
    tabDialog.showModal();
    expandedTab.focus();
  }));
  raw.append(element("summary", "", "Editar o pegar tablatura como texto"), textarea, tools);
  redraw();
  editor.append(element("p", "muted tab-grid-hint", "Escribe un traste por casilla. Usa 0 para cuerda al aire y las flechas para moverte."),
    gridArea, raw, upload);
}

tabDialog.addEventListener("close", () => {
  if (tabDialog.returnValue === "apply" && activeTab && state.blocks.includes(activeTab.block)) {
    activeTab.block.value = activeTab.textarea.value = expandedTab.value;
    activeTab.redraw();
    updatePreview();
  }
  activeTab = null;
});

expandedTab.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    tabDialog.close("apply");
  }
});

function chordMarkers(line) {
  // Los rótulos como [Coro] y [Verso 1] se mantienen como letra.
  return [...line.matchAll(/\[([A-G](?:[#♯b♭])?(?:(?:maj|min|sus|dim|aug|add|omit|no|alt|m|M|Δ|°|ø|[0-9()+#♯b♭°øΔ−-])+)?(?:\/[A-G][#♯b♭]?)?)\]/gu)];
}

function lyricsSource(block) {
  if (typeof block.song === "string") return block.song;
  return (block.lines || []).map(({ cifra = "", letra = "" }) => {
    const placements = [...cifra.matchAll(/\S+/g)];
    let text = letra;
    let afterLine = "";
    for (const chord of placements.reverse()) {
      const marker = "[" + chord[0] + "]";
      if (chord.index > letra.length) afterLine = marker + afterLine;
      else text = text.slice(0, chord.index) + marker + text.slice(chord.index);
    }
    return text + afterLine;
  }).join("\n");
}

function lyricLine(line) {
  let text = "";
  let cursor = 0;
  const markers = [];
  for (const match of chordMarkers(line)) {
    text += line.slice(cursor, match.index);
    markers.push({ chord: match[1], index: match.index, length: match[0].length, column: text.length });
    cursor = match.index + match[0].length;
  }
  text += line.slice(cursor);
  return { text, markers };
}

function lyricColumn(text) {
  return Array.from(text.normalize("NFC")).length;
}

const lyricUndo = new WeakMap();

function renderLyricsEditor(block, editor) {
  const history = lyricUndo.get(block) || [];
  lyricUndo.set(block, history);

  const source = element("details", "lyrics-edit");
  const summary = element("summary", "", "Pegar o editar letra");
  const label = element("label", "lyrics-label", "Letra completa");
  const lyrics = element("textarea", "lyrics-source");
  lyrics.value = lyricsSource(block);
  lyrics.rows = 7;
  lyrics.placeholder = "Pega aquí la letra completa, con sus estrofas.";
  label.append(lyrics);
  source.open = !lyrics.value.trim();

  const tools = element("div", "lyrics-tools");
  const palette = element("div", "lyrics-palette");
  const passage = element("div", "lyrics-placement");
  passage.setAttribute("aria-label", "Letra para asignar acordes");
  const hint = element("p", "muted lyrics-help",
    "Toca una palabra para elegir su acorde. Toca un acorde puesto para cambiarlo o quitarlo.");
  const status = element("p", "muted lyrics-status");
  status.setAttribute("role", "status");

  const chordLabel = element("label", "lyrics-custom", "Acorde activo");
  const custom = element("input");
  custom.type = "text";
  custom.placeholder = "Ej. Am o G/B";
  chordLabel.append(custom);

  const active = state.chords.map((id) => chordById.get(id)?.symbol).filter(Boolean);
  const symbols = [...new Set(active.length ? active : ["C", "D", "E", "F", "G", "A", "Am", "Dm", "Em"])];
  let chosen = symbols[0] || "";
  let selected = null;
  custom.value = chosen;
  for (const value of symbols) {
    palette.append(button(value, () => {
      chosen = custom.value = value;
      refreshControls();
    }, "Elegir " + value));
  }

  function markerForActive() {
    const marker = "[" + chosen.trim() + "]";
    if (chordMarkers(marker)[0]?.[0] === marker) return marker;
    status.textContent = "Escribe un acorde válido, por ejemplo Am, C♯m7 o G/B.";
    custom.focus();
    return null;
  }

  function refreshControls() {
    for (const item of palette.children) {
      item.setAttribute("aria-pressed", String(item.textContent === chosen));
    }
    undo.disabled = !history.length;
    remove.disabled = !selected;
    replace.disabled = !selected || !chosen.trim() || chosen.trim() === selected?.chord;
    selectionLabel.textContent = selected ? "Seleccionado: " + selected.chord : "";
  }

  function openChordPicker(word, text, targetAt) {
    const current = passage.querySelector(".word-chord-picker");
    const wasOpen = word.getAttribute("aria-expanded") === "true";
    current?.remove();
    passage.querySelector('[aria-expanded="true"]')?.setAttribute("aria-expanded", "false");
    if (wasOpen) return;

    word.setAttribute("aria-expanded", "true");
    const picker = element("form", "word-chord-picker");
    picker.setAttribute("aria-label", "Acorde para " + text);
    const heading = element("strong", "", "Acorde para «" + text + "»");
    let point = 0;
    const pointTitle = element("p", "muted chord-point-title", "¿Dónde entra el acorde?");
    const points = element("div", "chord-points");
    const cue = element("p", "muted chord-point-cue");
    const segments = [...new Intl.Segmenter("es", { granularity: "grapheme" }).segment(text)];
    function selectPoint(index) {
      point = index;
      for (const control of points.children) {
        control.setAttribute("aria-pressed", String(Number(control.dataset.point) === point));
      }
      cue.textContent = point ? "Antes de «" + text.slice(point) + "»" : "Al inicio de la palabra";
    }
    for (const { index, segment } of segments) {
      const target = button(segment, () => selectPoint(index),
        index ? "Antes de «" + text.slice(index) + "»" : "Inicio de «" + text + "»");
      target.dataset.point = index;
      points.append(target);
    }
    selectPoint(0);
    const choices = element("div", "word-chord-options");
    const entry = element("div", "word-chord-entry");
    const input = element("input");
    input.setAttribute("aria-label", "Otro acorde");
    input.placeholder = "Otro acorde, ej. G/B";
    const submit = element("button", "button primary", "Asignar");
    submit.type = "submit";
    const feedback = element("p", "muted");
    feedback.setAttribute("role", "status");

    function assign(value) {
      const chord = value.trim();
      const marker = "[" + chord + "]";
      if (chordMarkers(marker)[0]?.[0] !== marker) {
        feedback.textContent = "Escribe un acorde válido, por ejemplo Am o G/B.";
        input.focus();
        return;
      }
      const { index, length } = targetAt(point);
      chosen = custom.value = chord;
      changeAt(index, index + length, marker, chord + " asignado " + cue.textContent.toLowerCase() + ".", true);
    }

    const inSong = chordMarkers(lyrics.value).map((marker) => marker[1]);
    for (const chord of new Set([...symbols, ...inSong])) {
      choices.append(button(chord, () => assign(chord), "Asignar " + chord));
    }
    function close() {
      picker.remove();
      word.setAttribute("aria-expanded", "false");
      word.focus();
    }
    const closeButton = button("Cerrar", close, "Cerrar lista de acordes");
    picker.addEventListener("submit", (event) => {
      event.preventDefault();
      assign(input.value);
    });
    picker.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    });
    entry.append(input, submit);
    picker.append(heading, pointTitle, points, cue, choices, entry, closeButton, feedback);
    word.closest(".lyric-sheet-line").after(picker);
    points.firstElementChild?.focus();
    picker.scrollIntoView({ block: "nearest" });
  }

  function refreshPassage(focusOffset) {
    const scroll = passage.scrollTop;
    passage.replaceChildren(...renderLyrics(block, {
      word: (text, offset, targetAt) => {
        const word = button(text, () => openChordPicker(word, text, targetAt), "Elegir acorde para «" + text + "»");
        word.setAttribute("aria-expanded", "false");
        word.className = "lyric-sheet-word lyrics-word";
        word.dataset.offset = offset;
        return word;
      },
      chord: (token, offset) => {
        const marker = button(token.chord, () => {
          selected = selected?.offset === offset ? null : { ...token, offset };
          for (const control of passage.querySelectorAll(".lyrics-assigned")) {
            control.setAttribute("aria-pressed", String(Number(control.dataset.offset) === selected?.offset));
          }
          refreshControls();
        }, "Seleccionar acorde " + token.chord);
        marker.className = "lyric-sheet-chord lyrics-assigned";
        marker.dataset.offset = offset;
        marker.setAttribute("aria-pressed", String(selected?.offset === offset));
        return marker;
      },
    }));
    passage.hidden = !passage.childElementCount;
    hint.hidden = passage.hidden;
    passage.scrollTop = scroll;
    if (focusOffset !== undefined) {
      const focus = passage.querySelector('[data-offset="' + focusOffset + '"]');
      (focus || custom).focus({ preventScroll: true });
    }
    refreshControls();
  }

  function saveChange(previous, next, focusOffset) {
    if (previous !== next) {
      history.push(previous);
      if (history.length > 80) history.shift();
    }
    block.song = next;
    delete block.lines;
    selected = null;
    refreshPassage(focusOffset);
    updatePreview();
  }

  function changeAt(start, end, replacement, message, focusPassage = false) {
    const previous = lyrics.value;
    lyrics.setRangeText(replacement, start, end, "end");
    saveChange(previous, lyrics.value, focusPassage ? start : undefined);
    status.textContent = message;
  }

  function undoChange() {
    if (!history.length) return;
    lyrics.value = block.song = history.pop();
    selected = null;
    refreshPassage();
    updatePreview();
    status.textContent = "Último cambio deshecho.";
    if (document.activeElement === undo && undo.disabled) source.querySelector("summary").focus();
  }

  const undo = button("Deshacer", undoChange);
  const remove = button("Quitar acorde", () => {
    changeAt(selected.offset, selected.offset + selected.length, "", selected.chord + " eliminado.", true);
  });
  const replace = button("Reemplazar", () => {
    const marker = markerForActive();
    if (marker) changeAt(selected.offset, selected.offset + selected.length, marker, "Acorde reemplazado por " + chosen.trim() + ".", true);
  });
  const selectionLabel = element("span", "muted lyrics-selection");
  const actions = element("div", "lyrics-actions");
  actions.append(undo, remove, replace, selectionLabel);

  const insert = button("Insertar en el cursor", () => {
    const marker = markerForActive();
    if (!marker) return;
    const start = lyrics.selectionStart;
    const end = lyrics.selectionEnd;
    const text = lyrics.value.slice(start, end);
    changeAt(start, chordMarkers(text)[0]?.[0] === text ? end : start, marker, chosen.trim() + " asignado.");
    lyrics.focus();
  });
  source.append(summary, label, insert);
  custom.addEventListener("input", () => {
    chosen = custom.value;
    refreshControls();
  });
  lyrics.addEventListener("input", () => {
    status.textContent = "";
    saveChange(lyricsSource(block), lyrics.value);
  });
  lyrics.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z" && history.length) {
      event.preventDefault();
      undoChange();
    }
  });
  tools.append(palette, chordLabel);
  refreshPassage();
  editor.append(source, tools, hint, actions, passage, status);
}

function renderLyrics(block, interactive) {
  const source = lyricsSource(block);
  if (!source.trim()) return [];
  const lines = source.split("\n");
  const first = lines.findIndex((line) => line.trim());
  const last = lines.findLastIndex((line) => line.trim());
  let offset = lines.slice(0, first).reduce((total, line) => total + line.length + 1, 0);
  return lines.slice(first, last + 1).map((line) => {
    const lineOffset = offset;
    offset += line.length + 1;
    const row = element("div", "lyric-sheet-line");
    if (!line.trim()) {
      row.classList.add("lyric-sheet-gap");
      return row;
    }
    const { text, markers } = lyricLine(line);
    const parts = [...text.matchAll(/\S+\s*|\s+/gu)].map((part) => ({ text: part[0], index: part.index, markers: [] }));
    if (!parts.length || markers.some((marker) => marker.column === text.length)) {
      parts.push({ text: "", index: text.length, markers: [] });
    }
    for (const marker of markers) {
      const part = parts.findLast((candidate) => candidate.index <= marker.column);
      part.markers.push(marker);
    }

    function target(column) {
      const existing = markers.find((marker) => marker.column === column);
      if (existing) return { index: lineOffset + existing.index, length: existing.length };
      const added = markers.filter((marker) => marker.column < column)
        .reduce((total, marker) => total + marker.length, 0);
      return { index: lineOffset + column + added, length: 0 };
    }

    row.classList.toggle("lyric-sheet-with-chords", markers.length > 0);
    for (const part of parts) {
      const group = element("span", "lyric-sheet-part");
      const label = element("span", "lyric-sheet-word");
      const word = part.text.trimEnd();
      if (interactive && word) {
        label.append(interactive.word(word, target(part.index).index, (point) => target(part.index + point)),
          part.text.slice(word.length));
      } else {
        label.textContent = part.text;
      }
      group.append(label);
      let end = 0;
      for (const marker of part.markers) {
        const column = lyricColumn(part.text.slice(0, marker.column - part.index));
        const position = Math.max(column, end);
        const mark = element("span", "lyric-sheet-mark");
        mark.style.setProperty("--chord-position", position + "ch");
        if (position > column) {
          const guide = element("span", "lyric-sheet-guide");
          guide.setAttribute("aria-hidden", "true");
          guide.style.setProperty("--chord-shift", (position - column) + "ch");
          mark.append(guide);
        }
        const chord = interactive ? interactive.chord(marker, lineOffset + marker.index)
          : element("strong", "lyric-sheet-chord", marker.chord);
        mark.append(chord);
        group.append(mark);
        end = position + lyricColumn(marker.chord) * .87 + (interactive ? .85 : .5);
      }
      if (part.markers.length) {
        group.style.paddingInlineEnd = Math.max(0, end - lyricColumn(part.text)) + "ch";
      }
      row.append(group);
    }
    return row;
  });
}

function namedField(tag, label, placeholder, value, update) {
  const field = textField(tag, value || "", label, update);
  field.placeholder = placeholder;
  if (tag === "textarea") field.rows = 2;
  const wrapper = element("label", "block-field", label);
  wrapper.append(field);
  return wrapper;
}

function strokeTile(tile, symbol) {
  tile.classList.add("stroke-tile");
  tile.dataset.stroke = symbol;
  tile.replaceChildren(element("strong", "stroke-symbol", symbol), element("small", "", strokes[symbol]));
  return tile;
}

function renderStrumEditor(block, editor) {
  const tools = element("div", "pattern-tools");
  const pattern = element("div", "pattern");
  function redraw() {
    pattern.replaceChildren(...block.pattern.map((symbol, index) => strokeTile(button("", () => {
      block.pattern.splice(index, 1);
      redraw();
      (pattern.children[index] || pattern.lastElementChild || tools.firstElementChild).focus();
      updatePreview();
    }, "Quitar paso " + (index + 1) + ": " + strokes[symbol]), symbol)));
    pattern.hidden = !block.pattern.length;
    undo.disabled = block.pattern.length === 0;
    clear.disabled = block.pattern.length === 0;
  }
  for (const [symbol, name] of Object.entries(strokes)) {
    tools.append(button(symbol + " " + name, () => {
      block.pattern.push(symbol);
      redraw();
      updatePreview();
    }));
  }
  const undo = button("Deshacer último", () => {
    block.pattern.pop();
    redraw();
    if (undo.disabled) tools.firstElementChild.focus();
    updatePreview();
  });
  const clear = button("Limpiar patrón", () => {
    block.pattern.length = 0;
    redraw();
    tools.firstElementChild.focus();
    updatePreview();
  });
  tools.append(undo, clear);
  redraw();
  editor.append(
    namedField("input", "Nombre del rasgueo", "Ej. Rasgueo del coro", block.name, (value) => { block.name = value; }),
    tools, pattern,
    namedField("textarea", "Comentario del rasgueo", "Ej. Acentúa el primer golpe.", block.comment, (value) => { block.comment = value; }),
  );
}

function renderBlocks() {
  const list = $("#block-list");
  list.replaceChildren(...state.blocks.map((block, index) => {
    const name = blockNames[block.type];
    const editor = element("section", "block-editor");
    const header = element("div", "block-header");
    const tools = element("div", "block-tools");
    for (const [step, arrow, label] of [[-1, "↑", "Subir"], [1, "↓", "Bajar"]]) {
      const destination = index + step;
      const move = button(arrow, () => {
        [state.blocks[index], state.blocks[destination]] = [state.blocks[destination], state.blocks[index]];
        renderBlocks();
        list.children[destination].querySelector("h4").focus();
        updatePreview();
      }, label + " " + name);
      move.disabled = destination < 0 || destination >= state.blocks.length;
      tools.append(move);
    }
    tools.append(button("Eliminar", () => {
      state.blocks.splice(index, 1);
      renderBlocks();
      const target = list.children[Math.min(index, state.blocks.length - 1)];
      (target?.querySelector("h4") || $("#add-buttons button")).focus();
      updatePreview();
    }, "Eliminar " + name));
    const heading = element("h4", "", name);
    heading.tabIndex = -1;
    header.append(heading, tools);
    editor.append(header);

    switch (block.type) {
      case "tab":
        renderTabEditor(block, editor);
        break;
      case "cifrado":
        renderLyricsEditor(block, editor);
        break;
      case "imagen":
        editor.append(renderUpload(block, block.imgSrc ? "Cambiar imagen" : "Subir imagen"));
        break;
      case "rasgueo":
        renderStrumEditor(block, editor);
        break;
      case "seccion":
        editor.append(
          namedField("input", "Nombre de la sección", "Ej. Verso, Coro o Puente", block.name, (value) => { block.name = value; }),
          namedField("textarea", "Comentario de la sección", "Ej. Repite dos veces.", block.comment, (value) => { block.comment = value; }),
        );
        break;
      default: {
        const textarea = textField("textarea", block.value, name, (value) => { block.value = value; });
        textarea.rows = 3;
        const placeholders = { notas: "Do, Re, Mi, Fa | Sol, La, Si, Do", nota: "1  5  6  4" };
        textarea.placeholder = placeholders[block.type] || "Escribe indicaciones, ejercicios o notas.";
        if (block.type === "nota" || block.type === "notas") textarea.className = "mono";
        editor.append(textarea);
      }
    }
    return editor;
  }));
}

function addBlock(type) {
  addBlocks([{ type }]);
}

function addBlocks(blocks) {
  state.blocks.push(...blocks.map(({ type, value }) => ({
    type, value: value ?? (type === "tab" ? tabTemplate(1) : ""), mode: "text", imgSrc: "",
    ...(type === "cifrado" ? { song: "" } : {}), pattern: [],
  })));
  renderBlocks();
  const editor = $("#block-list").lastElementChild;
  (editor.querySelector("textarea, input, .pattern-tools button") || editor.querySelector("h4")).focus();
  updatePreview();
}

function imageElement(src, alt, className = "") {
  const image = element("img", className);
  image.src = src;
  image.alt = alt;
  return image;
}

function guideSection(title, ...children) {
  const section = element("section", "guide-section");
  section.append(element("h3", "", title), ...children);
  return section;
}

function renderTab(value) {
  const rows = value.replaceAll("\r", "").split("\n").map((line) =>
    line.replaceAll("\t", "    "));
  const chunks = [];
  for (let index = 0; index < rows.length;) {
    const candidate = rows.slice(index, index + 6);
    const strings = candidate.length === 6 && candidate.every((line) => /^[eEbgdaBGDA]\|/.test(line));
    const group = strings ? candidate : [rows[index]];
    const width = Math.max(...group.map((line) => line.length));
    const columns = 84;
    if (width <= columns) {
      if (group.some((line) => line.trim())) chunks.push(group.join("\n"));
    } else {
      for (let start = 0; start < width;) {
        let end = Math.min(start + columns - 2, width);
        if (strings && end < width) {
          for (let col = end - 1; col > start + 2; col--) {
            if (group.every((line) => line[col] === "|")) {
              end = col + 1;
              break;
            }
          }
        }
        chunks.push(group.map((line) => (strings && start ? line.slice(0, 2) : "") + line.slice(start, end)).join("\n"));
        start = end;
      }
    }
    index += group.length;
  }
  return chunks.map((chunk) => element("pre", "music-pre tab-preview", chunk));
}

function renderGuideBlock(block) {
  let children = [];
  switch (block.type) {
    case "tab":
      children = block.mode === "image" && block.imgSrc
        ? [imageElement(block.imgSrc, "Tablatura", "guide-image")]
        : renderTab(block.value);
      break;
    case "imagen":
      if (block.imgSrc) children = [imageElement(block.imgSrc, block.imageName || "Imagen de la guía", "guide-image")];
      break;
    case "cifrado":
      children = renderLyrics(block);
      break;
    case "rasgueo": {
      if (!block.pattern.length && !block.name?.trim() && !block.comment?.trim()) return null;
      const pattern = element("div", "pattern");
      pattern.append(...block.pattern.map((symbol) => strokeTile(element("span"), symbol)));
      const card = element("div", "strum-card");
      if (block.pattern.length) card.append(pattern);
      if (block.comment?.trim()) card.append(element("p", "guide-text strum-comment", block.comment));
      const section = guideSection(block.name?.trim() || blockNames.rasgueo, card);
      section.classList.add("guide-strum");
      return section;
    }
    case "seccion": {
      if (!block.name?.trim() && !block.comment?.trim()) return null;
      const section = guideSection(block.name?.trim() || "Sección");
      section.classList.add("guide-divider");
      if (block.comment?.trim()) section.append(element("p", "guide-text", block.comment));
      return section;
    }
    default:
      if (block.value.trim()) {
        const notation = block.type === "nota" || block.type === "notas";
        children = [element(notation ? "pre" : "p", notation ? "music-pre" : "guide-text", block.value)];
      }
  }
  return children.length ? guideSection(blockNames[block.type], ...children) : null;
}

function renderDocument() {
  const root = $("#document-content");
  const header = element("header", "guide-header");
  header.append(element("h2", "guide-title", state.title.trim() || "Título de la guía"));
  root.replaceChildren(header);

  if (state.chords.length) {
    const gallery = element("div", "chord-gallery");
    for (const file of state.chords) {
      const chord = chordById.get(file);
      if (!chord) continue;
      const card = element("figure", "chord-card");
      const caption = element("figcaption", "", chord.name);
      caption.prepend(element("strong", "", chord.symbol));
      caption.append(element("small", "chord-position", chord.position));
      card.append(chordDiagram(chord), caption);
      gallery.append(card);
    }
    if (gallery.childElementCount) root.append(guideSection("Acordes", gallery));
  }

  root.append(...state.blocks.map(renderGuideBlock).filter(Boolean));
  if (root.childElementCount === 1) {
    root.append(element("p", "guide-empty", "Agrega acordes o contenido desde el editor."));
  }
}

for (const [key, selector] of Object.entries(headerFields)) {
  $(selector).addEventListener("input", (event) => {
    state[key] = event.target.value;
    updatePreview();
  });
}

for (const [type, name] of Object.entries(blockNames)) {
  $("#add-buttons").append(button("+ " + name, () => addBlock(type), "Agregar " + name));
}
const noteLetters = ["C", "D", "E", "F", "G", "A", "B"];
const solfege = ["Do", "Re", "Mi", "Fa", "Sol", "La", "Si"];
const naturalPitches = [0, 2, 4, 5, 7, 9, 11];
const guitarOpenPitches = [64, 59, 55, 50, 45, 40];
const scaleIntervals = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };

function notePitch(token) {
  const match = /^(do|re|mi|fa|sol|la|si|[a-g])([#♯b♭]{0,2})(-?\d)?$/iu.exec(token);
  if (!match) return null;
  const spelling = match[1].toLowerCase();
  const letter = spelling.length === 1 ? noteLetters.indexOf(spelling.toUpperCase())
    : solfege.findIndex((name) => name.toLowerCase() === spelling);
  const alteration = Array.from(match[2]).reduce((total, symbol) => total + ("#♯".includes(symbol) ? 1 : -1), 0);
  return { letter, pitch: naturalPitches[letter] + alteration, octave: match[3] === undefined ? null : Number(match[3]) };
}

function transcribeNotes(source, tonic, mode) {
  const measures = [];
  let measure = [];
  let previousPitch;
  function endMeasure() {
    if (measure.length) measures.push(measure);
    measure = [];
  }

  for (const token of source.match(/\||[^\s,;|]+/gu) || []) {
    if (token === "|") {
      endMeasure();
      continue;
    }
    if (token === "-" || token === "–" || token.toLowerCase() === "silencio") {
      measure.push(null);
    } else {
      const note = notePitch(token);
      if (!note) return { error: "No reconocí «" + token + "». Usa nombres como Do, Si♭ o Fa♯4." };
      let midi = (note.octave === null ? 5 : note.octave + 1) * 12 + note.pitch;
      if (note.octave === null && previousPitch !== undefined) {
        midi += Math.round((previousPitch - midi) / 12) * 12;
      }
      previousPitch = midi;
      measure.push({ ...note, midi, token });
    }
    if (measure.length === tabSteps) endMeasure();
  }
  endMeasure();
  if (!measures.length) return {};

  const degreeText = measures.map((bar) => bar.map((note) => {
    if (!note) return "–";
    const step = (note.letter - tonic.letter + 7) % 7;
    const distance = note.pitch - tonic.pitch - scaleIntervals[mode][step];
    const alteration = ((distance + 18) % 12) - 6;
    const accidental = alteration > 0 ? "♯".repeat(alteration) : "♭".repeat(-alteration);
    return accidental + (step + 1);
  }).join("  ")).join("  |  ");

  const score = guitarOpenPitches.map(() => measures.map(() => Array(tabSteps).fill("-".repeat(tabCellWidth))));
  let previousPosition;
  for (const [barIndex, bar] of measures.entries()) {
    for (const [step, note] of bar.entries()) {
      if (!note) continue;
      const positions = guitarOpenPitches.map((pitch, string) => ({ string, fret: note.midi - pitch }))
        .filter(({ fret }) => fret >= 0 && fret <= 24);
      if (!positions.length) {
        return { degreeText, tabError: "«" + note.token + "» está fuera del rango de la guitarra en afinación estándar." };
      }
      const cost = ({ fret, string }) => fret + (previousPosition
        ? Math.abs(fret - previousPosition.fret) * .55 + Math.abs(string - previousPosition.string) * .4
        : 0);
      const position = positions.reduce((best, candidate) => cost(candidate) < cost(best) ? candidate : best);
      score[position.string][barIndex][step] = String(position.fret).padEnd(tabCellWidth, "-");
      previousPosition = position;
    }
  }
  return { degreeText, tabText: writeTabGrid(score) };
}

const noteDialog = $("#note-dialog");
const noteSource = $("#note-source");
const noteTonic = $("#note-tonic");
const noteMode = $("#note-mode");
const addNoteDegrees = $("#add-note-degrees");
const addNoteTab = $("#add-note-tab");
const addNoteBoth = $("#add-note-both");
let transcription = {};

for (const [label, name] of [
  ["Do", "C"], ["Do♯", "C#"], ["Re♭", "Db"], ["Re", "D"], ["Mi♭", "Eb"], ["Mi", "E"],
  ["Fa", "F"], ["Fa♯", "F#"], ["Sol♭", "Gb"], ["Sol", "G"], ["La♭", "Ab"], ["La", "A"],
  ["Si♭", "Bb"], ["Si", "B"],
]) {
  const option = element("option", "", label);
  option.value = name;
  noteTonic.append(option);
}

function refreshTranscription() {
  transcription = transcribeNotes(noteSource.value, notePitch(noteTonic.value), noteMode.value);
  $("#note-status").textContent = transcription.error || transcription.tabError || "";
  $("#note-degrees").textContent = transcription.degreeText || "—";
  $("#note-tab-preview").replaceChildren(...(transcription.tabText
    ? renderTab(transcription.tabText) : [element("p", "muted", "—")]));
  addNoteDegrees.disabled = !transcription.degreeText;
  addNoteTab.disabled = !transcription.tabText;
  addNoteBoth.disabled = addNoteDegrees.disabled || addNoteTab.disabled;
}

function insertTranscription(types) {
  const tonic = noteTonic.selectedOptions[0].textContent;
  const mode = noteMode.selectedOptions[0].textContent.toLowerCase();
  const values = { nota: tonic + " " + mode + "\n" + transcription.degreeText, tab: transcription.tabText };
  noteDialog.close();
  addBlocks(types.map((type) => ({ type, value: values[type] })));
}

noteSource.setAttribute("aria-describedby", "note-help");
noteSource.addEventListener("input", refreshTranscription);
noteTonic.addEventListener("change", refreshTranscription);
noteMode.addEventListener("change", refreshTranscription);
$("#close-note-dialog").addEventListener("click", () => noteDialog.close());
addNoteDegrees.addEventListener("click", () => insertTranscription(["nota"]));
addNoteTab.addEventListener("click", () => insertTranscription(["tab"]));
addNoteBoth.addEventListener("click", () => insertTranscription(["nota", "tab"]));
$("#add-buttons").append(button("Transcribir notas", () => {
  refreshTranscription();
  noteDialog.showModal();
  noteSource.focus();
}));

for (const family of chordFamilies) {
  const option = element("option", "", family);
  option.value = family;
  chordFamily.append(option);
}
chordSearch.addEventListener("input", () => renderChords());
chordFamily.addEventListener("change", () => renderChords());
$("#new-guide").addEventListener("click", () => {
  if (Object.values(headerFields).some((selector) => $(selector).value.trim())
    || state.blocks.length || state.chords.length) {
    if (!confirm("¿Empezar una guía nueva y reemplazar el borrador actual?")) return;
  }
  state = blankGuide();
  chordSearch.value = "";
  chordFamily.value = "";
  loadHeaderFields();
  renderChords();
  renderBlocks();
  renderDocument();
  saveDraft();
  $("#inp-title").focus();
});
const printButton = $("#print-guide");
const printDialog = $("#print-dialog");
const printPaper = $("#doc");
let onePageScale = 1;

async function measurePrintScale() {
  const measure = element("div", "print-measure");
  measure.setAttribute("aria-hidden", "true");
  const content = $("#document-content").cloneNode(true);
  content.removeAttribute("id");
  measure.append(content);
  document.body.append(measure);
  try {
    await Promise.allSettled(Array.from(content.querySelectorAll("img"), (image) => image.decode()));
    const height = content.getBoundingClientRect().height;
    const available = measure.getBoundingClientRect().height;
    // Round down and leave two CSS pixels for pagination rounding.
    return Math.min(1, Math.max(0.0001, Math.floor(((available - 2) / Math.max(1, height)) * 10000) / 10000));
  } finally {
    measure.remove();
  }
}

function resetPrintFit() {
  printPaper.removeAttribute("data-print-fit");
  printPaper.style.removeProperty("--print-scale");
}

printButton.addEventListener("click", async () => {
  printButton.disabled = true;
  try {
    await Promise.allSettled(Array.from(printPaper.querySelectorAll("img"), (image) => image.decode()));
    onePageScale = await measurePrintScale();
    $("#print-fit-note").textContent = onePageScale < 1
      ? "El contenido se ajustará al " + Math.round(onePageScale * 100) + " % de su tamaño habitual."
      : "La guía cabe en una hoja al tamaño habitual.";
    printDialog.querySelector('input[value="auto"]').checked = true;
    printDialog.returnValue = "cancel";
    printDialog.showModal();
  } finally {
    printButton.disabled = false;
  }
});

printDialog.addEventListener("close", () => {
  if (printDialog.returnValue !== "continue") return;
  resetPrintFit();
  if (printDialog.querySelector('input[name="print-layout"]:checked')?.value === "single" && onePageScale < 1) {
    printPaper.setAttribute("data-print-fit", "");
    printPaper.style.setProperty("--print-scale", onePageScale);
  }
  window.print();
});

window.addEventListener("afterprint", resetPrintFit);
window.addEventListener("pagehide", () => {
  if (saveTimer) saveDraft();
});

loadHeaderFields();
renderChords();
renderBlocks();
renderDocument();
if (!$("#save-status").textContent) $("#save-status").textContent = "Guardado automático local";
