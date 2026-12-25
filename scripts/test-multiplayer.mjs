import assert from 'node:assert/strict';
import WebSocket from 'ws';

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const WS_BASE = BASE_URL.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:');
const TEST_AI = process.env.TEST_AI === '1';

function waitForState(client, predicate, label, timeoutMs = 15000) {
  if (client.state && predicate(client.state)) {
    return Promise.resolve(client.state);
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Timeout waiting for state (${label}). Last phase=${client.state?.phase}`));
    }, timeoutMs);

    const listener = (state) => {
      if (predicate(state)) {
        cleanup();
        resolve(state);
      }
    };

    const cleanup = () => {
      clearTimeout(timer);
      client.listeners.delete(listener);
    };

    client.listeners.add(listener);
  });
}

function connectWsClient(roomCode, token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(
      `${WS_BASE}/ws?room=${encodeURIComponent(roomCode)}&token=${encodeURIComponent(token)}`,
      {
        headers: {
          Origin: BASE_URL,
          'User-Agent': 'budybak-e2e-test/1.0',
        },
      }
    );
    const client = {
      ws,
      state: null,
      errors: [],
      listeners: new Set(),
      send(payload) {
        ws.send(JSON.stringify(payload));
      },
      close() {
        ws.close();
      },
    };

    const openTimer = setTimeout(() => reject(new Error('WebSocket open timeout')), 10000);

    ws.on('open', () => {
      clearTimeout(openTimer);
      resolve(client);
    });

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString('utf8'));
      if (msg.type === 'room_state') {
        // Security check: never leak secret phrase/synonyms during 'playing'
        if (msg.state?.phase === 'playing') {
          const serialized = JSON.stringify(msg.state);
          assert.equal(serialized.includes('"synonyms"'), false, 'Payload leaked synonyms!');
          for (const slot of msg.state.currentRound?.letterSlots ?? []) {
            if (!slot.isSpace && !slot.isRevealed) {
              assert.equal(slot.char, '', 'Hidden letter slot leaked char!');
            }
          }
        }
        client.state = msg.state;
        for (const fn of client.listeners) fn(msg.state);
      } else if (msg.type === 'error') {
        client.errors.push(msg.message);
      }
    });

    ws.on('error', (err) => {
      clearTimeout(openTimer);
      reject(err);
    });
  });
}

async function run() {
  console.log(`[test-multiplayer] Target: ${BASE_URL}`);

  // 1. Health check
  const healthRes = await fetch(`${BASE_URL}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  console.log('1. /api/health OK:', health);

  // 2. Legacy public AI endpoint must be blocked
  const legacyRes = await fetch(`${BASE_URL}/api/rounds/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ themePack: 'random', count: 3 }),
  });
  assert.equal(legacyRes.status, 403);
  console.log('2. Public AI endpoint blocked (403) OK');

  // 3. Host creates room
  const createRes = await fetch(`${BASE_URL}/api/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'HostBudi', avatar: '🦊' }),
  });
  assert.equal(createRes.status, 201);
  const hostCreds = await createRes.json();
  assert.ok(hostCreds.roomCode && hostCreds.playerToken);
  console.log(`3. Room created: ${hostCreds.roomCode}`);

  // 4. Duplicate name rejected
  const dupRes = await fetch(`${BASE_URL}/api/rooms/${hostCreds.roomCode}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'hostbudi', avatar: '🐱' }),
  });
  assert.equal(dupRes.status, 409);
  console.log('4. Duplicate name rejected (409) OK');

  // 5. Client 2 joins room
  const joinRes = await fetch(`${BASE_URL}/api/rooms/${hostCreds.roomCode}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Sinta', avatar: '🐱' }),
  });
  assert.equal(joinRes.status, 200);
  const guestCreds = await joinRes.json();
  console.log('5. Guest Sinta joined room OK');

  // 6. Both connect WebSocket
  let hostWs = await connectWsClient(hostCreds.roomCode, hostCreds.playerToken);
  const guestWs = await connectWsClient(guestCreds.roomCode, guestCreds.playerToken);

  await Promise.all([
    waitForState(hostWs, (s) => s.players.length === 2, 'host sees 2 players'),
    waitForState(guestWs, (s) => s.players.length === 2, 'guest sees 2 players'),
  ]);
  console.log('6. Lobby synced (2 players on both WS clients) OK');

  // 7. Host prepares rounds
  hostWs.send({ type: 'update_config', themePack: 'random', totalRounds: 3, roundDurationSec: 45 });
  hostWs.send({ type: TEST_AI ? 'prepare_ai' : 'prepare_studio' });
  await Promise.all([
    waitForState(hostWs, (s) => s.roundsReadyCount === 3 && !s.isGenerating, 'host rounds ready', TEST_AI ? 45000 : 10000),
    waitForState(guestWs, (s) => s.roundsReadyCount === 3 && !s.isGenerating, 'guest rounds ready', TEST_AI ? 45000 : 10000),
  ]);
  console.log(`7. Rounds prepared (${TEST_AI ? 'AI' : 'Studio'}) and synced OK`);

  // 8. Host starts game
  hostWs.send({ type: 'start_game' });
  const [hPlay, gPlay] = await Promise.all([
    waitForState(hostWs, (s) => s.phase === 'playing', 'host playing'),
    waitForState(guestWs, (s) => s.phase === 'playing', 'guest playing'),
  ]);
  assert.equal(hPlay.currentRound.imageUrl, gPlay.currentRound.imageUrl);
  assert.equal(hPlay.currentRound.roundIndex, 0);
  console.log('8. Game started & image/round synced OK');

  // 9. Verify round image is valid (either opaque /api/rooms/... URL or data:image/svg+xml)
  if (hPlay.currentRound.imageUrl.startsWith('/')) {
    const imgRes = await fetch(`${BASE_URL}${hPlay.currentRound.imageUrl}`);
    assert.equal(imgRes.status, 200);
    assert.equal(hPlay.currentRound.imageUrl.includes('powerbank'), false);
    assert.equal(hPlay.currentRound.imageUrl.includes('dompet'), false);
  } else {
    assert.ok(hPlay.currentRound.imageUrl.startsWith('data:image/svg+xml'));
  }
  console.log('9. Round image accessible & answer-safe OK');

  // 10. Guest sends wrong guess -> visible in both feeds
  guestWs.send({ type: 'submit_guess', text: 'zz' });
  await Promise.all([
    waitForState(hostWs, (s) => s.messages.some((m) => m.type === 'wrong' && m.text === 'zz'), 'host sees wrong guess'),
    waitForState(guestWs, (s) => s.messages.some((m) => m.type === 'wrong' && m.text === 'zz'), 'guest sees wrong guess'),
  ]);
  console.log('10. Wrong guess broadcast synced OK');

  // 11. Reconnect test: host closes WS and reconnects with session token
  hostWs.close();
  await waitForState(guestWs, (s) => s.players.some((p) => p.name === 'HostBudi' && p.online === false), 'guest sees host offline');
  hostWs = await connectWsClient(hostCreds.roomCode, hostCreds.playerToken);
  await waitForState(guestWs, (s) => s.players.some((p) => p.name === 'HostBudi' && p.online === true), 'guest sees host back online');
  console.log('11. Disconnect & reconnect session restore OK');

  // 12. Host skips round -> reveal modal with phrase + roast
  hostWs.send({ type: 'skip_round' });
  const [hRev, gRev] = await Promise.all([
    waitForState(hostWs, (s) => s.phase === 'round_reveal' && s.roundSummary && !s.roundSummary.roastLoading, 'host reveal', 20000),
    waitForState(guestWs, (s) => s.phase === 'round_reveal' && s.roundSummary && !s.roundSummary.roastLoading, 'guest reveal', 20000),
  ]);
  assert.ok(hRev.roundSummary.phrase);
  assert.equal(hRev.roundSummary.phrase, gRev.roundSummary.phrase);
  console.log(`12. Round reveal synced (answer: "${hRev.roundSummary.phrase}") OK`);

  // 13. Host continues to round 2 -> guess exact answer on round 2!
  hostWs.send({ type: 'continue_reveal' });
  await Promise.all([
    waitForState(hostWs, (s) => s.phase === 'playing' && s.currentRound?.roundIndex === 1, 'host round 2'),
    waitForState(guestWs, (s) => s.phase === 'playing' && s.currentRound?.roundIndex === 1, 'guest round 2'),
  ]);
  console.log('13. Advanced to Round 2 synced OK');

  hostWs.close();
  guestWs.close();
  console.log('ALL MULTIPLAYER TESTS PASSED!');
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
