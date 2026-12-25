// Administration rows for browser checks, after the fixture's `/__fixture`:
// the fixture participant becomes the administrator «Marta Ruiz», with the
// invitations and participants the round-8 frames show (synthetic people).
const day = 86_400_000;

export async function seedAdministration(database: D1Database, now = Date.now()): Promise<void> {
  const invitation = (id: string, email: string, createdAt: number, expiresAt: number, extra: { acceptedAt?: number; revokedAt?: number } = {}) =>
    database.prepare('INSERT INTO portal_invitation (id,email,tokenDigest,expiresAt,createdAt,acceptedAt,revokedAt) VALUES (?,?,?,?,?,?,?)')
      .bind(id, email, `seed-digest-${id}`, expiresAt, createdAt, extra.acceptedAt ?? null, extra.revokedAt ?? null);
  const person = (id: string, name: string, email: string, role: 'admin' | 'user', admittedAt: number, status: 'active' | 'suspended' = 'active') => [
    database.prepare('INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt) VALUES (?,?,?,1,?,?)').bind(id, name, email, now, now),
    invitation(`seed-${id}`, email, now - 80 * day, admittedAt + 6 * day, { acceptedAt: admittedAt }),
    database.prepare('INSERT INTO portal_participant (userId,invitationId,role,status,admittedAt) VALUES (?,?,?,?,?)').bind(id, `seed-${id}`, role, status, admittedAt),
  ];
  const saved = (id: string) => database.prepare('INSERT INTO portal_aimharder_connection (userId,revision,envelope,updatedAt) VALUES (?,?,?,?)').bind(id, 'seed', 'seed-envelope', now);
  await database.batch([
    database.prepare("UPDATE user SET name='Marta Ruiz' WHERE id='portal-fixture'"),
    database.prepare("UPDATE portal_participant SET role='admin', admittedAt=? WHERE userId='portal-fixture'").bind(now - 60 * day),
    // The fixture's other participant is not part of the frames.
    database.prepare("UPDATE portal_participant SET admittedAt=? WHERE userId='other-participant'").bind(now - 30 * day),
    database.prepare("UPDATE user SET name='Lucía Moreno', email='lucia.moreno@example.com' WHERE id='other-participant'"),
    database.prepare("UPDATE portal_invitation SET email='lucia.moreno@example.com', createdAt=? WHERE id='other-invitation'").bind(now - 13 * day),
    // Invitations that admitted the fixture and seeded people sort below the frames' rows.
    database.prepare("UPDATE portal_invitation SET createdAt=? WHERE id IN (SELECT invitationId FROM portal_participant WHERE userId='portal-fixture')").bind(now - 90 * day),
    saved('other-participant'),
    ...person('seed-javier', 'Javier Ortega', 'javier.ortega@example.com', 'admin', now - 50 * day), saved('seed-javier'),
    ...person('seed-mangeles', 'María de los Ángeles Fernández-Villaverde Castellanos', 'mangeles.fernandezvillaverde.castellanos@example.com', 'user', now - 20 * day),
    ...person('seed-pablo', 'Pablo Sanz', 'pablo.sanz@example.net', 'user', now - 10 * day, 'suspended'), saved('seed-pablo'),
    invitation('seed-sergio', 'sergio.vidal@example.com', now - 12 * day, now - 5 * day, { revokedAt: now - 11 * day }),
    invitation('seed-carmen', 'carmen.lopez@example.net', now - 11 * day, now - 4 * day),
    invitation('seed-alejandro', 'alejandro.martinez-de-la-fuente.entrenamientos@example.net', now - 2 * day, now + 5 * day),
    invitation('seed-ana', 'ana.gil@example.com', now - day, now + 6 * day),
  ]);
}
