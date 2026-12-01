import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import WebSocket from 'ws';
import { createServer } from '../dist/server.js';
import { cleanupRooms, getRoom, ROOM_TTL_MS, startRoomGame } from '../dist/rooms.js';
import { applyValidatedAction, requestNextHand, scheduleNext } from '../dist/game-loop.js';
import { applyAction, createGame, parseHand, parseTile } from '@mahjong/rules-engine';
import { DEFAULT_MATCH_CONFIG, jsonReplacer, reviveGameState } from '@mahjong/protocol';

let server, url, sockets;
beforeEach(async () => {
  sockets = [];
  server = createServer(0);
  await once(server, 'listening');
  url = `ws://127.0.0.1:${server.address().port}`;
});
afterEach(async () => {
  for (const ws of sockets) ws.terminate();
  for (const ws of server.clients) ws.terminate();
  await new Promise(resolve => server.close(resolve));
});
async function client() {
  const ws = new WebSocket(url);
  sockets.push(ws);
  const inbox = [];
  ws.on('message', raw => inbox.push(JSON.parse(raw)));
  await once(ws, 'open');
  return {
    ws, inbox,
    send: value => ws.send(JSON.stringify(value)),
    async take(type) {
      const end = Date.now() + 2000;
      while (Date.now() < end) {
        const i = inbox.findIndex(m => m.type === type);
        if (i >= 0) return inbox.splice(i, 1)[0];
        await new Promise(r => setTimeout(r, 5));
      }
      throw new Error(`Missing ${type}: ${JSON.stringify(inbox)}`);
    },
  };
}
async function host() {
  const c = await client(); c.send({ type: 'createRoom', name: 'Host' });
  const session = await c.take('roomCreated');
  return { ...c, session, room: getRoom(session.code) };
}

test('a room keeps the chosen bot level and defaults it for older clients', async () => {
  const chosen = await host();
  chosen.send({type:'startGame', config:{...DEFAULT_MATCH_CONFIG, botLevel:'easy'}}); await chosen.take('state');
  assert.equal(chosen.room.config.botLevel, 'easy');
  const { botLevel: _omitted, ...legacy } = DEFAULT_MATCH_CONFIG;
  const older = await host();
  older.send({type:'startGame', config:legacy}); await older.take('state');
  assert.equal(older.room.config.botLevel, DEFAULT_MATCH_CONFIG.botLevel);
  const wenzhou = await host();
  wenzhou.send({type:'startGame', config:{...DEFAULT_MATCH_CONFIG, ruleset:'wenzhou', botLevel:'expert'}}); await wenzhou.take('state');
  assert.equal(wenzhou.room.config.botLevel, 'hard');
});

test('malformed input is rejected without killing the server or mutating a room', async () => {
  const c = await host();
  for (const value of [null, [], {}, {type:'joinRoom', code:3}, {type:'action', action:null},
    {type:'action', action:{type:'claim', meld:null}}, {type:'startGame',config:{}},
    {type:'startGame',config:{...DEFAULT_MATCH_CONFIG,timeBankSeconds:-1}},
    ...[-1, 9, 1000, '10', null, undefined].map(fanCap => ({type:'startGame', config:{...DEFAULT_MATCH_CONFIG,fanCap}})),
    ...['godlike', 3, null].map(botLevel => ({type:'startGame', config:{...DEFAULT_MATCH_CONFIG,botLevel}})),
    {type:'startGame',config:{...DEFAULT_MATCH_CONFIG,wenzhouRules:{}}}]) {
    c.send(value); assert.equal((await c.take('error')).message, 'invalid message');
  }
  c.ws.send('{'); assert.equal((await c.take('error')).message, 'malformed message');
  assert.equal(c.room.game, null);
  c.send({type:'startGame',config:DEFAULT_MATCH_CONFIG});
  assert.equal((await c.take('state')).game.phase, 'draw');
});

test('rejects a Wenzhou configuration missing a rule flag', async () => {
  const c = await host();
  const wenzhouRules = { ...DEFAULT_MATCH_CONFIG.wenzhouRules };
  delete wenzhouRules.allowWildcardGangUpgrade;
  c.send({ type: 'startGame', config: { ...DEFAULT_MATCH_CONFIG, ruleset: 'wenzhou', wenzhouRules } });
  assert.equal((await c.take('error')).message, 'invalid message');
  assert.equal(c.room.game, null);
});

test('starts Wenzhou without flowers even when the configuration requests them', async () => {
  const c = await host();
  c.send({ type: 'startGame', config: { ...DEFAULT_MATCH_CONFIG, ruleset: 'wenzhou', useFlowers: true } });
  await c.take('state');
  assert.equal(c.room.game.wall.length, 136);
  assert.equal(c.room.config.useFlowers, false);
});

