
const express = require("express"), http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 3000;
const FILE = path.join(__dirname, "games.json");

/* ===== Konstanten ===== */
const ROLES = ["Normalspieler", "Investor", "Bankdirektor", "Polizeichef", "Bürgermeister", "Journalist", "Rechtsanwalt"];
const BASE = { "Normalspieler": 1000, "Investor": 4000, "Bankdirektor": 9000, "Polizeichef": 4500, "Bürgermeister": 8000, "Journalist": 6000, "Rechtsanwalt": 6000 };
const START_CASH = 10000, BANK_START = 3000000, APPROVAL_LIMIT = 10000, MAX_PLAYERS = 10, CONTROLS_PER_ROUND = 2, SWAP_LIMIT = 2000, MAX_SALARY_NORMAL = 10000;

const CO = [["NOVA","Nova Energie","Energie",120,.035],["SOLR","Solaris Netz","Energie",45,.07],["PETR","Petra Öl","Energie",85,.04],["BYTE","ByteWerk","Technologie",210,.055],["CLDX","Cloudnine","Technologie",150,.05],["CHIP","Chipforge","Technologie",95,.08],["STRM","StreamBox","Technologie",75,.06],["CBDX","CBD Finanz","Finanzen",200,.04],["METB","Metropolitan Bank","Finanzen",130,.04],["AEGI","Aegis Versicherung","Finanzen",90,.025],["VITA","Vita Klinik","Gesundheit",95,.03],["PHRM","Pharmanova","Gesundheit",175,.07],["MEDI","MediTech","Gesundheit",60,.07],["FRSH","FreshMarkt","Konsum",55,.025],["LUXE","Maison Luxe","Konsum",300,.05],["DAYS","Daily Goods","Konsum",40,.025],["GRND","Grand Hotel Central","Konsum",160,.04],["FUNX","Funworld","Konsum",60,.06],["BLDR","Bauwerk AG","Bau & Industrie",110,.04],["STEL","Stahlwerk Nord","Bau & Industrie",70,.05],["ROBO","Robotec","Bau & Industrie",140,.06],["HARB","Harbor Logistik","Logistik",80,.04],["RAIL","Grand Railway","Logistik",65,.03],["SKYW","Skyway Air","Logistik",50,.08],["SEED","SeedSpark","Startup",18,.17],["PION","Pionier Labs","Startup",32,.21]];
const EVENTS = [["Konjunkturhoch: Die Wirtschaft wächst stärker als erwartet",.03,{}],["Wirtschaftskrise: Die Konjunktur bricht ein",-.05,{}],["Die Zentralbank senkt die Zinsen",.015,{"Technologie":.03,"Bau & Industrie":.02,"Finanzen":-.02}],["Die Zentralbank erhöht die Zinsen",-.015,{"Technologie":-.03,"Bau & Industrie":-.02,"Finanzen":.03}],["Ölpreisschock erschüttert die Märkte",-.01,{"Energie":.06,"Logistik":-.04}],["Pandemiewarnung der Gesundheitsbehörde",-.02,{"Gesundheit":.07,"Logistik":-.04,"Konsum":-.03}],["Bankenkrise verunsichert Anleger",-.025,{"Finanzen":-.08}],["Infrastrukturprogramm beschlossen",.01,{"Bau & Industrie":.06,"Logistik":.03}],["Technologiemesse eröffnet",.005,{"Technologie":.05,"Startup":.06}],["Konsumklima steigt auf Rekordhoch",.01,{"Konsum":.05}],["Handelskonflikt eskaliert",-.015,{"Logistik":-.045,"Bau & Industrie":-.03}],["Risikokapital strömt in den Markt",.005,{"Startup":.1}],["Anleger fliehen aus riskanten Werten",-.005,{"Startup":-.12}],["Steuerreform entlastet Unternehmen",.02,{}],["Ruhiger Handelstag",0,{}]];
const PUBLIC_EVENTS = [["Stadtfest: Alle Spieler erhalten 300 G",300],["Steuerrückzahlung: Alle Spieler erhalten 500 G",500],["Stromausfall: Jeder zahlt 200 G Reparaturumlage",-200],["Marathon in der Stadt: Die Gastronomie boomt, alle erhalten 200 G",200],["Wasserrohrbruch: Jeder zahlt 300 G",-300],["Ruhiger Tag in der Stadt, nichts passiert",0]];
const SPECIAL_CARDS = [["Erbschaft: +3.000 G",3000,0],["Verkehrsunfall: -1.500 G",-1500,0],["Fund auf dem Schwarzmarkt: +1.000 Schwarzgeld",0,1000],["Casino-Gutschein: +800 G",800,0],["Razzia: Du verlierst 1.000 Schwarzgeld",0,-1000],["Gemeinschaftskarte: Bonus +1.500 G",1500,0],["Rechnung vom Finanzamt: -2.000 G",-2000,0],["Lotteriegewinn: +5.000 G",5000,0],["Casinoabend verloren: -1.000 G",-1000,0],["Tipp eines Informanten: +500 Schwarzgeld",0,500]];
const LAWS = {
  tax10: { title: "Einkommensteuer 10 %", desc: "Auf jedes Gehalt werden 10 % Steuer fällig. Sie gehen auf das Bankkonto.", fn: g => { g.law.incomeTax = .1; } },
  tax0: { title: "Einkommensteuer abschaffen", desc: "Gehälter werden wieder ohne Steuer ausgezahlt.", fn: g => { g.law.incomeTax = 0; } },
  stimulus: { title: "Konjunkturpaket", desc: "Jeder Spieler erhält einmalig 1.000 G.", fn: g => { Object.values(g.players).forEach(p => p.cash += 1000); } },
  wealth: { title: "Vermögensabgabe", desc: "Einmalig 5 % des Spielgelds jedes Spielers gehen an das Bankkonto.", fn: g => { Object.values(g.players).forEach(p => { const t = Math.floor(p.cash * .05); p.cash -= t; g.bank += t; }); } },
  stocktax: { title: "Börsensteuer 2 %", desc: "Bei jedem Aktienverkauf gehen 2 % des Verkaufswerts an das Bankkonto.", fn: g => { g.law.stockTax = .02; } },
  stocktax0: { title: "Börsensteuer abschaffen", desc: "Aktienverkäufe sind wieder steuerfrei.", fn: g => { g.law.stockTax = 0; } }
};

