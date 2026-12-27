import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createTestHarness } from './helpers.js';

test('API contract: health, auth, matches, balls?since, predictions, leaderboard, chat, ask, admin simulate', async () => {
  const harness = await createTestHarness({ maxOvers: 2 });
  try {
    // GET /api/health
    const health = await request(harness.app).get('/api/health').expect(200);
    assert.deepEqual(health.body, { status: 'ok' });

    // POST /api/auth/signup — always returns FAN role even if client passes role: ADMIN
    const signup = await request(harness.app)
      .post('/api/auth/signup')
      .send({ email: 'fan1@example.com', password: 'password123', name: 'Fan One', role: 'ADMIN' })
      .expect(201);
    assert.ok(signup.body.token);
    assert.equal(signup.body.user.role, 'FAN');
    const fanToken = signup.body.token;

    // Duplicate signup -> 409
    await request(harness.app)
      .post('/api/auth/signup')
      .send({ email: 'fan1@example.com', password: 'password123', name: 'Fan One' })
      .expect(409);

    // Invalid login -> 401
    await request(harness.app)
      .post('/api/auth/login')
      .send({ email: 'fan1@example.com', password: 'wrongpassword' })
      .expect(401);

    // Valid fan login -> 200
    const login = await request(harness.app)
      .post('/api/auth/login')
      .send({ email: 'fan1@example.com', password: 'password123' })
      .expect(200);
    assert.ok(login.body.token);

    // Admin login -> 200
    const adminLogin = await request(harness.app)
      .post('/api/auth/login')
      .send({ email: 'admin@test.local', password: 'adminpass123' })
      .expect(200);
    const adminToken = adminLogin.body.token;

    // GET /api/matches
    const matchesRes = await request(harness.app).get('/api/matches').expect(200);
    assert.ok(Array.isArray(matchesRes.body.matches));
    assert.ok(matchesRes.body.matches.some((m) => m.id === 'demo'));

    // POST /api/matches/demo/simulate rejected for anonymous (401) and fan (403)
    await request(harness.app).post('/api/matches/demo/simulate').expect(401);
    await request(harness.app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`)
      .expect(403);

    // POST /api/matches/demo/predictions before over 1 starts
    await request(harness.app)
      .post('/api/matches/demo/predictions')
      .send({ innings: 1, over: 1, bucket: '6-10' })
      .expect(401);

    await request(harness.app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' })
      .expect(201);

    // Admin triggers 3 balls via /simulate
    for (const runs of [4, 1, 2]) {
      await request(harness.app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'step', outcome: { runs, extras: 0, extraType: null, wicket: false } })
        .expect(200);
    }

    // GET /api/matches/demo/balls?since=1 returns seq 2 and 3 in order
    const sinceRes = await request(harness.app).get('/api/matches/demo/balls?since=1').expect(200);
    assert.deepEqual(
      sinceRes.body.balls.map((b) => b.seq),
      [2, 3]
    );
    assert.equal(sinceRes.body.balls[0].type, 'ball');

    // Prediction for over 1 is now closed (409) because ball 1 was bowled
    await request(harness.app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '0-5' })
      .expect(409);

    // GET /api/matches/demo/leaderboard
    const lb = await request(harness.app).get('/api/matches/demo/leaderboard').expect(200);
    assert.ok(Array.isArray(lb.body.leaderboard));

    // POST /api/matches/demo/chat
    const chatOk = await request(harness.app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Great cover drive!' })
      .expect(201);
    assert.equal(chatOk.body.message.text, 'Great cover drive!');

    // POST /api/matches/demo/ask
    const askRes = await request(harness.app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who is the top scorer?' })
      .expect(200);
    assert.equal(typeof askRes.body.answer, 'string');
    assert.match(askRes.body.answer, /Aarav Sharma/);
  } finally {
    await harness.close();
  }
});
