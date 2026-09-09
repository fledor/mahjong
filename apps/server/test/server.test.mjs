import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import WebSocket from 'ws';
import { createServer } from '../dist/server.js';
import { cleanupRooms, getRoom, ROOM_TTL_MS, startRoomGame } from '../dist/rooms.js';
import { advanceToNextHand, scheduleNext } from '../dist/game-loop.js';
import { applyAction } from '@mahjong/rules-engine';
import { DEFAULT_MATCH_CONFIG } from '@mahjong/protocol';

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

test('malformed input is rejected without killing the server or mutating a room', async () => {
  const c = await host();
  for (const value of [null, [], {}, {type:'joinRoom', code:3}, {type:'action', action:null},
    {type:'action', action:{type:'claim', meld:null}}, {type:'startGame',config:{}},
    {type:'startGame',config:{...DEFAULT_MATCH_CONFIG,timeBankSeconds:-1}},
    {type:'startGame',config:{...DEFAULT_MATCH_CONFIG,wenzhouRules:{}}}]) {
    c.send(value); assert.equal((await c.take('error')).message, 'invalid message');
  }
  c.ws.send('{'); assert.equal((await c.take('error')).message, 'malformed message');
  assert.equal(c.room.game, null);
  c.send({type:'startGame',config:DEFAULT_MATCH_CONFIG});
  assert.equal((await c.take('state')).game.phase, 'draw');
});

test('a reconnect replaces the old socket without losing the new seat', async () => {
  const a = await host(); const b = await client();
  const oldSocket = a.room.seats[0].ws;
  const closed = once(a.ws, 'close');
  b.send({type:'reconnect',code:a.session.code,seat:0,token:a.session.token});
  await b.take('reconnected');
  oldSocket.emit('message', Buffer.from(JSON.stringify({type:'leaveRoom'})));
  assert.equal((await closed)[0], 4001);
  assert.ok(a.room.seats[0].ws);
  b.send({type:'startGame',config:DEFAULT_MATCH_CONFIG}); await b.take('state');
  assert.ok(a.room.seats[0].ws);
});

test('one connection cannot occupy multiple rooms; explicit leave invalidates token', async () => {
  const c = await host();
  c.send({type:'createRoom',name:'Again'}); await c.take('error');
  c.send({type:'leaveRoom'});
  c.send({type:'reconnect',code:c.session.code,seat:0,token:c.session.token});
  await c.take('error'); assert.equal(c.room.seats[0], null);
});

test('nextHand cannot skip live hands or advance twice', async () => {
  const c = await host(); startRoomGame(c.room, DEFAULT_MATCH_CONFIG);
  const first = c.room.game;
  c.send({type:'nextHand'});
  c.send({type:'createRoom',name:'barrier'}); await c.take('error');
  assert.equal(c.room.game, first);
  c.room.game = {...first,phase:'draw-game'};
  advanceToNextHand(c.room); const next = c.room.game;
  assert.notEqual(next, first); advanceToNextHand(c.room); assert.equal(c.room.game, next);
});

test('joining gets redacted state and cannot start the host game', async () => {
  const a = await host(); const b = await client();
  b.send({type:'joinRoom',code:a.session.code,name:'Guest'}); await b.take('joined');
  b.send({type:'startGame',config:DEFAULT_MATCH_CONFIG}); await b.take('error');
  a.send({type:'startGame',config:DEFAULT_MATCH_CONFIG});
  const state = await b.take('state');
  assert.equal(state.game.players[0].concealed.slice(1).reduce((a,b)=>a+b,0),0);
  assert.ok(state.game.wall.every(tile => tile === 0));
  assert.equal(state.game.players[1].concealed.reduce((a,b)=>a+b,0),13);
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
  const b = await client(); b.send({type:'reconnect',code:c.session.code,seat:0,token:c.session.token});
  await b.take('reconnected'); assert.equal(c.room.emptySince,null);
});

test('rescheduling debits elapsed time without awarding a decision increment', async () => {
  const c = await host(); startRoomGame(c.room, DEFAULT_MATCH_CONFIG);
  c.room.game = applyAction(c.room.game, 0, {type:'draw'});
  c.room.hasDiscardedThisHand = true;
  scheduleNext(c.room);
  c.room.pendingDeadlines[0].armedAt -= 1000;
  scheduleNext(c.room);
  assert.ok(c.room.timeBankMs[0] <= 19000);
  const bank = c.room.timeBankMs[0];
  scheduleNext(c.room); assert.ok(c.room.timeBankMs[0] <= bank);
});


test('a timed-out discard earns one increment and advances the game', async () => {
  const c = await host(); startRoomGame(c.room, DEFAULT_MATCH_CONFIG);
  c.room.game = applyAction(c.room.game, 0, {type:'draw'});
  c.room.hasDiscardedThisHand = true;
  c.room.timeBankMs[0] = 5;
  scheduleNext(c.room);
  const state = await c.take('state');
  assert.equal(state.game.players[0].discards.length, 1);
  assert.equal(c.room.timeBankMs[0], 3000);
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
  c.room.game = {
    ...c.room.game,
    phase: 'claim',
    openClaims: [{seat:0,type:'hu'}],
    provisionalClaim: {seat:1,type:'peng'},
  };
  scheduleNext(c.room);
  const deadline = c.room.pendingDeadlines[0];
  deadline.firesAt -= 100;
  scheduleNext(c.room);
  assert.equal(c.room.pendingDeadlines[0].firesAt, deadline.firesAt);
});
