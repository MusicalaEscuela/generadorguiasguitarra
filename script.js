const $ = (sel, root=document) => root.querySelector(sel);
const el = (tag, attrs={}) => Object.assign(document.createElement(tag), attrs);

/* ===== catálogo de acordes ===== */
const CATALOG = [
  {file:"Acorde de Do mayor en Guitarra.jpg",  label:"Do mayor (C)"},
  {file:"Acorde de Do menor en Guitarra.jpg",  label:"Do menor (Cm)"},
  {file:"Acorde de Do sostenido mayor en Guitarra.jpg",  label:"Do# mayor (C#)"},
  {file:"Acorde de Do sostenido menor en Guitarra.jpg",  label:"Do# menor (C#m)"},
  {file:"Acorde de Re mayor en Guitarra.jpg",  label:"Re mayor (D)"},
  {file:"Acorde de Re menor en Guitarra.jpg",  label:"Re menor (Dm)"},
  {file:"Acorde de Mi mayor en Guitarra.jpg",  label:"Mi mayor (E)"},
  {file:"Acorde de Mi menor en Guitarra.jpg",  label:"Mi menor (Em)"},
  {file:"Acorde de Mi bemol menor en Guitarra.jpg",  label:"Mi♭ menor (E♭m)"},
  {file:"Acorde de Fa mayor en Guitarra.jpg",  label:"Fa mayor (F)"},
  {file:"Acorde de Fa menor en Guitarra.jpg",  label:"Fa menor (Fm)"},
  {file:"Acorde de Fa sostenido mayor en Guitarra.jpg",  label:"Fa# mayor (F#)"},
  {file:"Acorde de Fa sostenido menor en Guitarra.jpg",  label:"Fa# menor (F#m)"},
  {file:"Acorde de Sol mayor en Guitarra.jpg",  label:"Sol mayor (G)"},
  {file:"Acorde de Sol mayor en Guitarra 2.jpg",  label:"Sol mayor (var.)"},
  {file:"Acorde de Sol menor en Guitarra.jpg",  label:"Sol menor (Gm)"},
  {file:"Acorde de La mayor en Guitarra.jpg",  label:"La mayor (A)"},
  {file:"Acorde de La menor en Guitarra.jpg",  label:"La menor (Am)"},
  {file:"Acorde de La bemol mayor en Guitarra.jpg",  label:"La♭ mayor (A♭)"},
  {file:"Acorde de La bemol menor en Guitarra.jpg",  label:"La♭ menor (A♭m)"},
  {file:"Acorde de Si bemol mayor en Guitarra.jpg",  label:"Si♭ mayor (B♭)"},
  {file:"Acorde de Si bemol menor en Guitarra.jpg",  label:"Si♭ menor (B♭m)"},
  {file:"Acorde de Si menor en Guitarra.jpg",  label:"Si menor (Bm)"},
  {file:"Acorde de Si mayor con séptima menor en Guitarra.jpg",  label:"Si 7 (B7)"},
];

const state = { title:"", subtitle:"", objective:"", chords:[], blocks:[] };
// blocks[] = {type, value, html, imgSrc, mode, pattern:[], lines:[]}

/* ===== utilidades ===== */
function pickFile(accept='*/*'){
  return new Promise(resolve=>{
    const input = document.createElement('input');
    input.type = 'file'; input.accept = accept;
    input.onchange = ()=> {
      const f = input.files && input.files[0];
      if (!f) return resolve(null);
      const url = URL.createObjectURL(f);
      resolve({url, file:f, name:f.name, type:(f.type||'').toLowerCase()});
    };
    input.click();
  });
}

function tabTemplate(bars=4, segLen=12){
  const labels = ['e','B','G','D','A','E']; // top to bottom
  return labels.map(s=>{
    let line = s + '|';
    for(let b=0;b<bars;b++){ line += '-'.repeat(segLen) + '|'; }
    return line;
  }).join('\n');
}

