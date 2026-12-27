import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioClient } from 'socket.io-client';
import { createTestHarness } from './helpers.js';

function waitForEvent(socket, eventName, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${eventName}`)), timeoutMs);
    socket.once(eventName, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

test('WebSocket /ws replays missed deliveries in ascending order with zero duplicates on reconnect', async () => {
  const harness = await createTestHarness({ maxOvers: 4, withSocket: true });
  let client = null;
  try {
    const baseUrl = await harness.listen();

    // Emit initial 3 deliveries before client connects
    for (let i = 0; i < 3; i++) {
      await harness.simulator.step({
        forcedOutcome: { runs: i % 4, extras: 0, extraType: null, wicket: false },
      });
    }

    // Client connects with since=1 -> expects seq 2 and 3 replayed, NOT 1
    const received = [];
    client = ioClient(baseUrl, {
      path: '/ws',
      transports: ['websocket'],
      query: { matchId: 'demo', since: '1' },
    });
    client.on('ball', (event) => received.push(event));

    const syncInfo = await waitForEvent(client, 'sync_complete');
    assert.equal(syncInfo.lastSeq, 3);
    assert.deepEqual(
      received.map((e) => e.seq),
      [2, 3]
    );

    // Disconnect client, simulate 3 more deliveries while offline
    const lastSeen = received[received.length - 1].seq;
    client.disconnect();

    for (let i = 0; i < 3; i++) {
      await harness.simulator.step({
        forcedOutcome: { runs: 1, extras: 0, extraType: null, wicket: false },
      });
    }

    // Reconnect with since=lastSeen (3) -> expects seq 4, 5, 6 in exact order
    const replayed = [];
    client = ioClient(baseUrl, {
      path: '/ws',
      transports: ['websocket'],
      query: { matchId: 'demo', since: String(lastSeen) },
    });
    client.on('ball', (event) => replayed.push(event));

    const resync = await waitForEvent(client, 'sync_complete');
    assert.equal(resync.lastSeq, 6);
    assert.deepEqual(
      replayed.map((e) => e.seq),
      [4, 5, 6]
    );

    // Live ball after reconnect arrives immediately with seq 7
    const livePromise = waitForEvent(client, 'ball');
    await harness.simulator.step({
      forcedOutcome: { runs: 6, extras: 0, extraType: null, wicket: false },
    });
    const liveBall = await livePromise;
    assert.equal(liveBall.seq, 7);
    assert.equal(liveBall.type, 'ball');
    assert.equal(liveBall.runs, 6);
  } finally {
    client?.disconnect();
    await harness.close();
  }
});

test('WebSocket replay buffers concurrent live balls to prevent gaps or out-of-order delivery', async () => {
  const harness = await createTestHarness({ maxOvers: 4, withSocket: true });
  let client = null;
  try {
    const baseUrl = await harness.listen();

    // Seed 2 balls
    await harness.simulator.step({ forcedOutcome: { runs: 1, extras: 0, extraType: null, wicket: false } });
    await harness.simulator.step({ forcedOutcome: { runs: 2, extras: 0, extraType: null, wicket: false } });

    // Inject artificial latency into getBalls so live balls fire mid-replay
    const originalGetBalls = harness.store.getBalls.bind(harness.store);
    let delayedOnce = false;
    harness.store.getBalls = async (matchId, sinceSeq) => {
      if (!delayedOnce && sinceSeq === 0) {
        delayedOnce = true;
        const snapshot = await originalGetBalls(matchId, sinceSeq);
        await new Promise((r) => setTimeout(r, 120));
        return snapshot;
      }
      return originalGetBalls(matchId, sinceSeq);
    };

    const received = [];
    client = ioClient(baseUrl, {
      path: '/ws',
      transports: ['websocket'],
      query: { matchId: 'demo', since: '0' },
    });
    client.on('ball', (event) => received.push(event.seq));

    // Wait briefly so socket enters syncing state, then emit balls 3 & 4
    await new Promise((r) => setTimeout(r, 40));
    await harness.simulator.step({ forcedOutcome: { runs: 4, extras: 0, extraType: null, wicket: false } });
    await harness.simulator.step({ forcedOutcome: { runs: 0, extras: 0, extraType: null, wicket: false } });

    const syncInfo = await waitForEvent(client, 'sync_complete');
    assert.equal(syncInfo.lastSeq, 4);
    assert.deepEqual(received, [1, 2, 3, 4]);
  } finally {
    client?.disconnect();
    await harness.close();
  }
});