test('starts classical with its limit and fixed flower settings', async () => {
  const c = await host();
  c.send({ type: 'startGame', config: { ...DEFAULT_MATCH_CONFIG, ruleset: 'classical', classicalLimit: 300, useFlowers: false, minFan: 3 } });
  const { game } = await c.take('state');
  assert.equal(game.ruleset, 'classical');
  assert.deepEqual(game.classical, { rulesVersion: 'dmjl-2005', limit: 300, deadWallDraws: 0, dealerWins: 0 });
  assert.equal(game.wall.length, 144);
  assert.equal(c.room.config.useFlowers, true);
  assert.equal(c.room.config.minFan, 0);
});

test('revives a classical state only with the current scoring version', () => {
  const wire = JSON.parse(JSON.stringify(createGame({ ruleset: 'classical', seed: 1 }), jsonReplacer));
  assert.equal(reviveGameState(wire).players[0].concealed instanceof Uint8Array, true);
  assert.throws(() => reviveGameState({ ...wire, classical: { ...wire.classical, rulesVersion: 'other' } }), /Unsupported game state/);
});

test('rejects an unknown classical limit and defaults a missing one', async () => {
  const bad = await host();
  bad.send({ type: 'startGame', config: { ...DEFAULT_MATCH_CONFIG, ruleset: 'classical', classicalLimit: 400 } });
  assert.equal((await bad.take('error')).message, 'invalid message');
  assert.equal(bad.room.game, null);
  const { classicalLimit: _omitted, ...older } = DEFAULT_MATCH_CONFIG;
  const good = await host();
  good.send({ type: 'startGame', config: { ...older, ruleset: 'classical' } });
  assert.equal((await good.take('state')).game.classical.limit, 500);
});

test('a reconnect replaces the old socket without losing the new seat', async () => {
  const a = await host(); const b = await client();
  const seat = a.session.seat;
  const oldSocket = a.room.seats[seat].ws;
  const closed = once(a.ws, 'close');
  b.send({type:'reconnect',code:a.session.code,seat,token:a.session.token});
  await b.take('reconnected');
  oldSocket.emit('message', Buffer.from(JSON.stringify({type:'leaveRoom'})));
  assert.equal((await closed)[0], 4001);
  assert.ok(a.room.seats[seat].ws);
  b.send({type:'startGame',config:DEFAULT_MATCH_CONFIG}); await b.take('state');
  assert.ok(a.room.seats[seat].ws);
});

test('one connection cannot occupy multiple rooms; explicit leave invalidates token', async () => {
  const c = await host();
  const seat = c.session.seat;
  c.send({type:'createRoom',name:'Again'}); await c.take('error');
  c.send({type:'leaveRoom'});
  c.send({type:'reconnect',code:c.session.code,seat,token:c.session.token});
  await c.take('error'); assert.equal(c.room.seats[seat], null);
});

test('nextHand cannot skip live hands or advance twice', async () => {
  const c = await host(); startRoomGame(c.room, DEFAULT_MATCH_CONFIG);
  const first = c.room.game;
  c.send({type:'nextHand'});
  c.send({type:'createRoom',name:'barrier'}); await c.take('error');
  assert.equal(c.room.game, first);
  c.room.game = {...first,phase:'draw-game'};
  requestNextHand(c.room, c.session.seat); const next = c.room.game;
  assert.notEqual(next, first); requestNextHand(c.room, c.session.seat); assert.equal(c.room.game, next);
});

test('joining gets redacted state and cannot start the host game', async () => {
  const a = await host(); const b = await client();
  b.send({type:'joinRoom',code:a.session.code,name:'Guest'});
  const bSeat = (await b.take('joined')).seat;
  b.send({type:'startGame',config:DEFAULT_MATCH_CONFIG}); await b.take('error');
  a.send({type:'startGame',config:DEFAULT_MATCH_CONFIG});
  const state = await b.take('state');
  assert.equal(state.game.players[a.session.seat].concealed.slice(1).reduce((a,b)=>a+b,0),0);
  assert.ok(state.game.wall.every(tile => tile === 0));
  assert.equal(state.game.players[bSeat].concealed.reduce((a,b)=>a+b,0),13);
});

