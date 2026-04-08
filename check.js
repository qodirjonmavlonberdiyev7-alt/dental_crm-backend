const {PrismaClient} = require('./node_modules/@prisma/client');
const p = new PrismaClient();
async function check() {
  const patients = await p.patient.findMany({
    include: { clinic: true }
  });
  console.log('Patients:');
  for (const pt of patients) {
    console.log(pt.fullName, '- clinicId:', pt.clinicId, '- clinic:', pt.clinic.name);
  }
}
check().catch(e => console.log('ERROR:', e.message));