/* ===== Hilfen ===== */
const rid = () => crypto.randomBytes(8).toString("hex");
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function gauss() { let u = 0, v = Math.random(); while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283 * v); }
const bad = msg => { throw { user: msg }; };
const need = (c, msg) => { if (!c) bad(msg); };
const int = x => Math.floor(Number(x));
const txt = (s, n) => String(s == null ? "" : s).trim().slice(0, n);
const r2 = n => Math.round(n * 100) / 100;
const fmt = n => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 }).format(n);
const CUR = { cash: "G", dirty: "S₡" };

/* ===== Speicher ===== */
let games = {};
try { games = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch (e) { games = {}; }
let saveT = null;
function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { fs.writeFileSync(FILE, JSON.stringify(games)); } catch (e) { console.log("Speichern nicht möglich"); } }, 600); }

/* ===== Spiel anlegen ===== */
function genCode() { const C = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let c; do { c = Array.from({ length: 5 }, () => C[Math.floor(Math.random() * C.length)]).join(""); } while (games[c]); return c; }
function makeDeck() {
  const d = [];
  for (let i = 0; i < 12; i++) d.push({ k: "raise", v: 300, t: "Gehaltserhöhung: +300 pro Runde" });
  for (let i = 0; i < 6; i++) d.push({ k: "raise", v: 500, t: "Gehaltserhöhung: +500 pro Runde" });
  for (let i = 0; i < 2; i++) d.push({ k: "raise", v: 1000, t: "Beförderung: +1.000 pro Runde" });
  for (let i = 0; i < 14; i++) { const v = i % 2 ? 500 : 300; d.push({ k: "bonus", v, t: "Treuebonus: einmalig +" + v }); }
  for (let i = 0; i < 3; i++) d.push({ k: "bonus", v: 2000, t: "Seltener Glücksfall: einmalig +2.000" });
  while (d.length < 50) d.push({ k: "none", v: 0, t: "Diesmal passiert nichts." });
  return shuffle(d);
}
function newPlayer(name) {
  return { id: rid(), name: txt(name, 20) || "Spieler", role: "Normalspieler", cash: START_CASH, dirty: 0, finished: false, salaryBonus: 0, deck: makeDeck(), drewThisRound: false, drawn: 0, hold: {}, tips: [], items: [], swapUsed: 0, controls: 0 };
}
function newGame(hostName) {
  const g = { code: genCode(), host: null, phase: "lobby", round: 1, players: {}, bank: BANK_START, logs: [], approvals: [], contracts: [], market: [], laws: [], news: [], complaints: [], controls: [], co: [], hist: {}, events: [], nextEvent: 0, law: { incomeTax: 0, stockTax: 0 }, seq: 1 };
  CO.forEach(c => {
    const o = { t: c[0], n: c[1], s: c[2], p: c[3], vol: c[4], start: c[2] === "Startup" };
    g.co.push(o);
    let p = o.p, a = [];
    for (let i = 0; i < 60; i++) { a.unshift(r2(p)); p = Math.max(1, p / (1 + o.vol * .5 * gauss())); }
    a.push(o.p); g.hist[o.t] = a.slice(1);
  });
  const h = newPlayer(hostName); g.host = h.id; g.players[h.id] = h;
  games[g.code] = g; return { g, p: h };
}
const bankerOf = g => Object.values(g.players).find(p => p.role === "Bankdirektor");
const policeOf = g => Object.values(g.players).find(p => p.role === "Polizeichef");
const salaryOf = p => p.role === "Normalspieler" ? Math.min(MAX_SALARY_NORMAL, BASE[p.role] + p.salaryBonus) : BASE[p.role];

