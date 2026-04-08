const {PrismaClient} = require('./node_modules/@prisma/client');
const p = new PrismaClient();
async function fix() {
  const users = await p.user.findMany({
    where: { role: 'PATIENT' },
    include: { clinics: true }
  });
  console.log('PATIENT userlar:', users.length);
  for (const u of users) {
    const existing = await p.patient.findFirst({ where: { userId: u.id } });
    if (existing) { console.log(u.email, '- allaqachon bor'); continue; }
    const clinicId = u.clinics?.[0]?.clinicId || '00000000-0000-0000-0000-000000000001';
    await p.patient.create({
      data: {
        userId: u.id,
        clinicId,
        fullName: u.firstName + ' ' + u.lastName,
        phone: u.phone || '+998000000000',
        email: u.email,
      }
    });
    console.log(u.email, '- Patient yaratildi');
  }
  await p.disconnect();
}
fix().catch(e => console.log('ERROR:', e.message));
