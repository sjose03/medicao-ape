(() => {
  // logic.js
  var GLM = {
    service: "02a6c0d0-0451-4000-b000-fb3210111989",
    char: "02a6c0d1-0451-4000-b000-fb3210111989",
    enable: [192, 85, 2, 1, 0, 26]
  };
  var TOL = { repeticao: 2, diagonal: 10, maquete: 30, planeza: 3 };
  function parseGlm(data) {
    const b = data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset || 0, data.byteLength);
    if (b.length < 11 || b[0] !== 192 || b[1] !== 85 || b[2] !== 16 || b[3] !== 6)
      return null;
    const m = new DataView(b.buffer, b.byteOffset, b.byteLength).getFloat32(7, true);
    if (!Number.isFinite(m) || m <= 0)
      return null;
    return Math.round(m * 1000);
  }
  var nums = (a) => (a || []).filter((v) => Number.isFinite(v));
  var media = (a) => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
  var cm = (mm) => (Math.abs(mm) / 10).toFixed(1).replace(".", ",") + " cm";
  var CAMPOS = [
    { id: "larg", nome: "Largura", leituras: 2 },
    { id: "comp", nome: "Comprimento", leituras: 2 },
    { id: "diag1", nome: "Diagonal 1", leituras: 1 },
    { id: "diag2", nome: "Diagonal 2", leituras: 1 },
    { id: "pd", nome: "Pé-direito", leituras: 2 }
  ];
  function checkRoom(amb, med) {
    const issues = [], valores = {};
    const add = (campo, nivel, msg) => issues.push({ campo, nivel, msg });
    for (const c of CAMPOS) {
      const l = nums(med[c.id]);
      if (!l.length)
        continue;
      valores[c.id] = media(l);
      if (l.length < c.leituras)
        add(c.id, "pendente", c.nome + ": falta a " + (l.length + 1) + "ª leitura");
      const spread = Math.max(...l) - Math.min(...l);
      if (l.length > 1 && spread > TOL.repeticao)
        add(c.id, "aviso", c.nome + ": leituras diferem " + spread + " mm — meça de novo");
    }
    for (const k of ["larg", "comp"]) {
      if (valores[k] != null && amb && amb[k]) {
        const d = valores[k] - amb[k];
        if (Math.abs(d) > TOL.maquete)
          add(k, "info", (k === "larg" ? "Largura" : "Comprimento") + " " + (d > 0 ? "maior" : "menor") + " que a maquete em " + cm(d) + " — vou atualizar o projeto");
      }
    }
    const { larg, comp, diag1, diag2, pd } = valores;
    if (larg != null && comp != null) {
      const esperado = Math.hypot(larg, comp);
      for (const k of ["diag1", "diag2"]) {
        if (valores[k] != null && Math.abs(valores[k] - esperado) > 2 * TOL.diagonal)
          add(k, "aviso", "Diagonal " + k.slice(-1) + " não bate com os lados (" + cm(valores[k] - esperado) + ") — confira a medida ou se o ambiente não é retangular");
      }
    }
    if (diag1 != null && diag2 != null && Math.abs(diag1 - diag2) > TOL.diagonal)
      add("esquadro", "aviso", "Diagonais diferem " + Math.round(Math.abs(diag1 - diag2)) + " mm — ambiente fora de esquadro (avise o marceneiro)");
    if (pd != null && pd < 2500)
      add("pd", "erro", "Pé-direito de " + (pd / 1000).toFixed(2).replace(".", ",") + " m, abaixo de 2,50 m");
    const completo = CAMPOS.every((c) => nums(med[c.id]).length >= c.leituras);
    return { valores, issues, completo };
  }
  function floorMap(pts, espac = 1000) {
    const ok = pts.filter((p) => Number.isFinite(p.r));
    if (!ok.length)
      return { pontos: [], alertas: [], amplitude: 0, litros: 0 };
    const min = Math.min(...ok.map((p) => p.r)), max = Math.max(...ok.map((p) => p.r));
    const at = new Map(ok.map((p) => [p.i + "," + p.j, p.r]));
    const alertas = [];
    for (const p of ok) {
      for (const [di, dj] of [[0, 1], [1, 0]]) {
        const a = at.get(p.i - di + "," + (p.j - dj)), b = at.get(p.i + di + "," + (p.j + dj));
        if (a == null || b == null)
          continue;
        const desvio = Math.round((p.r - (a + b) / 2) * 10) / 10;
        if (Math.abs(desvio) > TOL.planeza && !alertas.some((x) => x.i === p.i && x.j === p.j))
          alertas.push({ i: p.i, j: p.j, desvio: Math.abs(desvio), tipo: desvio > 0 ? "baixo" : "alto" });
      }
    }
    alertas.sort((a, b) => b.desvio - a.desvio);
    const fica = [];
    for (const a of alertas)
      if (!fica.some((f) => f.tipo !== a.tipo && Math.abs(f.i - a.i) + Math.abs(f.j - a.j) === 1))
        fica.push(a);
    alertas.length = 0;
    alertas.push(...fica);
    const area = ok.length * (espac / 1000) ** 2;
    const litros = Math.round(media(ok.map((p) => p.r - min)) * area * 10) / 10;
    return { pontos: ok.map((p) => ({ ...p, rel: p.r - min })), alertas, amplitude: max - min, litros };
  }
  function soleira(rPorc, rContra) {
    const diff = rContra - rPorc;
    const nivel = diff >= 15 && diff <= 20 ? "ok" : "aviso";
    const msg = nivel === "ok" ? "Desnível de " + diff + " mm: o porcelanato novo empata" : diff < 15 ? "Só " + diff + " mm: o piso novo vai ficar mais alto (degrau)" : diff + " mm: vai precisar de enchimento ou argamassa extra";
    return { diff, nivel, msg };
  }
  function caimento(rRalo, rLonge, dist, min = 0.5, max = 1.5) {
    const pct = Math.round((rRalo - rLonge) / dist * 1000) / 10;
    const nivel = pct < 0 ? "erro" : pct >= min && pct <= max ? "ok" : "aviso";
    const msg = pct < 0 ? "A água corre para longe do ralo (" + pct + "%)" : nivel === "ok" ? "Caimento de " + pct + "% para o ralo" : "Caimento de " + pct + "%, fora de " + min + " a " + max + "%";
    return { pct, nivel, msg };
  }
  function decidirSync(local, remoto) {
    const l = local && local.atualizado, r = remoto && remoto.versao != null ? remoto.atualizado : null;
    if (!l && !r)
      return "igual";
    if (!r)
      return "subir";
    if (!l)
      return "baixar";
    return l > r ? "subir" : l < r ? "baixar" : "igual";
  }

  // dados.js
  var AMBIENTES = [
    {
      id: "sala",
      nome: "Sala de estar e jantar",
      larg: 2620,
      comp: 4140
    },
    {
      id: "cozinha",
      nome: "Cozinha",
      larg: 1610,
      comp: 2850
    },
    {
      id: "entrada",
      nome: "Hall de entrada",
      larg: 1610,
      comp: 960
    },
    {
      id: "servico",
      nome: "Lavanderia",
      larg: 1610,
      comp: 2700
    },
    {
      id: "corredor",
      nome: "Corredor",
      larg: 2480,
      comp: 960
    },
    {
      id: "banho_social",
      nome: "Banho social",
      larg: 2480,
      comp: 1350
    },
    {
      id: "banho_suite",
      nome: "Banho suíte",
      larg: 2500,
      comp: 1350
    },
    {
      id: "escritorio",
      nome: "Escritório",
      larg: 2480,
      comp: 3120
    },
    {
      id: "suite",
      nome: "Suíte",
      larg: 2500,
      comp: 3080
    },
    {
      id: "varanda",
      nome: "Varanda da sala",
      larg: 2620,
      comp: 2370
    },
    {
      id: "varanda2",
      nome: "Varanda do escritório",
      larg: 2480,
      comp: 1080
    },
    {
      id: "varanda_suite",
      nome: "Varanda da suíte",
      larg: 2500,
      comp: 2080
    }
  ];
  var CRITICAS = [
    {
      id: "c0",
      nome: "Parede do bar: largura livre"
    },
    {
      id: "c1",
      nome: "Nicho da geladeira: largura"
    },
    {
      id: "c2",
      nome: "Nicho da geladeira: profundidade"
    },
    {
      id: "c3",
      nome: "Nicho da geladeira: altura"
    },
    {
      id: "c4",
      nome: "Bancada da cozinha: comprimento"
    },
    {
      id: "c5",
      nome: "Bancada da cozinha: altura"
    },
    {
      id: "c6",
      nome: "Parede do guarda-roupa (suíte): largura"
    },
    {
      id: "c7",
      nome: "Parede do guarda-roupa (suíte): altura"
    },
    {
      id: "c8",
      nome: "Parede da estante (escritório): largura"
    },
    {
      id: "c9",
      nome: "Vão da sacada da sala: largura embaixo"
    },
    {
      id: "c10",
      nome: "Vão da sacada da sala: largura no meio"
    },
    {
      id: "c11",
      nome: "Vão da sacada da sala: largura em cima"
    },
    {
      id: "c12",
      nome: "Vão da sacada da sala: altura esquerda"
    },
    {
      id: "c13",
      nome: "Vão da sacada da sala: altura centro"
    },
    {
      id: "c14",
      nome: "Vão da sacada da sala: altura direita"
    },
    {
      id: "c15",
      nome: "Mureta da sacada: altura"
    }
  ];

  // app.js
  var KEY = "medicao1607-v1";
  var S = Object.assign({ amb: {}, crit: {}, piso: {}, testes: [], ativo: null, aba: "amb" }, JSON.parse(localStorage.getItem(KEY) || "{}"));
  var API = "https://medicao-ape-api.jose-petrolio0308.workers.dev/v1/ape-1607";
  var TKEY = "medicao1607-token";
  {
    const m = location.hash.match(/[#&]t=([0-9a-f]{64})/);
    if (m) {
      localStorage.setItem(TKEY, m[1]);
      history.replaceState(null, "", location.pathname + location.search);
    }
  }
  var token = () => localStorage.getItem(TKEY);
  var dadosDe = (s) => ({ amb: s.amb, crit: s.crit, piso: s.piso, testes: s.testes });
  var N = { estado: token() ? "…" : "sem token", hora: null, versao: null, timer: null };
  async function api(path = "", opt = {}) {
    const r = await fetch(API + path, { ...opt, headers: { Authorization: "Bearer " + token(), "Content-Type": "application/json", ...opt.headers || {} } });
    if (!r.ok)
      throw new Error(r.status === 401 ? "token inválido" : "HTTP " + r.status);
    return r.json();
  }
  function marcaNuvem(estado, extra) {
    Object.assign(N, { estado }, extra || {});
    const el = document.getElementById("nuvem");
    if (el)
      el.textContent = textoNuvem();
  }
  var textoNuvem = () => "☁ " + (N.estado === "salvo" ? "salvo " + N.hora + (N.versao ? " · v" + N.versao : "") : N.estado);
  async function subir() {
    if (!token())
      return marcaNuvem("sem token");
    if (!navigator.onLine)
      return marcaNuvem("pendente (sem internet)");
    try {
      marcaNuvem("salvando…");
      const r = await api("", { method: "PUT", body: JSON.stringify({ atualizado: S.atualizado, dados: dadosDe(S) }) });
      marcaNuvem("salvo", { hora: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }), versao: r.versao });
    } catch (e) {
      marcaNuvem("pendente (" + e.message + ")");
      clearTimeout(N.timer);
      N.timer = setTimeout(subir, 30000);
    }
  }
  function agendarSubida() {
    clearTimeout(N.timer);
    N.timer = setTimeout(subir, 2000);
  }
  async function sincronizar() {
    if (!token())
      return marcaNuvem("sem token");
    try {
      marcaNuvem("conferindo…");
      const remoto = await api();
      const acao = decidirSync(S, remoto);
      if (acao === "baixar") {
        if (S.atualizado)
          localStorage.setItem(KEY + "-antes-de-baixar", JSON.stringify(S));
        Object.assign(S, remoto.dados, { atualizado: remoto.atualizado, _ultimo: JSON.stringify(remoto.dados) });
        localStorage.setItem(KEY, JSON.stringify(S));
        render();
        marcaNuvem("salvo", { hora: "baixado", versao: remoto.versao });
      } else if (acao === "subir")
        await subir();
      else
        marcaNuvem("salvo", { hora: "em dia", versao: remoto.versao });
    } catch (e) {
      marcaNuvem("pendente (" + e.message + ")");
    }
  }
  window.addEventListener("online", () => subir());
  var save = () => {
    const d = JSON.stringify(dadosDe(S));
    if (d !== S._ultimo) {
      S._ultimo = d;
      S.atualizado = new Date(Math.max(Date.now(), Date.parse(S.atualizado || 0) + 1)).toISOString();
      agendarSubida();
    }
    localStorage.setItem(KEY, JSON.stringify(S));
  };
  var $ = (s, el = document) => el.querySelector(s);
  var h = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  var fmt = (mm) => mm == null ? "—" : (mm / 1000).toFixed(3).replace(".", ",") + " m";
  var device = null;
  async function conectar() {
    if (!navigator.bluetooth) {
      status("Este navegador não tem Bluetooth. No iPhone, abra no app Bluefy.", "erro");
      return;
    }
    try {
      device = await navigator.bluetooth.requestDevice({ filters: [{ services: [GLM.service] }], optionalServices: [GLM.service] });
      device.addEventListener("gattserverdisconnected", () => {
        status("Trena desconectada — toque em Conectar", "aviso");
        render();
      });
      const srv = await device.gatt.connect();
      const ch = await (await srv.getPrimaryService(GLM.service)).getCharacteristic(GLM.char);
      ch.addEventListener("characteristicvaluechanged", (e) => {
        const mm = parseGlm(e.target.value);
        if (mm)
          receber(mm);
      });
      await ch.startNotifications();
      await ch.writeValueWithResponse(new Uint8Array(GLM.enable)).catch(() => ch.writeValue(new Uint8Array(GLM.enable)));
      status("Trena conectada: " + (device.name || "Bosch GLM") + ". Meça e o valor cai no campo destacado.", "ok");
    } catch (e) {
      status("Não conectou: " + e.message, "erro");
    }
  }
  function status(msg, nivel = "") {
    const el = $("#status");
    el.textContent = msg;
    el.className = "status " + nivel;
  }
  function alvos() {
    const l = [];
    for (const a of AMBIENTES)
      for (const c of CAMPOS)
        l.push({ grupo: "amb", id: a.id, campo: c.id, max: c.leituras });
    for (const c of CRITICAS)
      l.push({ grupo: "crit", id: c.id, campo: "v", max: 2 });
    return l;
  }
  var keyOf = (t) => t.grupo + "|" + t.id + "|" + t.campo;
  function leituras(t) {
    const g = S[t.grupo][t.id] ||= {};
    return g[t.campo] ||= [];
  }
  function receber(mm) {
    $("#ultima").textContent = fmt(mm);
    const ae = document.activeElement;
    if (ae && ["cR", "cL", "cD", "sP", "sC"].includes(ae.id)) {
      ae.value = mm;
      return;
    }
    if (!S.ativo) {
      status("Medida recebida (" + fmt(mm) + "), mas nenhum campo está selecionado. Toque num campo.", "aviso");
      return;
    }
    const lista = alvos(), k = lista.findIndex((t) => keyOf(t) === S.ativo);
    const t = lista[k];
    const l = leituras(t);
    l.push(mm);
    if (l.length >= t.max) {
      const prox = lista.slice(k + 1).find((x) => leituras(x).length < x.max);
      S.ativo = prox ? keyOf(prox) : null;
    }
    if (navigator.vibrate)
      navigator.vibrate(30);
    save();
    render();
  }
  window.__receber = receber;
  var tagNivel = { ok: "ok", info: "info", aviso: "aviso", erro: "erro", pendente: "pend" };
  function campoHtml(t, nome) {
    const l = leituras(t), k = keyOf(t), ativo = S.ativo === k;
    const chips = l.map((v, n) => '<button class="chip" data-del="' + k + '" data-n="' + n + '" title="apagar">' + fmt(v) + " ✕</button>").join("");
    return '<div class="campo' + (ativo ? " ativo" : "") + (l.length >= t.max ? " cheio" : "") + '" data-k="' + k + '">' + '<div class="cn">' + h(nome) + " <small>" + l.length + "/" + t.max + "</small></div>" + '<div class="cv">' + chips + '<input inputmode="numeric" placeholder="mm" data-man="' + k + '"></div></div>';
  }
  function telaAmb() {
    return AMBIENTES.map((a) => {
      const med = S.amb[a.id] || {};
      const r = checkRoom(a, med);
      const issues = r.issues.map((i) => '<li class="' + tagNivel[i.nivel] + '">' + h(i.msg) + "</li>").join("");
      const n = CAMPOS.filter((c) => (med[c.id] || []).length >= c.leituras).length;
      return '<details class="card"' + (S.ativo && S.ativo.startsWith("amb|" + a.id + "|") ? " open" : "") + "><summary><b>" + h(a.nome) + '</b><span class="prog ' + (r.completo ? "ok" : "") + '">' + n + "/" + CAMPOS.length + "</span>" + (r.issues.some((i) => i.nivel === "aviso" || i.nivel === "erro") ? ' <span class="dot"></span>' : "") + "</summary>" + '<p class="maq">Na maquete: ' + fmt(a.larg) + " × " + fmt(a.comp) + "</p>" + CAMPOS.map((c) => campoHtml({ grupo: "amb", id: a.id, campo: c.id, max: c.leituras }, c.nome)).join("") + (issues ? '<ul class="issues">' + issues + "</ul>" : r.completo ? '<ul class="issues"><li class="ok">Tudo conferido</li></ul>' : "") + "</details>";
    }).join("");
  }
  function telaCrit() {
    return '<div class="card">' + CRITICAS.map((c) => {
      const t = { grupo: "crit", id: c.id, campo: "v", max: 2 };
      const l = leituras(t);
      const sp = l.length > 1 ? Math.max(...l) - Math.min(...l) : 0;
      return campoHtml(t, c.nome) + (sp > 2 ? '<p class="aviso mini">Leituras diferem ' + sp + " mm — meça de novo</p>" : "");
    }).join("") + "</div>";
  }
  function telaPiso() {
    const a = S.pisoAmb || "sala";
    const amb = AMBIENTES.find((x) => x.id === a);
    const g = S.piso[a] ||= { linhas: Math.max(2, Math.round(amb.comp / 1000) + 1), cols: Math.max(2, Math.round(amb.larg / 1000) + 1), r: {} };
    const pts = [];
    for (let i = 0;i < g.linhas; i++)
      for (let j = 0;j < g.cols; j++)
        pts.push({ i, j, r: g.r[i + "," + j] });
    const m = floorMap(pts.map((p) => ({ ...p, r: p.r === undefined || p.r === "" ? NaN : +p.r })));
    const rel = new Map(m.pontos.map((p) => [p.i + "," + p.j, p.rel]));
    const al = new Map(m.alertas.map((x) => [x.i + "," + x.j, x]));
    let grade = '<table class="grade">';
    for (let i = 0;i < g.linhas; i++) {
      grade += "<tr>";
      for (let j = 0;j < g.cols; j++) {
        const k = i + "," + j, v = rel.get(k), x = al.get(k);
        const cor = v == null ? "" : "background:hsl(" + (200 - Math.min(1, v / Math.max(6, m.amplitude)) * 200) + ",70%,85%)";
        grade += '<td style="' + cor + '" class="' + (x ? "alerta" : "") + '"><input inputmode="numeric" data-piso="' + k + '" value="' + (g.r[k] ?? "") + '" placeholder="' + (i + 1) + "·" + (j + 1) + '">' + (v != null ? "<small>+" + v + "</small>" : "") + "</td>";
      }
      grade += "</tr>";
    }
    grade += "</table>";
    const res = m.pontos.length ? '<ul class="issues"><li class="' + (m.alertas.length ? "aviso" : "ok") + '">' + (m.alertas.length ? m.alertas.length + " ponto(s) fora de 3 mm em 2 m: " + m.alertas.map((x) => "linha " + (x.i + 1) + "·col " + (x.j + 1) + " (" + String(x.desvio).replace(".", ",") + " mm " + (x.tipo === "baixo" ? "abaixo" : "acima") + ")").join(", ") : "Planeza dentro de 3 mm em 2 m") + "</li>" + '<li class="info">Diferença total no ambiente: ' + m.amplitude + " mm (inclui inclinação geral)</li>" + (m.amplitude > 0 ? '<li class="info">Autonivelante para nivelar pelo ponto mais alto: ~' + String(m.litros).replace(".", ",") + " L</li>" : "") + "</ul>" : "";
    return '<div class="card"><p>Nível a laser no tripé, linha horizontal fixa. Em cada ponto da grade (a cada 1 m), meça da <b>borda de baixo da linha</b> até o chão com a trena de fita e digite em mm. Número maior = chão mais baixo.</p>' + '<label>Ambiente <select id="pisoAmb">' + AMBIENTES.map((x) => '<option value="' + x.id + '"' + (x.id === a ? " selected" : "") + ">" + h(x.nome) + "</option>").join("") + "</select></label> " + '<label>Linhas <input id="pisoL" type="number" min="2" max="10" value="' + g.linhas + '"></label> <label>Colunas <input id="pisoC" type="number" min="2" max="10" value="' + g.cols + '"></label>' + '<p class="mini">Linha 1 = parede da porta; coluna 1 = à esquerda de quem entra.</p>' + grade + res + "</div>";
  }
  function telaTestes() {
    const lista = S.testes.map((t, n) => '<li class="' + tagNivel[t.res.nivel] + '"><b>' + h(t.local) + "</b> · " + h(t.res.msg) + ' <button class="x" data-tdel="' + n + '">✕</button></li>').join("");
    return '<div class="card"><h3>Soleira (porcelanato existente × contrapiso)</h3><p class="mini">Com o laser fixo, leia na peça de porcelanato e no contrapiso logo ao lado.</p>' + '<input id="sLocal" placeholder="Local (ex.: porta do banho social)"><div class="row"><input id="sP" inputmode="numeric" placeholder="Leitura porcelanato (mm)"><input id="sC" inputmode="numeric" placeholder="Leitura contrapiso (mm)"></div><button id="sOk">Calcular e salvar</button></div>' + '<div class="card"><h3>Caimento para o ralo</h3><p class="mini">Leitura ao lado do ralo, leitura no ponto mais longe e a distância entre eles (a trena a laser preenche a distância se o campo estiver selecionado).</p>' + '<input id="cLocal" placeholder="Local (ex.: box suíte)"><div class="row"><input id="cR" inputmode="numeric" placeholder="Ao lado do ralo (mm)"><input id="cL" inputmode="numeric" placeholder="Ponto longe (mm)"><input id="cD" inputmode="numeric" placeholder="Distância (mm)"></div>' + '<label class="mini"><input type="checkbox" id="cBox"> É box (aceita 1 a 2%)</label><button id="cOk">Calcular e salvar</button></div>' + (lista ? '<div class="card"><h3>Resultados</h3><ul class="issues">' + lista + "</ul></div>" : "");
  }
  function telaExport() {
    const nAmb = AMBIENTES.filter((a) => checkRoom(a, S.amb[a.id] || {}).completo).length;
    const nCrit = CRITICAS.filter((c) => ((S.crit[c.id] || {}).v || []).length >= 2).length;
    return '<div class="card"><p>Ambientes completos: <b>' + nAmb + "/" + AMBIENTES.length + "</b> · Medidas críticas: <b>" + nCrit + "/" + CRITICAS.length + "</b> · Grades de piso: <b>" + Object.keys(S.piso).length + "</b> · Testes: <b>" + S.testes.length + "</b></p>" + '<button id="exShare">Compartilhar arquivo (JSON)</button> <button id="exCopy">Copiar JSON</button> <button id="exCsv">Copiar CSV</button>' + '<p class="mini">Mande o JSON para o Claude: com ele eu atualizo a maquete, o orçamento e a ficha do marceneiro.</p>' + '</div><div class="card"><h3>Backup na nuvem</h3><p>Estado: <b id="nuvem2">' + h(textoNuvem()) + "</b></p>" + '<p class="mini">Cada alteração é salva sozinha na nuvem em ~2 s (Cloudflare), e cada salvamento vira uma versão nova: nada se perde. Sem internet, fica pendente e sobe quando a conexão voltar.</p>' + '<button id="nuSync">Sincronizar agora</button> <button id="nuHist">Ver versões</button><div id="nuLista"></div>' + (token() ? "" : '<p class="aviso mini">Este aparelho ainda não tem o token. Abra o link com o token que o Claude te passou.</p>') + '<hr><button id="exClear" class="perigo">Apagar todas as medições deste aparelho</button></div>';
  }
  function exportJson() {
    const amb = Object.fromEntries(AMBIENTES.map((a) => [a.id, { medidas: S.amb[a.id] || {}, ...checkRoom(a, S.amb[a.id] || {}) }]));
    const crit = Object.fromEntries(CRITICAS.map((c) => [c.nome, (S.crit[c.id] || {}).v || []]));
    const piso = Object.fromEntries(Object.entries(S.piso).map(([k, g]) => [k, { ...g, resultado: floorMap(Object.entries(g.r).filter(([, v]) => v !== "").map(([ij, v]) => {
      const [i, j] = ij.split(",").map(Number);
      return { i, j, r: +v };
    })) }]));
    return JSON.stringify({ apartamento: "1607", gerado: new Date().toISOString(), ambientes: amb, criticas: crit, piso, testes: S.testes }, null, 1);
  }
  function exportCsv() {
    const l = ["grupo;item;campo;leituras_mm;media_mm"];
    for (const a of AMBIENTES)
      for (const c of CAMPOS) {
        const v = (S.amb[a.id] || {})[c.id] || [];
        if (v.length)
          l.push(["ambiente", a.nome, c.nome, v.join("|"), Math.round(v.reduce((s, x) => s + x, 0) / v.length)].join(";"));
      }
    for (const c of CRITICAS) {
      const v = (S.crit[c.id] || {}).v || [];
      if (v.length)
        l.push(["critica", c.nome, "", v.join("|"), Math.round(v.reduce((s, x) => s + x, 0) / v.length)].join(";"));
    }
    return l.join(`
`);
  }
  function render() {
    document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("on", b.dataset.aba === S.aba));
    const t = { amb: telaAmb, crit: telaCrit, piso: telaPiso, testes: telaTestes, exp: telaExport }[S.aba]();
    $("#tela").innerHTML = t;
    const n2 = document.getElementById("nuvem2");
    if (n2)
      n2.textContent = textoNuvem();
    $("#conn").textContent = device && device.gatt.connected ? "Trena conectada" : "Conectar trena";
    $("#conn").classList.toggle("on", !!(device && device.gatt.connected));
    const at = S.ativo ? document.querySelector('[data-k="' + S.ativo + '"]') : null;
    $("#alvo").textContent = at ? "Medindo: " + (at.closest("details")?.querySelector("summary b")?.textContent || "Crítica") + " · " + at.querySelector(".cn").firstChild.textContent.trim() : "Toque num campo para medir";
  }
  document.addEventListener("click", async (e) => {
    const el = e.target;
    if (el.closest("nav button")) {
      S.aba = el.closest("nav button").dataset.aba;
      save();
      render();
      return;
    }
    if (el.id === "conn")
      return conectar();
    if (el.dataset.del) {
      const [g, id, c] = el.dataset.del.split("|");
      S[g][id][c].splice(+el.dataset.n, 1);
      save();
      render();
      return;
    }
    if (el.dataset.tdel) {
      S.testes.splice(+el.dataset.tdel, 1);
      save();
      render();
      return;
    }
    const campo = el.closest(".campo");
    if (campo && el.tagName !== "INPUT") {
      S.ativo = S.ativo === campo.dataset.k ? null : campo.dataset.k;
      save();
      render();
      return;
    }
    if (el.id === "sOk") {
      const p = +$("#sP").value, c = +$("#sC").value;
      if (p && c) {
        S.testes.push({ tipo: "soleira", local: $("#sLocal").value || "Soleira", p, c, res: soleira(p, c) });
        save();
        render();
      }
      return;
    }
    if (el.id === "cOk") {
      const r = +$("#cR").value, l = +$("#cL").value, d = +$("#cD").value, box = $("#cBox").checked;
      if (r && l && d) {
        S.testes.push({ tipo: "caimento", local: $("#cLocal").value || "Caimento", r, l, d, res: box ? caimento(r, l, d, 1, 2) : caimento(r, l, d) });
        save();
        render();
      }
      return;
    }
    if (el.id === "exShare") {
      const f = new File([exportJson()], "medicao-1607.json", { type: "application/json" });
      if (navigator.canShare && navigator.canShare({ files: [f] }))
        await navigator.share({ files: [f], title: "Medição 1607" }).catch(() => {});
      else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(f);
        a.download = f.name;
        a.click();
      }
      return;
    }
    if (el.id === "exCopy") {
      await navigator.clipboard.writeText(exportJson());
      status("JSON copiado", "ok");
      return;
    }
    if (el.id === "exCsv") {
      await navigator.clipboard.writeText(exportCsv());
      status("CSV copiado", "ok");
      return;
    }
    if (el.id === "nuSync") {
      await sincronizar();
      render();
      return;
    }
    if (el.id === "nuHist") {
      try {
        const { versoes } = await api("/historico");
        $("#nuLista").innerHTML = '<ul class="issues">' + versoes.slice(0, 30).map((v) => "<li>v" + v.versao + " · " + new Date(v.criado).toLocaleString("pt-BR") + ' <button class="x" data-rest="' + v.versao + '">restaurar</button></li>').join("") + "</ul>";
      } catch (e) {
        status("Não consegui ler as versões: " + e.message, "erro");
      }
      return;
    }
    if (el.dataset.rest && confirm("Trocar as medições deste aparelho pela versão " + el.dataset.rest + "? (a versão atual continua salva na nuvem)")) {
      const r = await api("/" + el.dataset.rest);
      Object.assign(S, r.dados);
      S._ultimo = null;
      save();
      render();
      status("Versão " + el.dataset.rest + " restaurada", "ok");
      return;
    }
    if (el.id === "exClear" && confirm("Apagar todas as medições deste aparelho?")) {
      localStorage.removeItem(KEY);
      location.reload();
    }
  });
  document.addEventListener("change", (e) => {
    const el = e.target;
    if (el.dataset.man) {
      const v = Math.round(+String(el.value).replace(",", "."));
      if (v > 0) {
        S.ativo = el.dataset.man;
        receber(v);
      }
      return;
    }
    if (el.dataset.piso) {
      const a = S.pisoAmb || "sala";
      S.piso[a].r[el.dataset.piso] = el.value === "" ? "" : +el.value;
      save();
      render();
      const nx = document.querySelector('[data-piso="' + el.dataset.piso + '"]')?.closest("td")?.nextElementSibling?.querySelector("input");
      nx && nx.focus();
      return;
    }
    if (el.id === "pisoAmb") {
      S.pisoAmb = el.value;
      save();
      render();
      return;
    }
    if (el.id === "pisoL" || el.id === "pisoC") {
      const a = S.pisoAmb || "sala";
      S.piso[a][el.id === "pisoL" ? "linhas" : "cols"] = Math.min(10, Math.max(2, +el.value));
      save();
      render();
    }
  });
  document.addEventListener("focusin", (e) => {
    if (["cR", "cL", "cD", "sP", "sC"].includes(e.target.id))
      S.campoTeste = e.target.id;
  });
  if (new URLSearchParams(location.search).has("sim")) {
    window.__app = { sincronizar, S, N };
  }
  if (new URLSearchParams(location.search).has("sim")) {
    const b = document.createElement("button");
    b.textContent = "Simular medida";
    b.onclick = () => receber(Math.round(1000 + Math.random() * 3000));
    $("header").append(b);
  }
  if (!navigator.bluetooth)
    status("No iPhone, abra este endereço no app Bluefy para conectar a trena. Dá para digitar as medidas mesmo sem trena.", "aviso");
  render();
  sincronizar();
})();