// Pegar como texto plano (sin estilos)
function bindPlainPaste(elm){
  if(!elm) return;
  elm.addEventListener('paste', (e) => {
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text/plain');
    if (document.queryCommandSupported('insertText')) {
      document.execCommand('insertText', false, text);
    } else {
      const sel = window.getSelection();
      if (!sel.rangeCount) return;
      sel.deleteFromDocument();
      sel.getRangeAt(0).insertNode(document.createTextNode(text));
      sel.collapseToEnd();
    }
  });
  const stripInline = () => {
    elm.querySelectorAll('*').forEach(n => {
      n.removeAttribute?.('style'); n.removeAttribute?.('class');
      n.removeAttribute?.('color'); n.removeAttribute?.('face'); n.removeAttribute?.('size');
    });
  };
  elm.addEventListener('input', stripInline);
}

/* ===== UX helpers ===== */
function autoGrowTA(ta, min=160, maxPx){
  ta.style.overflow = 'hidden';
  ta.style.height = 'auto';
  const max = maxPx ?? Math.max(window.innerHeight * 0.85, min);
  ta.style.height = Math.min(Math.max(ta.scrollHeight, min), max) + 'px';
}

// Auto-ajuste en X y Y (fullscreen)
function autoSizeTAXY(ta, minH = 300){
  ta.style.height = 'auto';
  const maxH = Math.max(window.innerHeight * 0.85, minH);
  ta.style.height = Math.min(Math.max(ta.scrollHeight, minH), maxH) + 'px';

  ta.style.width = 'auto';
  const minW = Math.max(ta.parentElement?.clientWidth || 0, 600);
  const targetW = Math.max(minW, ta.scrollWidth + 2);
  ta.style.width = targetW + 'px';
}