function log(g, kind, text, who, bank) { g.logs.push({ id: g.seq++, r: g.round, t: Date.now(), kind, text, who: who || [], bank: !!bank }); if (g.logs.length > 1500) g.logs.shift(); }
function news(g, kind, title, text, by) { g.news.push({ id: g.seq++, r: g.round, kind, title, text: text || "", by: by || "" }); if (g.news.length > 200) g.news.shift(); }

/* ===== Aktienmarkt ===== */
function marketEvent(g, idx) {
  const e = EVENTS[idx == null ? Math.floor(Math.random() * EVENTS.length) : idx], mv = [];
  g.co.forEach(c => {
    let r = e[1] + (e[2][c.s] || 0) + c.vol * gauss() * .6;
    if (c.start) { const x = Math.random(); if (x < .07) r += rnd(.3, .8); else if (x < .14) r -= rnd(.25, .45); }
    r = Math.max(-.5, Math.min(1, r));
    c.p = Math.max(1, r2(c.p * (1 + r)));
    g.hist[c.t].push(c.p); if (g.hist[c.t].length > 150) g.hist[c.t].shift();
    mv.push({ t: c.t, n: c.n, r, p: c.p });
  });
  mv.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
  const ev = { id: g.seq++, r: g.round, title: e[0], mv: mv.slice(0, 4) };
  g.events.push(ev); if (g.events.length > 30) g.events.shift();
  return ev;
}
function giveTips(g) {
  const e = EVENTS[g.nextEvent];
  const secs = Object.entries(e[2]).map(([s, v]) => s + (v > 0 ? " ↑" : " ↓")).join(", ");
  const text = `Am Ende von Runde ${g.round} passiert: ${e[0]}.` + (secs ? ` Stärker betroffen: ${secs}.` : " Es trifft den ganzen Markt.");
  Object.values(g.players).filter(p => p.role === "Investor").forEach(p => p.tips.push({ id: g.seq++, r: g.round, text }));
}
function advance(g) {
  const ev = marketEvent(g, g.nextEvent);
  news(g, "boerse", "Rundenende: " + ev.title, "", "Börse");
  g.round++;
  Object.values(g.players).forEach(p => { p.finished = false; p.drewThisRound = false; p.swapUsed = 0; p.controls = 0; });
  g.nextEvent = Math.floor(Math.random() * EVENTS.length);
  giveTips(g);
  log(g, "system", "Runde " + g.round + " beginnt", Object.keys(g.players), false);
}

/* ===== Bank ===== */
function execPayout(g, ap) {
  const to = g.players[ap.to], by = g.players[ap.by];
  need(g.bank >= ap.amt, "Das Bankkonto hat nicht genug Geld");
  g.bank -= ap.amt; to.cash += ap.amt;
  log(g, "bank", `Auszahlung der Bank an ${to.name}: ${fmt(ap.amt)} G · Zweck: ${ap.purpose} (Bankdirektor ${by.name})`, [ap.to, ap.by], true);
}