test('room expiry preserves the reconnect grace period and clears timers', async () => {
  const c = await host(); startRoomGame(c.room, DEFAULT_MATCH_CONFIG);
  c.ws.close(); await once(c.ws,'close');
  await new Promise(r=>setTimeout(r,20));
  assert.notEqual(c.room.emptySince,null);
  cleanupRooms(c.room.emptySince + ROOM_TTL_MS - 1); assert.equal(getRoom(c.session.code),c.room);
  cleanupRooms(c.room.emptySince + ROOM_TTL_MS); assert.equal(getRoom(c.session.code),undefined);
  assert.ok(c.room.pendingDeadlines.every(d=>d===null));
});

test('connected rooms survive cleanup and reconnect clears expiry', async () => {
  const c = await host(); cleanupRooms(Date.now()+ROOM_TTL_MS*2); assert.equal(getRoom(c.session.code),c.room);
  c.ws.close(); await once(c.ws,'close'); await new Promise(r=>setTimeout(r,20));
  const b = await client(); b.send({type:'reconnect',code:c.session.code,seat:c.session.seat,token:c.session.token});
  await b.take('reconnected'); assert.equal(c.room.emptySince,null);
});

test('rescheduling debits elapsed time without awarding a decision increment', async () => {
  const c = await host(); startRoomGame(c.room, DEFAULT_MATCH_CONFIG);
  const seat = c.session.seat;
  // Seat 0 acts first; put the host there so a human decision clock runs.
  c.room.game = {...c.room.game, current: seat, dealer: seat};
  c.room.game = applyAction(c.room.game, seat, {type:'draw'});
  c.room.hasDiscardedThisHand[seat] = true;
  scheduleNext(c.room);
  c.room.pendingDeadlines[seat].armedAt -= 1000;
  scheduleNext(c.room);
  assert.ok(c.room.timeBankMs[seat] <= 19000);
  const bank = c.room.timeBankMs[seat];
  scheduleNext(c.room); assert.ok(c.room.timeBankMs[seat] <= bank);
});


test('a timed-out discard earns one increment and advances the game', async () => {
  const c = await host(); startRoomGame(c.room, DEFAULT_MATCH_CONFIG);
  const seat = c.session.seat;
  // See the identical note above — force the deal onto the host's own seat.
  c.room.game = {...c.room.game, current: seat, dealer: seat};
  c.room.game = applyAction(c.room.game, seat, {type:'draw'});
  c.room.hasDiscardedThisHand[seat] = true;
  c.room.timeBankMs[seat] = 5;
  scheduleNext(c.room);
  const state = await c.take('state');
  assert.equal(state.game.players[seat].discards.length, 1);
  assert.equal(c.room.timeBankMs[seat], 3000);
});

test('message floods close the offending connection while other clients still work', async () => {
  const c = await client(); const closed = once(c.ws, 'close');
  for (let i=0; i<101; i++) c.send({type:'nextHand'});
  assert.equal((await closed)[0],1008);
  const other = await host(); assert.ok(other.session.code);
});

test('oversized messages close only the offending connection', async () => {
  const c = await client(); const closed = once(c.ws,'close');
  c.ws.send('x'.repeat(8193)); assert.equal((await closed)[0],1009);
  const other = await host(); assert.ok(other.session.code);
});

test('rescheduling preserves the remaining provisional claim window', async () => {
  const c = await host(); startRoomGame(c.room, DEFAULT_MATCH_CONFIG);
  const seat = c.session.seat;
  // Needs a human claimant to get a decision-clock deadline instead of a bot delay.
  const otherSeat = (seat + 1) % 4;
  c.room.game = {
    ...c.room.game,
    phase: 'claim',
    openClaims: [{seat,type:'hu'}],
    provisionalClaim: {seat:otherSeat,type:'peng'},
  };
  scheduleNext(c.room);
  const deadline = c.room.pendingDeadlines[seat];
  deadline.firesAt -= 100;
  scheduleNext(c.room);
  assert.equal(c.room.pendingDeadlines[seat].firesAt, deadline.firesAt);
});


test('each human seat gets an untimed first discard, then a capped bank', async () => {
  const c = await host();
  for (const seat of [0, 1, 2, 3]) {
    startRoomGame(c.room, DEFAULT_MATCH_CONFIG);
    c.room.seats[seat] = c.room.seats[c.session.seat];
    c.room.game = {...c.room.game, current: seat};
    c.room.game = applyAction(c.room.game, seat, {type:'draw'});
    scheduleNext(c.room);
    assert.equal(c.room.pendingDeadlines[seat], null);
    const tile = c.room.game.players[seat].concealed.findIndex(count => count > 0);
    applyValidatedAction(c.room, seat, {type:'discard', tile});
    assert.equal(c.room.hasDiscardedThisHand[seat], true);
    c.room.game = {...c.room.game, phase:'discard', current:seat};
    c.room.timeBankMs[seat] = 39999;
    scheduleNext(c.room);
    assert.equal(c.room.pendingDeadlines[seat].kind, 'bank');
    scheduleNext(c.room, seat);
    assert.equal(c.room.timeBankMs[seat], 40000);
    c.room.game = {...c.room.game, phase:'draw-game'};
    for (const ready of [0, 1, 2, 3]) requestNextHand(c.room, ready);
    assert.deepEqual(c.room.hasDiscardedThisHand, [false, false, false, false]);
  }
});