// Editor de tablatura a pantalla completa
function openTabFullscreen(block){
  const backdrop = el('div',{className:'fullscreen-backdrop'});
  const panel = el('div',{className:'fullscreen-editor'});

  const top = el('div',{className:'topbar'});
  const ttl = el('div',{className:'title', textContent:'Editar tablatura'});
  const actions = el('div',{style:'display:flex;gap:8px'});
  const btnApply = el('button',{className:'btn small', textContent:'Aplicar'});
  const btnClose = el('button',{className:'btn small ghost', textContent:'Cerrar'});
  actions.append(btnApply, btnClose);
  top.append(ttl, actions);

  const body = el('div',{className:'body'});
  const taBig = el('textarea',{className:'mono'});
  taBig.value = block.value || tabTemplate(4,12);
  taBig.setAttribute('wrap','off');
  setTimeout(()=>{ autoSizeTAXY(taBig, 300); taBig.focus(); taBig.setSelectionRange(taBig.value.length, taBig.value.length); }, 0);
  taBig.addEventListener('input', ()=> autoSizeTAXY(taBig, 300));
  body.append(taBig);

  panel.append(top, body);
  document.body.append(backdrop, panel);

  const cleanup = ()=>{ panel.remove(); backdrop.remove(); document.removeEventListener('keydown', onKey); };
  const saveAndClose = ()=>{ block.value = taBig.value; cleanup(); renderBlocks(); };

  btnClose.onclick = cleanup;
  btnApply.onclick = saveAndClose;

  function onKey(e){
    if(e.key === 'Escape'){ e.preventDefault(); cleanup(); }
    if((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='enter'){ e.preventDefault(); saveAndClose(); }
  }
  document.addEventListener('keydown', onKey);

  setTimeout(()=>{ autoGrowTA(taBig, 300); taBig.focus(); taBig.setSelectionRange(taBig.value.length, taBig.value.length); }, 0);
  taBig.addEventListener('input', ()=> autoGrowTA(taBig, 300));
}

/* ===== objetivo ===== */
function showOrHideObjective(){
  const secObj = $('#sec-obj');
  const hasObj = $('#obj').innerText.trim().length > 0;
  if (hasObj) secObj.classList.remove('hidden'); else secObj.classList.add('hidden');
}

/* ===== snapshot ===== */
function snapshotBlocksFromDOM(){
  const container = $('#content');
  container.querySelectorAll('.section[data-block-idx]').forEach(sec=>{
    const idx = +sec.dataset.blockIdx;
    const b = state.blocks[idx];
    if (!b) return;
    if (b.type==='nota' || (b.type==='tab' && b.mode==='text')){
      const ta = sec.querySelector('textarea');
      if (ta) b.value = ta.value;
    } else if (b.type==='texto'){
      const rte = sec.querySelector('.rte');
      if (rte) b.html = rte.innerHTML;
    }
  });
  state.objective = $('#obj').innerText.trim();
}

/* ===== render ===== */
function renderBlocks(){
  const container = $('#content'); container.innerHTML = '';

  // Acordes (si hay)
  if (state.chords.length){
    const sec = el('div',{className:'section'});
    sec.innerHTML = `<h3>Acordes</h3><div id="chordGrid" class="chord-grid"></div>`;
    container.append(sec);
    const grid = sec.querySelector('#chordGrid');
    state.chords.forEach(file=>{
      const meta = CATALOG.find(c=>c.file===file) || {label:file};
      const card = el('div',{className:'chord-card'});
      const img  = el('img',{alt: meta.label, src: file});
      const name = el('div',{className:'chord-name', textContent: meta.label});
      card.append(img,name); grid.append(card);
    });
  }

  state.blocks.forEach((b, i)=>{
    const box = el('div',{className:'section'}); box.dataset.blockIdx = i;

    const ctrls = el('div',{className:'editor-controls'});
    const up=el('button',{className:'btn small ghost',textContent:'↑'});
    const down=el('button',{className:'btn small ghost',textContent:'↓'});
    const del=el('button',{className:'btn small ghost',textContent:'Eliminar'});
    up.onclick=()=>{ snapshotBlocksFromDOM(); if(i>0){ [state.blocks[i-1],state.blocks[i]]=[state.blocks[i],state.blocks[i-1]]; renderBlocks(); }};
    down.onclick=()=>{ snapshotBlocksFromDOM(); if(i<state.blocks.length-1){ [state.blocks[i+1],state.blocks[i]]=[state.blocks[i],state.blocks[i+1]]; renderBlocks(); }};
    del.onclick=()=>{ snapshotBlocksFromDOM(); state.blocks.splice(i,1); renderBlocks(); };
    ctrls.append(up,down,del); box.append(ctrls);

    if (b.type==='nota'){
      const h = el('h3',{textContent:'Notación numérica'});
      const ta = el('textarea',{className:'mono', placeholder:'1 5 6 4 · ↓ ↓ ↑ ↑ ↓ ↑'});
      ta.value = b.value || '';
      ta.addEventListener('input', ()=>{ b.value = ta.value; });
      box.append(h, ta);
    }

    if (b.type==='tab'){
      const h = el('h3',{textContent:'Tablatura'});
      const tools = el('div',{className:'btnbar'});
      const btnEscribir = el('button',{className:'btn small'+(b.mode!=='image'?'':' ghost'), textContent:'Escribir'});
      const btnSubir    = el('button',{className:'btn small'+(b.mode==='image'?'':' ghost'), textContent:'Subir imagen'});
      const btnExpand   = el('button',{className:'btn small', textContent:'Pantalla completa'});
      tools.append(btnEscribir, btnSubir, btnExpand);

      const tpl4  = el('button',{className:'btn small', textContent:'Plantilla 4C'});
      const tpl8  = el('button',{className:'btn small', textContent:'Plantilla 8C'});
      const tpl12 = el('button',{className:'btn small', textContent:'Plantilla 12C'});
      const clr   = el('button',{className:'btn small ghost', textContent:'Limpiar'});
      tools.append(tpl4, tpl8, tpl12, clr);
      box.append(h, tools);

      const renderTabBody = ()=>{
        const old = box.querySelector('.tab-body'); if (old) old.remove();
        const body = el('div',{className:'tab-body'});
        if (b.mode==='image' && b.imgSrc){
          const wrap = el('div',{className:'img-wrap'});
          const img = el('img',{src:b.imgSrc, alt:'Tablatura'});
          wrap.append(img);
          const bar = el('div',{className:'btnbar'});
          const reup = el('button',{className:'btn small', textContent:'Cambiar imagen'});
          const clear= el('button',{className:'btn small ghost', textContent:'Quitar'});
          reup.onclick = async()=>{ const f = await pickFile('image/*'); if(f){ b.imgSrc = f.url; renderBlocks(); } };
          clear.onclick = ()=>{ b.imgSrc = ''; b.mode='text'; renderTabBody(); };
          bar.append(reup, clear);
          body.append(wrap, bar);
        } else {
          const ta = el('textarea',{className:'mono', style:'min-height:160px'});
          if(!b.value) b.value = tabTemplate(4,12);
          ta.value = b.value;
          const update = ()=>{ b.value = ta.value; autoGrowTA(ta, 160); };
          ta.addEventListener('input', update);
          setTimeout(()=> autoGrowTA(ta, 160), 0);
          tpl4.onclick  = ()=>{ ta.value = tabTemplate(4,12);  update(); };
          tpl8.onclick  = ()=>{ ta.value = tabTemplate(8,12);  update(); };
          tpl12.onclick = ()=>{ ta.value = tabTemplate(12,12); update(); };
          clr.onclick   = ()=>{ ta.value = ''; update(); };
          ta.addEventListener('dblclick', ()=> openTabFullscreen(b));
          btnExpand.onclick = ()=> openTabFullscreen(b);
          body.append(ta);
        }
        box.append(body);
      };

      btnEscribir.onclick = ()=>{ b.mode='text'; renderTabBody(); btnEscribir.classList.remove('ghost'); btnSubir.classList.add('ghost'); };
      btnSubir.onclick = async()=>{ const f = await pickFile('image/*'); if(!f) return; b.mode='image'; b.imgSrc=f.url; renderTabBody(); btnSubir.classList.remove('ghost'); btnEscribir.classList.add('ghost'); };

      if (!b.mode) b.mode='text';
      renderTabBody();
    }

    if (b.type==='cifrado'){
      const h = el('h3',{textContent:'Cifrado (letra + acordes)'}); box.append(h);
      const help = el('div',{className:'cifra-help', textContent:'Cifrado arriba · Letra abajo. Agrega las filas que necesites.'});
      const ed = el('div',{className:'cifra-editor'});
      if (!b.lines || !b.lines.length) b.lines = [{cifra:'', letra:''}];

      b.lines.forEach((ln, idx)=>{
        const row = el('div',{className:'cifra-row'});
        const inC = el('input',{type:'text', placeholder:'C  G/B  Am7  F', value: ln.cifra});
        const inL = el('input',{type:'text', placeholder:'Letra…', value: ln.letra});
        const rm  = el('button',{className:'btn small ghost', textContent:'Quitar'});
        inC.oninput = ()=>{ ln.cifra = inC.value; preview.textContent = buildPreview(); };
        inL.oninput = ()=>{ ln.letra = inL.value; preview.textContent = buildPreview(); };
        rm.onclick  = ()=>{ b.lines.splice(idx,1); renderBlocks(); };
        row.append(inC, inL, rm);
        ed.append(row);
      });
      const add = el('button',{className:'btn small', textContent:'Agregar línea'});
      add.onclick = ()=>{ b.lines.push({cifra:'', letra:''}); renderBlocks(); };
      const preview = el('pre',{className:'cifra-pre'});
      function buildPreview(){
        return (b.lines||[]).map(ln => (ln.cifra||'') + '\n' + (ln.letra||'')).join('\n');
      }
      preview.textContent = buildPreview();
      box.append(h, help, ed, add, preview);
    }

    if (b.type==='texto'){
      const h = el('h3',{textContent:'Notas / Explicación'});
      const rte = el('div',{className:'rte', contentEditable:'true', 'data-ph':'Escribe aquí tus notas…'});
      rte.innerHTML = b.html || '';
      bindPlainPaste(rte);
      rte.addEventListener('input', ()=>{ b.html = rte.innerHTML; });
      box.append(h, rte);
    }

    if (b.type==='imagen'){
      const h = el('h3',{textContent:'Imagen'}); box.append(h);
      if (b.imgSrc){
        const wrap = el('div',{className:'img-wrap'}); wrap.append(el('img',{src:b.imgSrc, alt:'Imagen'}));
        box.append(wrap);
      } else {
        const ph = el('div',{style:'border:1px dashed var(--border);border-radius:10px;padding:16px;text-align:center;color:#6b7280;'}); ph.textContent='No hay imagen. Usa “Subir imagen”.';
        box.append(ph);
      }
      const bar = el('div',{className:'btnbar'});
      const up  = el('button',{className:'btn small', textContent:b.imgSrc?'Cambiar imagen':'Subir imagen'});
      const clr = el('button',{className:'btn small ghost', textContent:'Quitar'});
      up.onclick = async()=>{ const f = await pickFile('image/*'); if(f){ b.imgSrc = f.url; renderBlocks(); } };
      clr.onclick = ()=>{ b.imgSrc=''; renderBlocks(); };
      bar.append(up, clr); box.append(bar);
    }

    if (b.type==='rasgueo'){
      const h = el('h3',{textContent:'Acompañamiento / Rasgueo'});
      const tools = el('div',{className:'rasg-toolbar'});
      const addDown = el('button',{className:'btn small', textContent:'↓'});
      const addUp   = el('button',{className:'btn small', textContent:'↑'});
      const addMute = el('button',{className:'btn small', textContent:'X'});
      const addRest = el('button',{className:'btn small ghost', textContent:'–'});
      const undoBtn = el('button',{className:'btn small ghost', textContent:'Deshacer'});
      const clearBtn= el('button',{className:'btn small ghost', textContent:'Limpiar'});
      tools.append(addDown, addUp, addMute, addRest, undoBtn, clearBtn);

      const pat = el('div',{className:'rasg-pattern'});
      const textOut = el('input',{type:'text', readOnly:true, style:'width:100%;margin-top:8px', value:(b.pattern||[]).join(' ') });

      function renderPattern(){
        pat.innerHTML=''; (b.pattern||[]).forEach((sym, idx)=>{
          const chip = el('div',{className:'rasg-chip', textContent:sym, title:'Click para eliminar'});
          chip.onclick = ()=>{ b.pattern.splice(idx,1); renderPattern(); };
          pat.append(chip);
        });
        textOut.value = (b.pattern||[]).join(' ');
      }
      function push(sym){ if(!b.pattern) b.pattern=[]; b.pattern.push(sym); renderPattern(); }

      addDown.onclick=()=> push('↓');
      addUp.onclick  =()=> push('↑');
      addMute.onclick=()=> push('X');
      addRest.onclick=()=> push('–');
      undoBtn.onclick=()=>{ if(b.pattern && b.pattern.length){ b.pattern.pop(); renderPattern(); } };
      clearBtn.onclick=()=>{ b.pattern=[]; renderPattern(); };

      renderPattern();
      const help = el('div',{className:'help', textContent:'Haz click en una flecha para retirarla. Copia el patrón si lo necesitas.'});
      box.append(h, tools, pat, help, textOut);
    }

    container.append(box);
  });

  $('#obj').innerText = state.objective || $('#obj').innerText;
  showOrHideObjective();
}

/* ===== UI acordes ===== */
function addSelectedChords(){
  const sel = $('#sel-chords');
  const toAdd = Array.from(sel.selectedOptions).map(o => o.value);
  toAdd.forEach(file=>{ if(!state.chords.includes(file)) state.chords.push(file); });
  renderChips(); renderBlocks();
}
function clearChords(){ state.chords = []; renderChips(); renderBlocks(); }
function removeChord(file){ state.chords = state.chords.filter(f => f !== file); renderChips(); renderBlocks(); }
function renderChips(){
  const wrap = $('#chips'); wrap.innerHTML = '';
  state.chords.forEach(file=>{
    const meta = CATALOG.find(c=>c.file===file);
    const chip = el('span',{className:'chip'});
    const name = el('span',{textContent: meta? meta.label : file});
    const x = el('button',{innerHTML:'✕', title:'Quitar'});
    x.onclick = ()=> removeChord(file);
    chip.append(name,x); wrap.append(chip);
  });
}

/* ===== barra ===== */
function addBlock(type){
  snapshotBlocksFromDOM();
  state.blocks.push({ type, value:'', html:'', imgSrc:'', mode:'text', pattern:[], lines:[] });
  renderBlocks();
}

function applyHeader(){
  snapshotBlocksFromDOM();
  const title = $('#inp-title').value.trim() || 'Título de la guía';
  const subtitle = $('#inp-subtitle').value.trim();
  $('#doc-title').textContent = title;
  $('#doc-subtitle').textContent = subtitle || '';
  const objetivo = $('#inp-obj').value.trim();
  if (objetivo) { $('#obj').innerText = objetivo; state.objective = objetivo; }
  showOrHideObjective();
  state.title = title; state.subtitle = $('#doc-subtitle').textContent;
  renderBlocks();
}

/* ===== construir clon imprimible ===== */
function buildPrintableNode(){
  const original = $('#doc');
  const clone = original.cloneNode(true);

  // Quitar controles y ayudas en el clon
  clone.querySelectorAll(
    '.editor-controls, .btnbar, .help, .rasg-toolbar, .chip button'
  ).forEach(n => n.remove());

  // Cifrado: eliminar editor y ayudas, dejar solo la salida final
  clone.querySelectorAll('.cifra-editor, .cifra-help').forEach(n => n.remove());

  // Si el <pre> trae varias líneas (varias estrofas), deja solo la última pareja "cifra + letra"
  clone.querySelectorAll('.cifra-pre').forEach(pre => {
    const parts = pre.textContent.split('\n').filter(s => s.trim() !== '');
    if (parts.length > 0) {
      // normalmente son pares (cifra / letra). Tomamos las últimas 2 si existen.
      const lastTwo = parts.slice(-2);
      pre.textContent = lastTwo.join('\n');
    }
  });

  // Rasgueo: quitar el input mirror y dejar chips más grandes por si el @media print no aplica
  clone.querySelectorAll('input[readonly]').forEach(n => n.remove());
  clone.querySelectorAll('.rasg-chip').forEach(chip => {
    chip.style.width = '52px';
    chip.style.height = '52px';
    chip.style.fontSize = '28px';
  });

  // Convertir textareas a <pre> (tab/nota/texto)
  clone.querySelectorAll('textarea').forEach(ta=>{
    const pre = document.createElement('pre');
    pre.className = 'mono';
    pre.style.whiteSpace = 'pre-wrap';
    pre.style.border = '1px solid var(--border)';
    pre.style.borderRadius = '8px';
    pre.style.padding = '10px';
    pre.textContent = ta.value || '';
    ta.replaceWith(pre);
  });

  // Asegurar padding con membretes
  const inner = clone.querySelector('.page-inner');
  if (inner){
    inner.style.paddingTop = 'calc(var(--margin) + var(--header-h) + 6mm)';
    inner.style.paddingBottom = 'calc(var(--margin) + var(--footer-h) + 6mm)';
  }

  // Montar el clon fuera de pantalla
  const root = document.createElement('div');
  root.className = 'print-root';
  root.appendChild(clone);
  document.body.appendChild(root);
  return {root, node: clone};
}

/* ===== exportar ===== */
async function tryDownloadPDF(){
  try{
    snapshotBlocksFromDOM();

    // construir clon limpio
    const {root, node} = buildPrintableNode();

    const opt = {
      margin:0,
      filename: (state.title || 'guia') + '.pdf',
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, allowTaint: true, logging: false,
                     windowWidth: document.documentElement.scrollWidth },
      jsPDF: { unit: 'mm', format: 'letter', orientation: 'portrait' },
      pagebreak: { mode: ['css','avoid-all','legacy'] }
    };
    await html2pdf().from(node).set(opt).save();
    root.remove();
  } catch (err){
    console.error('Export error:', err);
    window.print(); // fallback
  }
}