/* ===== Aktionen ===== */
function act(g, p, m) {
  const isHost = g.host === p.id, running = g.phase === "running";
  const players = Object.values(g.players);
  const target = id => g.players[id] || bad("Spieler nicht gefunden");
  switch (m.a) {
    /* --- Lobby --- */
    case "setRole": {
      need(isHost && g.phase === "lobby", "Nur der Spielleiter in der Lobby");
      const t = target(m.pid); need(ROLES.includes(m.role), "Unbekannte Rolle");
      if (m.role === "Bankdirektor" || m.role === "Polizeichef") need(!players.some(q => q.role === m.role && q.id !== t.id), m.role + " gibt es nur einmal");
      t.role = m.role; break;
    }
    case "randomRoles": {
      need(isHost && g.phase === "lobby", "Nur der Spielleiter in der Lobby");
      need(players.length >= 2, "Mindestens 2 Spieler nötig");
      const ids = shuffle(players.map(q => q.id));
      ids.forEach((id, i) => { g.players[id].role = i === 0 ? "Bankdirektor" : i === 1 ? "Polizeichef" : pick(["Investor", "Bürgermeister", "Journalist", "Rechtsanwalt", "Normalspieler", "Normalspieler"]); });
      break;
    }
    case "start": {
      need(isHost && g.phase === "lobby", "Nur der Spielleiter in der Lobby");
      need(players.filter(q => q.role === "Bankdirektor").length === 1, "Es braucht genau einen Bankdirektor");
      need(players.filter(q => q.role === "Polizeichef").length === 1, "Es braucht genau einen Polizeichef");
      g.phase = "running"; g.nextEvent = Math.floor(Math.random() * EVENTS.length); giveTips(g);
      news(g, "system", "Das Spiel hat begonnen", "Viel Erfolg in Metropolis!", "Spielleiter");
      log(g, "system", "Spiel gestartet", players.map(q => q.id), false); break;
    }
    case "end": need(isHost && running, "Nur der Spielleiter"); g.phase = "ended"; news(g, "system", "Das Spiel ist beendet", "", "Spielleiter"); break;

    /* --- Geld --- */
    case "transfer": {
      need(running, "Das Spiel läuft nicht");
      const t = target(m.to), amt = int(m.amt), cur = m.cur === "dirty" ? "dirty" : "cash", pur = txt(m.purpose, 140);
      need(t.id !== p.id, "Nicht an dich selbst"); need(amt > 0, "Ungültiger Betrag"); need(pur, "Bitte einen Verwendungszweck angeben"); need(p[cur] >= amt, "Nicht genug Guthaben");
      p[cur] -= amt; t[cur] += amt;
      log(g, "transfer", `${p.name} → ${t.name}: ${fmt(amt)} ${CUR[cur]} · Zweck: ${pur}`, [p.id, t.id], false); break;
    }
    case "swap": {
      need(running, "Das Spiel läuft nicht");
      const amt = int(m.amt), toDirty = m.dir === "toDirty"; need(amt > 0, "Ungültiger Betrag");
      need(p.swapUsed + amt <= SWAP_LIMIT, "Rundenlimit: noch " + fmt(SWAP_LIMIT - p.swapUsed) + " möglich");
      const from = toDirty ? "cash" : "dirty", to = toDirty ? "dirty" : "cash";
      need(p[from] >= amt, "Nicht genug Guthaben");
      p[from] -= amt; p[to] += amt; p.swapUsed += amt;
      log(g, "swap", `${p.name} tauscht ${fmt(amt)} ${CUR[from]} in ${CUR[to]}`, [p.id], false); break;
    }
    case "bankDeposit": {
      need(running, "Das Spiel läuft nicht");
      const amt = int(m.amt), pur = txt(m.purpose, 140);
      need(amt > 0, "Ungültiger Betrag"); need(pur, "Bitte einen Verwendungszweck angeben"); need(p.cash >= amt, "Nicht genug Spielgeld");
      p.cash -= amt; g.bank += amt;
      log(g, "bank", `Einzahlung von ${p.name} auf das Bankkonto: ${fmt(amt)} G · Zweck: ${pur}`, [p.id], true); break;
    }
    case "bankPayout": {
      need(running && p.role === "Bankdirektor", "Nur der Bankdirektor");
      const t = target(m.to), amt = int(m.amt), pur = txt(m.purpose, 140);
      need(amt > 0, "Ungültiger Betrag"); need(pur, "Bitte einen Verwendungszweck angeben");
      const ap = { id: g.seq++, r: g.round, by: p.id, to: t.id, amt, purpose: pur, status: "offen" };
      if (t.id === p.id || amt > APPROVAL_LIMIT) {
        need(g.bank >= amt, "Das Bankkonto hat nicht genug Geld");
        g.approvals.push(ap);
        log(g, "bank", `Auszahlung beantragt: ${fmt(amt)} G an ${t.name} · Zweck: ${pur} (wartet auf den Polizeichef)`, [p.id], true);
      } else { ap.status = "ausgezahlt"; g.approvals.push(ap); execPayout(g, ap); }
      break;
    }
    case "decide": {
      need(running && p.role === "Polizeichef", "Nur der Polizeichef");
      const ap = g.approvals.find(x => x.id === int(m.id)); need(ap && ap.status === "offen", "Anfrage nicht mehr offen");
      if (m.ok) { execPayout(g, ap); ap.status = "freigegeben"; log(g, "bank", `Polizeichef ${p.name} hat die Auszahlung (${fmt(ap.amt)} G an ${g.players[ap.to].name}) freigegeben`, [ap.by], true); }
      else { ap.status = "abgelehnt"; log(g, "bank", `Polizeichef ${p.name} hat die Auszahlung (${fmt(ap.amt)} G an ${g.players[ap.to].name}) abgelehnt`, [ap.by], true); }
      break;
    }

    /* --- Runde --- */
    case "finish": {
      need(running && !p.finished, "Du hast die Runde schon beendet");
      const sal = salaryOf(p), tax = Math.floor(sal * g.law.incomeTax);
      p.cash += sal - tax; g.bank += tax; p.finished = true;
      log(g, "salary", `Gehalt Runde ${g.round}: ${fmt(sal)} G` + (tax ? ` abzüglich ${fmt(tax)} G Steuer` : ""), [p.id], false);
      if (players.every(q => q.finished)) advance(g);
      break;
    }
    case "forceRound": need(isHost && running, "Nur der Spielleiter"); advance(g); break;
    case "drawBonus": {
      need(running && p.role === "Normalspieler", "Bonuskarten gibt es nur für Normalspieler");
      need(!p.drewThisRound, "Du hast diese Runde schon gezogen"); need(p.deck.length > 0, "Dein Stapel ist leer (maximal 50 Karten)");
      const c = p.deck.pop(); p.drawn++; p.drewThisRound = true;
      if (c.k === "raise") p.salaryBonus += c.v; if (c.k === "bonus") p.cash += c.v;
      log(g, "card", "Bonuskarte: " + c.t, [p.id], false); break;
    }

    /* --- Aktien --- */
    case "trade": {
      need(running, "Das Spiel läuft nicht");
      const c = g.co.find(x => x.t === m.t); need(c, "Aktie unbekannt");
      const q = int(m.qty); need(q > 0, "Ungültige Stückzahl");
      const h = p.hold[c.t] || (p.hold[c.t] = { q: 0, avg: 0 });
      if (m.side === "buy") {
        const cost = c.p * q; need(p.cash >= cost, "Nicht genug Spielgeld");
        h.avg = (h.avg * h.q + cost) / (h.q + q); h.q += q; p.cash -= cost;
        log(g, "stock", `Kauf ${q} × ${c.t} zu je ${c.p.toFixed(2)} G`, [p.id], false);
      } else {
        need(h.q >= q, "Nicht genug Aktien");
        const val = c.p * q, tax = Math.floor(val * g.law.stockTax);
        h.q -= q; if (!h.q) h.avg = 0; p.cash += val - tax; g.bank += tax;
        log(g, "stock", `Verkauf ${q} × ${c.t} zu je ${c.p.toFixed(2)} G` + (tax ? ` (Börsensteuer ${fmt(tax)} G)` : ""), [p.id], false);
      }
      break;
    }

    /* --- Verträge --- */
    case "contractPropose": {
      need(running, "Das Spiel läuft nicht");
      const t = target(m.to); need(t.id !== p.id, "Nicht mit dir selbst");
      const title = txt(m.title, 80); need(title, "Titel fehlt");
      g.contracts.push({ id: g.seq++, r: g.round, from: p.id, to: t.id, title, pre: txt(m.pre, 800), terms: txt(m.terms, 1500), status: "offen" });
      break;
    }
    case "contractAnswer": {
      const c = g.contracts.find(x => x.id === int(m.id)); need(c && c.to === p.id && c.status === "offen", "Vertrag nicht gefunden");
      c.status = m.ok ? "angenommen" : "abgelehnt";
      if (m.ok) log(g, "contract", `Vertrag „${c.title}" zwischen ${g.players[c.from].name} und ${p.name} geschlossen`, [c.from, c.to], false);
      break;
    }

    /* --- Schwarzmarkt (privat, Polizei sieht nichts) --- */
    case "marketPost": {
      need(running && p.role !== "Polizeichef", "Der Polizeichef hat keinen Zugang");
      const title = txt(m.title, 80), price = int(m.price); need(title, "Titel fehlt"); need(price > 0, "Preis fehlt");
      const o = { id: g.seq++, seller: p.id, title, desc: txt(m.desc, 600), price, tip: null };
      if (m.tipId) { const i = p.tips.findIndex(t => t.id === int(m.tipId)); need(i >= 0, "Tipp nicht gefunden"); o.tip = p.tips.splice(i, 1)[0]; }
      g.market.push(o); break;
    }
    case "marketCancel": {
      const i = g.market.findIndex(x => x.id === int(m.id) && x.seller === p.id); need(i >= 0, "Angebot nicht gefunden");
      const o = g.market.splice(i, 1)[0]; if (o.tip) p.tips.push(o.tip); break;
    }
    case "marketBuy": {
      need(running && p.role !== "Polizeichef", "Der Polizeichef hat keinen Zugang");
      const i = g.market.findIndex(x => x.id === int(m.id)); need(i >= 0, "Angebot nicht mehr da");
      const o = g.market[i]; need(o.seller !== p.id, "Eigenes Angebot"); need(p.dirty >= o.price, "Nicht genug Schwarzgeld");
      const s = g.players[o.seller]; p.dirty -= o.price; s.dirty += o.price; g.market.splice(i, 1);
      p.items.push({ id: g.seq++, title: o.title, desc: o.desc, from: s.name, tip: o.tip ? o.tip.text : "" });
      log(g, "market", `Schwarzmarkt-Geschäft zwischen ${s.name} und ${p.name}: „${o.title}" für ${fmt(o.price)} S₡`, [s.id, p.id], false); break;
    }

    /* --- Politik --- */
    case "lawPropose": {
      need(running && p.role === "Bürgermeister", "Nur der Bürgermeister");
      need(LAWS[m.key], "Unbekanntes Gesetz"); need(!g.laws.some(l => l.status === "offen"), "Es läuft schon eine Abstimmung");
      g.laws.push({ id: g.seq++, r: g.round, key: m.key, title: LAWS[m.key].title, desc: LAWS[m.key].desc, by: p.name, votes: {}, status: "offen" });
      news(g, "gesetz", "Abstimmung: " + LAWS[m.key].title, LAWS[m.key].desc, p.name); break;
    }
    case "lawVote": {
      need(running, "Das Spiel läuft nicht");
      const l = g.laws.find(x => x.id === int(m.id)); need(l && l.status === "offen", "Abstimmung beendet"); need(!(p.id in l.votes), "Du hast schon abgestimmt");
      l.votes[p.id] = !!m.yes;
      const v = Object.values(l.votes), yes = v.filter(x => x).length, no = v.length - yes, n = players.length;
      if (yes * 2 > n) { l.status = "angenommen"; LAWS[l.key].fn(g); news(g, "gesetz", "Gesetz beschlossen: " + l.title, l.desc, "Stadtrat"); }
      else if (no * 2 >= n) { l.status = "abgelehnt"; news(g, "gesetz", "Gesetz abgelehnt: " + l.title, "", "Stadtrat"); }
      break;
    }
    case "publish": {
      need(running && p.role === "Journalist", "Nur der Journalist");
      const title = txt(m.title, 100), body = txt(m.text, 1000); need(title, "Titel fehlt");
      news(g, "presse", title, body, p.name); break;
    }
    case "complaint": {
      need(running, "Das Spiel läuft nicht");
      const t = target(m.against); need(txt(m.text, 600), "Text fehlt");
      g.complaints.push({ id: g.seq++, r: g.round, from: p.id, against: t.id, text: txt(m.text, 600), status: "offen", note: "" }); break;
    }

    /* --- Polizei --- */
    case "control": {
      need(running && p.role === "Polizeichef", "Nur der Polizeichef"); need(p.controls < CONTROLS_PER_ROUND, "Keine Kontrollen mehr in dieser Runde");
      const t = target(m.target); need(t.id !== p.id, "Nicht bei dir selbst");
      p.controls++;
      const logs = g.logs.filter(l => l.who.includes(t.id)).slice(-40).reverse().map(l => ({ r: l.r, text: l.kind === "market" ? "Schwarzmarkt-Geschäft (Inhalt privat)" : l.text }));
      g.controls.push({ id: g.seq++, r: g.round, target: t.id, name: t.name, cash: t.cash, dirty: t.dirty, logs });
      log(g, "control", "Der Polizeichef hat deine Konten und Buchungen kontrolliert", [t.id], false); break;
    }
    case "fine": {
      need(running && p.role === "Polizeichef", "Nur der Polizeichef");
      const t = target(m.target), amt = int(m.amt), why = txt(m.reason, 200); need(amt > 0 && amt <= 5000, "Strafe zwischen 1 und 5.000 G"); need(why, "Begründung fehlt");
      const pay = Math.min(amt, t.cash); t.cash -= pay; g.bank += pay;
      log(g, "bank", `Strafe für ${t.name}: ${fmt(pay)} G · Grund: ${why}`, [t.id, p.id], true); break;
    }
    case "complaintClose": {
      need(p.role === "Polizeichef", "Nur der Polizeichef");
      const c = g.complaints.find(x => x.id === int(m.id)); need(c, "Beschwerde nicht gefunden"); c.status = "bearbeitet"; c.note = txt(m.note, 300); break;
    }

    /* --- Karten (Spielleiter) --- */
    case "drawCard": {
      need(running, "Das Spiel läuft nicht");
      if (m.cat === "public") {
        need(isHost, "Nur der Spielleiter"); const e = pick(PUBLIC_EVENTS);
        players.forEach(q => { q.cash = Math.max(0, q.cash + e[1]); });
        news(g, "ereignis", "Öffentliches Ereignis", e[0], "Spielleiter");
      } else if (m.cat === "bourse") {
        need(isHost, "Nur der Spielleiter"); const ev = marketEvent(g); news(g, "boerse", "Börsenereignis: " + ev.title, "", "Spielleiter");
      } else if (m.cat === "special") {
        const t = target(m.target);
        if (t.id === g.host) need(p.role === "Polizeichef" || p.role === "Bankdirektor", "Für den Spielleiter ziehen der Polizeichef oder der Bankdirektor");
        else need(isHost, "Nur der Spielleiter zieht Sonderkarten für andere");
        const c = pick(SPECIAL_CARDS); t.cash = Math.max(0, t.cash + c[1]); t.dirty = Math.max(0, t.dirty + c[2]);
        log(g, "card", "Sonderkarte: " + c[0], [t.id], false);
        news(g, "karte", "Sonderkarte gezogen", "Für " + t.name + " wurde eine Sonderkarte gezogen.", p.name);
      } else bad("Unbekannte Kategorie");
      break;
    }
    default: bad("Unbekannte Aktion");
  }
}