test('MCR starts with its own rules and validates flower decisions', async () => {
  const c = await host();
  c.send({ type: 'startGame', config: { ...DEFAULT_MATCH_CONFIG, ruleset: 'mcr' } });
  const { game } = await c.take('state');
  assert.equal(game.ruleset, 'mcr');
  assert.equal(game.mcrRulesVersion, 'wmo-2014');
  assert.equal(c.room.config.minFan, 8);
  assert.equal(game.hongKong, undefined);
  const seat = c.session.seat;
  c.room.game.current = seat;
  c.room.game.phase = 'flower';
  c.room.game.pendingFlower = 34;
  c.room.game.players[seat].flowers = [];
  c.send({ type: 'action', action: { type: 'discard-flower' } });
  const after = (await c.take('state')).game;
  assert.equal(after.phase, 'draw');
  assert.equal(after.players[seat].discards.at(-1), 34);
  assert.equal(after.pendingFlower, null);
});

test('a host leaving the lobby passes hosting to the earliest remaining player', async () => {
  const a = await host(); const b = await client(); const c = await client();
  b.send({ type: 'joinRoom', code: a.session.code, name: 'B' }); const bSeat = (await b.take('joined')).seat;
  c.send({ type: 'joinRoom', code: a.session.code, name: 'C' }); await c.take('joined');
  a.send({ type: 'leaveRoom' });
  let lobby;
  do lobby = await b.take('lobby'); while (lobby.seats[a.session.seat] !== null);
  assert.equal(lobby.hostSeat, bSeat);
  b.send({ type: 'startGame', config: DEFAULT_MATCH_CONFIG });
  assert.equal((await b.take('state')).game.phase, 'draw');
});

test('a timed-out claim passes instead of claiming for the player', async () => {
  const c = await host(); startRoomGame(c.room, DEFAULT_MATCH_CONFIG);
  const seat = c.session.seat;
  const discarder = (seat + 3) % 4;
  const g = c.room.game;
  g.players.forEach(p => p.concealed.fill(0));
  g.players[seat].concealed = parseHand('5w 5w 2t 3t 4t 6t 7t 8t 9t 1o 2o 3o dong');
  g.players[discarder].concealed = parseHand('1w 2w 3w 4w 6w 7w 8w 9w 1o 1o 1o 5t 5t 5w');
  c.room.game = { ...g, phase: 'discard', current: discarder, drewThisTurn: true };
  applyValidatedAction(c.room, discarder, { type: 'discard', tile: parseTile('5w') });
  assert.deepEqual(c.room.game.openClaims, [{ seat, type: 'peng' }]);
  c.room.timeBankMs[seat] = 5;
  scheduleNext(c.room);
  await new Promise(r => setTimeout(r, 60));
  assert.equal(c.room.game.players[seat].melds.length, 0);
  assert.equal(c.room.game.phase, 'draw');
});

test('the next hand waits for every connected player and reports readiness', async () => {
  const a = await host(); const b = await client();
  b.send({ type: 'joinRoom', code: a.session.code, name: 'B' }); const bSeat = (await b.take('joined')).seat;
  a.send({ type: 'startGame', config: DEFAULT_MATCH_CONFIG }); await a.take('state');
  const first = { ...a.room.game, phase: 'draw-game' };
  a.room.game = first;
  a.inbox.length = 0; b.inbox.length = 0;
  a.send({ type: 'nextHand' });
  const waiting = await b.take('state');
  assert.deepEqual(waiting.nextHand, { ready: [a.session.seat], waiting: [bSeat] });
  assert.equal(a.room.game, first);
  b.send({ type: 'nextHand' });
  let started;
  do started = await a.take('state'); while (started.game.phase === 'draw-game');
  assert.equal(started.nextHand, null);
  assert.notEqual(a.room.game, first);
});

