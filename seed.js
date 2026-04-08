const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');
const prisma = new PrismaClient();

async function main() {
  const hash = await bcrypt.hash('Admin123!', 10);
  const user = await prisma.user.create({
    data: {
      email: 'admin@dental.uz',
      password: hash,
      firstName: 'Super',
      lastName: 'Admin',
      role: 'SUPER_ADMIN',
      isActive: true,
    }
  });
  console.log('SUPER_ADMIN yaratildi:', user.email);
  console.log('Parol: Admin123!');
  await prisma.$disconnect();
}

main().catch(console.error);