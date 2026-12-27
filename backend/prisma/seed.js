import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { DEMO_MATCHES } from '../src/data/demoMatches.js';

const prisma = new PrismaClient();

async function seedMatches() {
  for (const match of DEMO_MATCHES) {
    await prisma.match.upsert({
      where: { id: match.id },
      update: {
        title: match.title,
        series: match.series,
        venue: match.venue,
        format: match.format,
        maxOvers: match.maxOvers,
        teamA: match.teamA,
        teamAShort: match.teamAShort,
        teamB: match.teamB,
        teamBShort: match.teamBShort,
        roster: match.roster,
      },
      create: {
        id: match.id,
        title: match.title,
        series: match.series,
        venue: match.venue,
        format: match.format,
        maxOvers: match.maxOvers,
        teamA: match.teamA,
        teamAShort: match.teamAShort,
        teamB: match.teamB,
        teamBShort: match.teamBShort,
        toss: match.toss,
        status: match.status,
        currentInnings: match.currentInnings,
        battingTeam: match.battingTeam,
        bowlingTeam: match.bowlingTeam,
        target: match.target,
        winner: match.winner,
        statusText: match.statusText,
        roster: match.roster,
        startTime: match.startTime,
      },
    });
  }
  console.log(`Seeded ${DEMO_MATCHES.length} matches.`);
}

async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME?.trim() || 'Match Admin';

  if (!email || !password) {
    console.warn(
      'Skipping admin seed: set ADMIN_EMAIL and ADMIN_PASSWORD in your environment to create the default admin account.'
    );
    return;
  }

  if (password.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters long.');
  }

  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.user.upsert({
    where: { email },
    update: { name, role: 'ADMIN', passwordHash },
    create: {
      email,
      name,
      passwordHash,
      role: 'ADMIN',
    },
  });

  console.log(`Seeded admin account: ${email}`);
}

async function main() {
  await seedMatches();
  await seedAdmin();
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (err) => {
    console.error('Seed failed:', err);
    await prisma.$disconnect();
    process.exit(1);
  });