/* ===== Sicht pro Spieler ===== */
function view(g, id) {
  const p = g.players[id], isB = p.role === "Bankdirektor", isP = p.role === "Polizeichef", name = i => (g.players[i] ? g.players[i].name : "?");
  const online = conns[g.code] ? new Set([...conns[g.code]].map(w => w.pid)) : new Set();
  const v = {
    code: g.code, phase: g.phase, round: g.round, host: g.host === id, hostId: g.host, law: g.law,
    players: Object.values(g.players).map(q => ({ id: q.id, name: q.name, role: q.role, finished: q.finished, online: online.has(q.id), host: q.id === g.host })),
    me: { id: p.id, name: p.name, role: p.role, cash: p.cash, dirty: p.dirty, finished: p.finished, drewThisRound: p.drewThisRound, drawn: p.drawn, salary: salaryOf(p), hold: p.hold, tips: p.tips, items: p.items, swapUsed: p.swapUsed, controls: p.controls, deckLeft: p.deck.length },
    logs: g.logs.filter(l => l.who.includes(id)).slice(-60).reverse(),
    contracts: g.contracts.filter(c => c.from === id || c.to === id).map(c => ({ ...c, fromName: name(c.from), toName: name(c.to) })).reverse(),
    market: isP ? [] : g.market.map(o => ({ id: o.id, title: o.title, desc: o.desc, price: o.price, hasTip: !!o.tip, mine: o.seller === id, sellerName: name(o.seller) })),
    laws: g.laws.slice(-10).reverse().map(l => ({ id: l.id, title: l.title, desc: l.desc, by: l.by, status: l.status, yes: Object.values(l.votes).filter(x => x).length, no: Object.values(l.votes).filter(x => !x).length, voted: id in l.votes })),
    lawList: Object.entries(LAWS).map(([k, l]) => ({ key: k, title: l.title, desc: l.desc })),
    news: g.news.slice(-30).reverse(),
    stocks: g.co.map(c => ({ t: c.t, n: c.n, s: c.s, p: c.p, start: c.start, h: g.hist[c.t].slice(-60) })),
    events: g.events.slice(-3).reverse(),
    complaints: g.complaints.filter(c => isP || c.from === id).map(c => ({ ...c, fromName: name(c.from), againstName: name(c.against) })).reverse().slice(0, 30)
  };
  if (isB || isP) {
    v.bank = { balance: g.bank, logs: g.logs.filter(l => l.bank).slice(-80).reverse() };
    v.approvals = g.approvals.filter(a => isP || a.by === id).slice(-30).reverse().map(a => ({ ...a, byName: name(a.by), toName: name(a.to) }));
  }
  if (isP) v.controls = g.controls.slice(-10).reverse();
  if (g.phase === "ended") v.scores = Object.values(g.players).map(q => ({ name: q.name, role: q.role, total: q.cash + q.dirty })).sort((a, b) => b.total - a.total);
  return v;
}

