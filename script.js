"use strict";

const blockNames = {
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

function tabTemplate(bars) {
  return ["e", "B", "G", "D", "A", "E"].map((note) => note + "|" + "------------|".repeat(bars)).join("\n");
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
  const textarea = textField("textarea", block.value, "Tablatura escrita", (value) => { block.value = value; });
  textarea.rows = 6;
  textarea.wrap = "off";
  textarea.spellcheck = false;
  textarea.className = "tab-input";

  if (block.mode === "image" && block.imgSrc) {
    tools.append(button("Volver a tablatura escrita", () => {
      block.mode = "text";
      renderBlocks();
      updatePreview();
    }));
  } else {
    for (const bars of [4, 8, 12]) {
      tools.append(button(bars + " compases", () => {
        if (block.value.trim() && ![4, 8, 12].some((count) => block.value === tabTemplate(count))
          && !confirm("¿Reemplazar la tablatura escrita por una plantilla vacía?")) return;
        block.value = textarea.value = tabTemplate(bars);
        updatePreview();
        textarea.focus();
      }));
    }
    tools.append(button("Ampliar editor", () => {
      activeTab = { block, textarea };
      expandedTab.value = block.value;
      tabDialog.returnValue = "cancel";
      tabDialog.showModal();
      expandedTab.focus();
    }));
    editor.append(textarea);
  }
  editor.append(tools, renderUpload(block, block.imgSrc ? "Cambiar imagen de tablatura" : "Usar una imagen de tablatura"));
}

tabDialog.addEventListener("close", () => {
  if (tabDialog.returnValue === "apply" && activeTab && state.blocks.includes(activeTab.block)) {
    activeTab.block.value = activeTab.textarea.value = expandedTab.value;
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
        textarea.placeholder = block.type === "nota" ? "1  5  6  4" : "Escribe indicaciones, ejercicios o notas.";
        if (block.type === "nota") textarea.className = "mono";
        editor.append(textarea);
      }
    }
    return editor;
  }));
}

function addBlock(type) {
  state.blocks.push({
    type, value: type === "tab" ? tabTemplate(4) : "", mode: "text", imgSrc: "",
    ...(type === "cifrado" ? { song: "" } : {}), pattern: [],
  });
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
        children = [element(block.type === "nota" ? "pre" : "p", block.type === "nota" ? "music-pre" : "guide-text", block.value)];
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
