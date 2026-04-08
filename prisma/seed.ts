import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  // ─── Super Admin ─────────────────────────────────────────────────
  const adminPassword = await bcrypt.hash('Admin@123456', 12);
  const superAdmin = await prisma.user.upsert({
    where: { email: 'admin@dentalcrm.com' },
    update: {},
    create: {
      email: 'admin@dentalcrm.com',
      firstName: 'Super',
      lastName: 'Admin',
      password: adminPassword,
      role: UserRole.SUPER_ADMIN,
      isActive: true,
    },
  });
  console.log(`✅ Super Admin created: ${superAdmin.email}`);

  // ─── Sample Clinic ───────────────────────────────────────────────
  const clinic = await prisma.clinic.upsert({
    where: { id: '00000000-0000-0000-0000-000000000001' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-000000000001',
      name: 'Bright Smile Dental Clinic',
      address: 'Tashkent, Amir Temur Ave 15',
      phone: '+998712345678',
      email: 'info@brightsmile.uz',
      timezone: 'Asia/Tashkent',
    },
  });
  console.log(`✅ Clinic created: ${clinic.name}`);

  // ─── Sample Doctor ───────────────────────────────────────────────
  const doctorPassword = await bcrypt.hash('Doctor@123', 12);
  const doctor = await prisma.user.upsert({
    where: { email: 'doctor@brightsmile.uz' },
    update: {},
    create: {
      email: 'doctor@brightsmile.uz',
      firstName: 'Alisher',
      lastName: 'Umarov',
      password: doctorPassword,
      role: UserRole.DOCTOR,
      isActive: true,
    },
  });

  await prisma.userClinic.upsert({
    where: { userId_clinicId: { userId: doctor.id, clinicId: clinic.id } },
    update: {},
    create: { userId: doctor.id, clinicId: clinic.id, isPrimary: true },
  });
  console.log(`✅ Doctor created: ${doctor.email}`);

  // ─── Assistant ───────────────────────────────────────────────────
  const assistantPassword = await bcrypt.hash('Assistant@123', 12);
  const assistant = await prisma.user.upsert({
    where: { email: 'assistant@brightsmile.uz' },
    update: {},
    create: {
      email: 'assistant@brightsmile.uz',
      firstName: 'Malika',
      lastName: 'Karimova',
      password: assistantPassword,
      role: UserRole.ASSISTANT,
      isActive: true,
    },
  });

  await prisma.userClinic.upsert({
    where: { userId_clinicId: { userId: assistant.id, clinicId: clinic.id } },
    update: {},
    create: { userId: assistant.id, clinicId: clinic.id, isPrimary: true },
  });
  console.log(`✅ Assistant created: ${assistant.email}`);

  // ─── Sample Services ─────────────────────────────────────────────
  const services = [
    { name: 'Consultation', price: 50000, duration: 30, description: 'Initial consultation' },
    { name: 'Teeth Cleaning', price: 120000, duration: 45, description: 'Professional cleaning' },
    { name: 'X-Ray (Single)', price: 30000, duration: 15, description: 'Dental X-ray' },
    { name: 'Tooth Extraction', price: 80000, duration: 30, description: 'Simple extraction' },
    { name: 'Root Canal', price: 350000, duration: 90, description: 'Root canal treatment' },
    { name: 'Composite Filling', price: 150000, duration: 45, description: 'Tooth-colored filling' },
    { name: 'Crown Installation', price: 500000, duration: 60, description: 'Ceramic crown' },
    { name: 'Teeth Whitening', price: 400000, duration: 60, description: 'Professional whitening' },
    { name: 'Orthodontic Braces (Monthly)', price: 200000, duration: 30, description: 'Brace adjustment' },
    { name: 'Dental Implant', price: 2500000, duration: 120, description: 'Full implant procedure' },
  ];

  for (const svc of services) {
    await prisma.service.upsert({
      where: { id: `00000000-0000-0000-0000-${services.indexOf(svc).toString().padStart(12, '0')}` },
      update: {},
      create: {
        id: `00000000-0000-0000-0000-${services.indexOf(svc).toString().padStart(12, '0')}`,
        clinicId: clinic.id,
        ...svc,
      },
    });
  }
  console.log(`✅ ${services.length} services seeded`);

  // ─── Sample Patients ─────────────────────────────────────────────
  const patients = [
    {
      fullName: 'Bobur Rahimov',
      phone: '+998901112233',
      email: 'bobur@gmail.com',
      dateOfBirth: new Date('1985-03-15'),
      gender: 'male',
      bloodType: 'A+',
      allergies: ['penicillin'],
      medicalHistory: 'Hypertension, takes Lisinopril 10mg daily',
    },
    {
      fullName: 'Nodira Yusupova',
      phone: '+998902223344',
      email: 'nodira@mail.uz',
      dateOfBirth: new Date('1992-07-22'),
      gender: 'female',
      bloodType: 'O+',
      allergies: [],
      medicalHistory: 'No significant medical history',
    },
    {
      fullName: 'Jasur Toshmatov',
      phone: '+998903334455',
      dateOfBirth: new Date('1978-11-08'),
      gender: 'male',
      bloodType: 'B-',
      allergies: ['ibuprofen', 'aspirin'],
      medicalHistory: 'Diabetes Type 2, takes Metformin',
    },
  ];

  const createdPatients = [];
  for (const p of patients) {
    const patient = await prisma.patient.upsert({
      where: { phone: p.phone } as any,
      update: {},
      create: { clinicId: clinic.id, ...p },
    });
    createdPatients.push(patient);
  }
  console.log(`✅ ${patients.length} sample patients seeded`);

  // ─── Super Admin Clinic Assignment ───────────────────────────────
  await prisma.userClinic.upsert({
    where: { userId_clinicId: { userId: superAdmin.id, clinicId: clinic.id } },
    update: {},
    create: { userId: superAdmin.id, clinicId: clinic.id, isPrimary: true },
  });

  console.log('\n🎉 Seeding complete!\n');
  console.log('─'.repeat(50));
  console.log('Test credentials:');
  console.log('  SUPER_ADMIN  →  admin@dentalcrm.com     / Admin@123456');
  console.log('  DOCTOR       →  doctor@brightsmile.uz   / Doctor@123');
  console.log('  ASSISTANT    →  assistant@brightsmile.uz / Assistant@123');
  console.log(`  Clinic ID    →  ${clinic.id}`);
  console.log('─'.repeat(50));
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