/* ===== eventos ===== */
$('#btn-apply').addEventListener('click', applyHeader);
$('#btn-add-chords').addEventListener('click', e=>{ e.preventDefault(); addSelectedChords(); });
$('#btn-clear-chords').addEventListener('click', e=>{ e.preventDefault(); clearChords(); });
$('#btn-print').addEventListener('click', e=>{ e.preventDefault(); tryDownloadPDF(); });
document.querySelectorAll('[data-add]').forEach(btn=>{
  btn.addEventListener('click', e=>{ e.preventDefault(); addBlock(btn.getAttribute('data-add')); });
});
$('#obj').addEventListener('input', ()=>{ state.objective = $('#obj').innerText; showOrHideObjective(); });

/* ===== init ===== */
(function init(){
  renderChips(); renderBlocks();
  $('#doc-title').textContent = 'Título de la guía'; showOrHideObjective();

  // membretes (con fallback de nombre con espacio)
  const sup = new Image(); sup.src = "Membrete superior.png";
  sup.onerror = ()=>{ sup.src = "./Membrete%20superior.png"; };
  $('#img-sup').src = sup.src;
  const inf = new Image(); inf.src = "Membrete inferior.png";
  inf.onerror = ()=>{ inf.src = "./Membrete%20inferior.png"; };
  $('#img-inf').src = inf.src;

  // pega sin formato en Objetivo
  bindPlainPaste(document.getElementById('obj'));
  showOrHideObjective();
})();