/* ===== Server ===== */
const app = express();
/* Die Startseite liegt direkt im Hauptordner. Wir suchen den Namen unabhängig von Groß- und Kleinschreibung. */
app.get("/", (req, res) => {
  const f = fs.readdirSync(__dirname).find(n => n.toLowerCase() === "index.html");
  if (!f) return res.status(404).send("index.html nicht gefunden. Dateien im Ordner: " + fs.readdirSync(__dirname).join(", "));
  res.sendFile(path.join(__dirname, f));
});
const server = http.createServer(app);
const wss = new WebSocketServer({ server });
const conns = {};
const sendTo = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
function broadcast(g) { (conns[g.code] || new Set()).forEach(ws => { if (g.players[ws.pid]) sendTo(ws, { type: "state", s: view(g, ws.pid) }); }); }
function attach(ws, g, p) {
  ws.code = g.code; ws.pid = p.id; (conns[g.code] = conns[g.code] || new Set()).add(ws);
  sendTo(ws, { type: "hello", code: g.code, id: p.id }); broadcast(g);
}

wss.on("connection", ws => {
  ws.on("message", raw => {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    try {
      if (m.type === "ping") return;
      if (m.type === "create") { const { g, p } = newGame(txt(m.name, 20) || "Spielleiter"); save(); attach(ws, g, p); return; }
      if (m.type === "join") {
        const g = games[txt(m.code, 8).toUpperCase()]; need(g, "Diesen Spielcode gibt es nicht");
        need(g.phase === "lobby", "Das Spiel läuft schon"); need(Object.keys(g.players).length < MAX_PLAYERS, "Das Spiel ist voll (maximal 10)");
        const p = newPlayer(m.name); g.players[p.id] = p; save(); attach(ws, g, p); return;
      }
      if (m.type === "resume") {
        const g = games[m.code]; const p = g && g.players[m.id];
        if (!p) return sendTo(ws, { type: "gone" });
        attach(ws, g, p); return;
      }
      if (m.type === "act") {
        const g = games[ws.code], p = g && g.players[ws.pid]; need(p, "Nicht verbunden");
        need(g.phase !== "ended", "Das Spiel ist beendet");
        act(g, p, m); save(); broadcast(g);
      }
    } catch (e) {
      if (e && e.user) sendTo(ws, { type: "err", msg: e.user }); else { console.log(e); sendTo(ws, { type: "err", msg: "Serverfehler" }); }
    }
  });
  ws.on("close", () => { const s = conns[ws.code]; if (s) { s.delete(ws); const g = games[ws.code]; if (g) broadcast(g); } });
});
setInterval(() => { wss.clients.forEach(w => { if (w.readyState === 1) w.ping(); }); }, 30000);
server.listen(PORT, () => console.log("Metropolis läuft auf Port " + PORT));
