import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createChatRateLimiter } from '../src/middleware/rateLimiter.js';
import { runFallbackModeration } from '../src/services/ai/moderation.js';
import { buildFallbackCommentary } from '../src/services/ai/commentary.js';
import { answerFromContext, buildMatchFactContext } from '../src/services/ai/askMatch.js';
import { buildMatchSnapshot } from '../src/domain/matchState.js';
import { DEMO_MATCHES } from '../src/data/demoMatches.js';
import { createTestHarness } from './helpers.js';

test('chat rate limiter allows 5 messages per 10s and rejects the 6th with HTTP 429', async () => {
  let fakeNow = 1000;
  const limiter = createChatRateLimiter({ maxMessages: 5, windowMs: 10_000, now: () => fakeNow });
  const harness = await createTestHarness({ chatRateLimiter: limiter });

  try {
    const signup = await request(harness.app)
      .post('/api/auth/signup')
      .send({ email: 'chatter@example.com', password: 'password123', name: 'Chatter' })
      .expect(201);
    const token = signup.body.token;

    for (let i = 1; i <= 5; i++) {
      await request(harness.app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${token}`)
        .send({ text: `Message ${i}` })
        .expect(201);
    }

    // 6th message within 10s -> 429
    await request(harness.app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Message 6 too fast' })
      .expect(429);

    // After 10 seconds -> allowed again
    fakeNow += 10_001;
    await request(harness.app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Allowed again' })
      .expect(201);
  } finally {
    await harness.close();
  }
});

test('chat moderation rejects abusive messages with HTTP 422', async () => {
  const harness = await createTestHarness();
  try {
    const signup = await request(harness.app)
      .post('/api/auth/signup')
      .send({ email: 'mod@example.com', password: 'password123', name: 'Mod User' })
      .expect(201);
    const token = signup.body.token;

    assert.equal(runFallbackModeration('You are a fucking idiot').allowed, false);
    assert.equal(runFallbackModeration('What a brilliant yorker!').allowed, true);

    const rejected = await request(harness.app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Stop cheating you bastard' })
      .expect(422);
    assert.match(rejected.body.error, /blocked|inappropriate/i);

    // Ensure rejected message was not stored in chat history
    const chatList = await request(harness.app).get('/api/matches/demo/chat').expect(200);
    assert.equal(chatList.body.messages.length, 0);
  } finally {
    await harness.close();
  }
});

test('Ask the Match uses stored match data strictly and never invents unavailable facts', () => {
  const match = DEMO_MATCHES[0];
  const balls = [
    { seq: 1, innings: 1, over: 1, ball: 1, legal: true, runs: 4, extras: 0, totalRuns: 4, wicket: false, batter: 'Aarav Sharma', nonStriker: 'Rohan Kulkarni', bowler: 'Arjun Nair' },
    { seq: 2, innings: 1, over: 1, ball: 2, legal: true, runs: 0, extras: 0, totalRuns: 0, wicket: true, wicketType: 'bowled', batter: 'Aarav Sharma', nonStriker: 'Rohan Kulkarni', bowler: 'Arjun Nair' },
  ];
  const snapshot = buildMatchSnapshot(match, balls);
  const ctx = buildMatchFactContext(match, snapshot);

  assert.match(answerFromContext('Who is the top scorer?', ctx), /Aarav Sharma/);
  assert.match(answerFromContext('How many wickets have fallen?', ctx), /1 wicket/);
  assert.match(answerFromContext('What is the current run rate?', ctx), /12/);
  assert.match(answerFromContext('Who is currently bowling?', ctx), /Arjun Nair/);

  // Unsupported external facts must explicitly state unavailability
  assert.equal(
    answerFromContext('What is the weather forecast tomorrow?', ctx),
    'The current match data does not contain that information.'
  );
  assert.equal(
    answerFromContext('What is the player salary?', ctx),
    'The current match data does not contain that information.'
  );
});

test('fallback commentary produces crisp realistic lines for every delivery type', () => {
  assert.match(buildFallbackCommentary({ seq: 1, over: 1, ball: 1, batter: 'Aarav', bowler: 'Arjun', runs: 4, extras: 0, wicket: false }), /FOUR/);
  assert.match(buildFallbackCommentary({ seq: 2, over: 1, ball: 2, batter: 'Aarav', bowler: 'Arjun', runs: 6, extras: 0, wicket: false }), /SIX/);
  assert.match(buildFallbackCommentary({ seq: 3, over: 1, ball: 3, batter: 'Aarav', bowler: 'Arjun', runs: 0, extras: 0, wicket: true, wicketType: 'bowled' }), /Bowled/);
  assert.match(buildFallbackCommentary({ seq: 4, over: 1, ball: 4, batter: 'Aarav', bowler: 'Arjun', runs: 0, extras: 1, extraType: 'wide', wicket: false }), /Wide/);
});