test('a waiting player disconnecting lets the ready players continue', async () => {
  const a = await host(); const b = await client();
  b.send({ type: 'joinRoom', code: a.session.code, name: 'B' }); await b.take('joined');
  a.send({ type: 'startGame', config: DEFAULT_MATCH_CONFIG }); await a.take('state');
  const first = { ...a.room.game, phase: 'draw-game' };
  a.room.game = first;
  a.send({ type: 'nextHand' });
  a.send({ type: 'createRoom', name: 'barrier' }); await a.take('error');
  assert.equal(a.room.game, first);
  b.ws.close();
  await once(b.ws, 'close');
  const end = Date.now() + 2000;
  while (a.room.game === first && Date.now() < end) await new Promise(r => setTimeout(r, 5));
  assert.notEqual(a.room.game, first);
});

test('a host disconnecting in the lobby passes hosting to a connected player for good', async () => {
  const a = await host(); const b = await client();
  b.send({ type: 'joinRoom', code: a.session.code, name: 'B' }); const bSeat = (await b.take('joined')).seat;
  const room = a.room;
  a.ws.close();
  let lobby;
  do lobby = await b.take('lobby'); while (lobby.seats[a.session.seat]?.connected !== false);
  assert.equal(lobby.hostSeat, bSeat);
  const back = await client();
  back.send({ type: 'reconnect', code: a.session.code, seat: a.session.seat, token: a.session.token });
  await back.take('reconnected');
  assert.equal(room.hostSeat, bSeat);
});

test('players see the host lobby settings, which only the host can change before the game', async () => {
  const a = await host(); const b = await client();
  b.send({ type: 'joinRoom', code: a.session.code, name: 'B' }); await b.take('joined');
  a.send({ type: 'updateConfig', config: { ...DEFAULT_MATCH_CONFIG, minFan: 1, botLevel: 'easy' } });
  let lobby;
  do lobby = await b.take('lobby'); while (lobby.config?.minFan !== 1);
  assert.equal(lobby.config.botLevel, 'easy');
  assert.equal(lobby.inGame, false);
  b.send({ type: 'updateConfig', config: { ...DEFAULT_MATCH_CONFIG, minFan: 5 } });
  b.send({ type: 'createRoom', name: 'barrier' }); await b.take('error');
  assert.equal(a.room.config.minFan, 1);
  a.send({ type: 'startGame', config: { ...DEFAULT_MATCH_CONFIG, minFan: 2 } });
  do lobby = await b.take('lobby'); while (!lobby.inGame);
  assert.equal(lobby.config.minFan, 2);
  a.send({ type: 'updateConfig', config: { ...DEFAULT_MATCH_CONFIG, minFan: 4 } });
  a.send({ type: 'createRoom', name: 'barrier' }); await a.take('error');
  assert.equal(a.room.config.minFan, 2);
});

test('a finished match returns the room to its lobby for a rematch', async () => {
  const a = await host(); const b = await client();
  b.send({ type: 'joinRoom', code: a.session.code, name: 'B' }); const bSeat = (await b.take('joined')).seat;
  const config = { ...DEFAULT_MATCH_CONFIG, gameLengthRounds: 1, minFan: 1 };
  a.send({ type: 'startGame', config }); await a.take('state');
  b.send({ type: 'returnToLobby' });
  b.send({ type: 'createRoom', name: 'barrier' }); await b.take('error');
  assert.ok(a.room.game, 'a match in progress stays');
  a.room.game = { ...a.room.game, phase: 'draw-game', roundsCompleted: 1 };
  a.inbox.length = 0; b.inbox.length = 0;
  b.send({ type: 'returnToLobby' });
  let lobby;
  do lobby = await a.take('lobby'); while (lobby.inGame);
  assert.equal(a.room.game, null);
  assert.equal(lobby.config.minFan, 1);
  assert.notEqual(lobby.seats[bSeat], null);
  assert.ok(a.room.pendingDeadlines.every((d) => d === null));
  a.send({ type: 'startGame', config });
  const state = await b.take('state');
  assert.equal(state.game.handNumber, 1);
  assert.deepEqual(state.game.scores, [0, 0, 0, 0]);
});

test('a failing automatic turn falls back to a legal action instead of stopping the server', async () => {
  const a = await host();
  a.send({ type: 'startGame', config: DEFAULT_MATCH_CONFIG }); await a.take('state');
  const room = a.room;
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args);
  try {
    room.config = { ...room.config, get botLevel() { throw new Error('boom'); } };
    a.ws.close();
    await once(a.ws, 'close');
    const first = room.game;
    const end = Date.now() + 4000;
    while (room.game === first && Date.now() < end) await new Promise(r => setTimeout(r, 10));
    assert.notEqual(room.game, first);
    assert.ok(errors.some(([message]) => String(message).startsWith('Automatic turn failed')));
  } finally {
    console.error = original;
    for (const deadline of room.pendingDeadlines) if (deadline) clearTimeout(deadline.timer);
  }
});
