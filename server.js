const express = require("express");
const http = require("http");
const { WebSocketServer } = require("ws");

const app = express();
app.use(express.static(__dirname));
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const games = {}; // Spielcode -> { players: Set<ws> }

wss.on("connection", (ws) => {
 ws.on("message", (raw) => {
   let msg;
   try { msg = JSON.parse(raw); } catch { return; }
   if (msg.type === "join") {
     const code = String(msg.code || "").toUpperCase();
     games[code] = games[code] || { players: new Set() };
     games[code].players.add(ws);
     ws.code = code;
     ws.send(JSON.stringify({ type: "joined", code, count: games[code].players.size }));
   }
 });
 ws.on("close", () => {
   const g = games[ws.code];
   if (g) g.players.delete(ws);
 });
});

server.listen(process.env.PORT || 3000, () => console.log("läuft"));
