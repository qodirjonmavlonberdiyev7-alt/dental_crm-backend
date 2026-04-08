import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  CreateUserDto,
  UpdateUserDto,
  AssignClinicDto,
  CreateClinicDto,
  UpdateClinicDto,
} from './dto/user.dto';
import { PaginationDto, paginate } from '../../common/dto/pagination.dto';
import { UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  // ─── RBAC ─────────────────────────────────────────────────────────
  private checkCreatePermission(actorRole: UserRole, targetRole: UserRole) {
    if (actorRole === UserRole.SUPER_ADMIN) return;

    if (actorRole === UserRole.CLINIC_ADMIN) {
      const allowed: UserRole[] = [UserRole.DOCTOR, UserRole.ASSISTANT, UserRole.NURSE];
      if (!allowed.includes(targetRole)) {
        throw new ForbiddenException('Klinika admini faqat shifokor, yordamchi yoki hamshira yarata oladi');
      }
      return;
    }

    if (actorRole === UserRole.DOCTOR) {
      if (targetRole !== UserRole.ASSISTANT && targetRole !== UserRole.NURSE) {
        throw new ForbiddenException('Shifokor faqat yordamchi yoki hamshira yarata oladi');
      }
      return;
    }

    throw new ForbiddenException('Ruxsat yo\'q');
  }

  // ─── Users ────────────────────────────────────────────────────────

  async createUser(dto: CreateUserDto, actorId: string, actorRole: UserRole) {
    this.checkCreatePermission(actorRole, dto.role);

    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException('Bu email allaqachon ro\'yxatdan o\'tgan');

    const hashedPassword = await bcrypt.hash(dto.password, 12);

    const user = await this.prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          firstName: dto.firstName,
          lastName: dto.lastName,
          email: dto.email,
          phone: dto.phone,
          role: dto.role,
          password: hashedPassword,
        },
        select: {
          id: true, email: true, firstName: true,
          lastName: true, role: true, isActive: true, createdAt: true,
        },
      });

      if (dto.clinicId) {
        const clinic = await tx.clinic.findUnique({ where: { id: dto.clinicId } });
        if (clinic) {
          await tx.userClinic.create({
            data: { userId: newUser.id, clinicId: dto.clinicId, isPrimary: true },
          });
        }
      }

      return newUser;
    });

    await this.auditService.log({
      userId: actorId,
      action: 'CREATE',
      entity: 'User',
      entityId: user.id,
      newValues: { email: user.email, role: user.role },
    });

    return user;
  }

   async findAllUsers(pagination: PaginationDto, clinicId?: string) {
    const { skip, limit, search, sortBy, sortOrder } = pagination;

    const where: any = { deletedAt: null };

    // clinicId — pagination dan yoki parameter dan
    const filterClinicId = clinicId || (pagination as any).clinicId;

    if (filterClinicId) {
      where.clinics = {
        some: {
          clinicId: filterClinicId,
        },
      };
    }

    if (search) {
      where.OR = [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    const orderBy: any = sortBy
      ? { [sortBy]: sortOrder ?? 'desc' }
      : { createdAt: 'desc' };

    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        select: {
          id: true, email: true, firstName: true, lastName: true,
          phone: true, role: true, isActive: true, lastLoginAt: true, createdAt: true,
          clinics: {
            include: { clinic: { select: { id: true, name: true } } },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return paginate(data, total, pagination);
  }

  async findOneUser(id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true, email: true, firstName: true, lastName: true,
        phone: true, role: true, isActive: true, lastLoginAt: true, createdAt: true,
        clinics: { include: { clinic: true } },
      },
    });
    if (!user) throw new NotFoundException(`Foydalanuvchi topilmadi: #${id}`);
    return user;
  }

  async updateUser(id: string, dto: UpdateUserDto, actorId: string) {
    const user = await this.findOneUser(id);

    if (dto.email && dto.email !== user.email) {
      const exists = await this.prisma.user.findUnique({ where: { email: dto.email } });
      if (exists) throw new ConflictException('Bu email allaqachon ishlatilmoqda');
    }

    const { clinicId, ...updateData } = dto;

    const updated = await this.prisma.user.update({
      where: { id },
      data: updateData,
      select: {
        id: true, email: true, firstName: true, lastName: true,
        phone: true, role: true, isActive: true,
      },
    });

    await this.auditService.log({
      userId: actorId,
      action: 'UPDATE',
      entity: 'User',
      entityId: id,
      oldValues: { email: user.email, role: user.role },
      newValues: dto,
    });

    return updated;
  }

  async deactivateUser(id: string, actorId: string) {
    await this.findOneUser(id);

    await this.prisma.user.update({
      where: { id },
      data: { isActive: false, deletedAt: new Date(), refreshToken: null },
    });

    await this.auditService.log({
      userId: actorId,
      action: 'DELETE',
      entity: 'User',
      entityId: id,
    });

    return { message: 'Foydalanuvchi bloklandi' };
  }

  async assignToClinic(userId: string, dto: AssignClinicDto, actorId: string) {
    await this.findOneUser(userId);

    const clinicId = dto.clinicId as string;

    const clinic = await this.prisma.clinic.findUnique({ where: { id: clinicId } });
    if (!clinic) throw new NotFoundException('Klinika topilmadi');

    const existing = await this.prisma.userClinic.findUnique({
      where: { userId_clinicId: { userId, clinicId } },
    });

    if (existing) throw new ConflictException('Foydalanuvchi bu klinikaga allaqachon bog\'langan');

    if (dto.isPrimary) {
      await this.prisma.userClinic.updateMany({
        where: { userId, isPrimary: true },
        data: { isPrimary: false },
      });
    }

    const assignment = await this.prisma.userClinic.create({
      data: { userId, clinicId, isPrimary: dto.isPrimary ?? false },
      include: { clinic: { select: { id: true, name: true } } },
    });

    await this.auditService.log({
      userId: actorId,
      action: 'UPDATE',
      entity: 'UserClinic',
      entityId: userId,
      newValues: { clinicId: dto.clinicId },
    });

    return assignment;
  }

  // ─── Clinics ──────────────────────────────────────────────────────

  async createClinic(dto: CreateClinicDto, actorId: string) {
    // Unique raqam generatsiya qilish
    let clinicNumber = dto.clinicNumber;
    if (!clinicNumber) {
      let counter = await this.prisma.clinic.count();
      let candidate = `XR-${String(counter + 1).padStart(3, '0')}`;
      // Mavjud raqam bo'lsa keyingisini olish
      while (await this.prisma.clinic.findUnique({ where: { clinicNumber: candidate } })) {
        counter++;
        candidate = `XR-${String(counter + 1).padStart(3, '0')}`;
      }
      clinicNumber = candidate;
    } else {
      const existingNumber = await this.prisma.clinic.findUnique({ where: { clinicNumber } });
      if (existingNumber) {
        throw new ConflictException(`Bu klinika raqami allaqachon mavjud: ${clinicNumber}`);
      }
    }

    const clinic = await this.prisma.$transaction(async (tx) => {
      const newClinic = await tx.clinic.create({
        data: {
          name: dto.name,
          clinicNumber,
          district: dto.district,
          address: dto.address,
          phone: dto.phone,
          email: dto.email,
          timezone: dto.timezone || 'Asia/Tashkent',
        },
      });

      if (dto.adminId) {
        const adminUser = await tx.user.findUnique({ where: { id: dto.adminId } });
        if (adminUser) {
          // Faqat 1 ta admin bo'lishi kerak
          const existingAdmin = await tx.userClinic.findFirst({
            where: {
              clinicId: newClinic.id,
              user: { role: UserRole.CLINIC_ADMIN },
            },
          });
          if (existingAdmin) {
            throw new ConflictException('Bu klinikada allaqachon admin mavjud');
          }

          await tx.user.update({
            where: { id: dto.adminId },
            data: { role: UserRole.CLINIC_ADMIN },
          });
          await tx.userClinic.create({
            data: { userId: dto.adminId, clinicId: newClinic.id, isPrimary: true },
          });
        }
      }

      return newClinic;
    });

    await this.auditService.log({
      userId: actorId,
      clinicId: clinic.id,
      action: 'CREATE',
      entity: 'Clinic',
      entityId: clinic.id,
      newValues: { name: dto.name, district: dto.district, clinicNumber },
    });

    return clinic;
  }

  async updateClinic(clinicId: string, dto: UpdateClinicDto, actorId: string) {
    const clinic = await this.prisma.clinic.findUnique({ where: { id: clinicId } });
    if (!clinic) throw new NotFoundException('Klinika topilmadi');

    const updated = await this.prisma.clinic.update({
      where: { id: clinicId },
      data: dto,
    });

    await this.auditService.log({
      userId: actorId,
      clinicId,
      action: 'UPDATE',
      entity: 'Clinic',
      entityId: clinicId,
      newValues: dto,
    });

    return updated;
  }

  async findAllClinics(pagination: PaginationDto, district?: string) {
    const { skip, limit, search } = pagination;

    const where: any = {};

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { clinicNumber: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (district) {
      where.district = district;
    }

    const [data, total] = await Promise.all([
      this.prisma.clinic.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { users: true, patients: true } },
          users: {
            where: { user: { role: UserRole.CLINIC_ADMIN } },
            include: {
              user: {
                select: {
                  id: true, firstName: true, lastName: true, email: true,
                },
              },
            },
            take: 1,
          },
        },
      }),
      this.prisma.clinic.count({ where }),
    ]);

    return paginate(data, total, pagination);
  }

  async findOneClinic(clinicId: string) {
    const clinic = await this.prisma.clinic.findUnique({
      where: { id: clinicId },
      include: {
        _count: { select: { users: true, patients: true, appointments: true } },
        users: {
          include: {
            user: {
              select: {
                id: true, firstName: true, lastName: true,
                email: true, role: true, isActive: true,
              },
            },
          },
        },
      },
    });
    if (!clinic) throw new NotFoundException('Klinika topilmadi');
    return clinic;
  }

  async getClinicStats(clinicId: string) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);

    const [
      totalPatients,
      todayAppointments,
      monthRevenue,
      totalDebts,
      staffCount,
    ] = await Promise.all([
      this.prisma.patient.count({ where: { clinicId, deletedAt: null } }),
      this.prisma.appointment.count({
        where: { clinicId, startTime: { gte: today }, deletedAt: null },
      }),
      this.prisma.payment.aggregate({
        where: { patient: { clinicId }, paidAt: { gte: monthStart } },
        _sum: { amount: true },
      }),
      this.prisma.debt.aggregate({
        where: { patient: { clinicId }, isPaid: false },
        _sum: { remaining: true },
      }),
      this.prisma.userClinic.count({
        where: {
          clinicId,
          user: {
            role: {
              in: [
                UserRole.DOCTOR, UserRole.ASSISTANT,
                UserRole.NURSE, UserRole.CLINIC_ADMIN,
              ],
            },
            isActive: true,
          },
        },
      }),
    ]);

    return {
      totalPatients,
      todayAppointments,
      monthRevenue: Number(monthRevenue._sum.amount) || 0,
      totalDebts: Number(totalDebts._sum.remaining) || 0,
      staffCount,
    };
  }

  async deleteClinic(clinicId: string, actorId: string) {
    const clinic = await this.prisma.clinic.findUnique({ where: { id: clinicId } });
    if (!clinic) throw new NotFoundException('Klinika topilmadi');

    await this.prisma.clinic.update({
      where: { id: clinicId },
      data: { isActive: false },
    });

    await this.auditService.log({
      userId: actorId,
      clinicId,
      action: 'DELETE',
      entity: 'Clinic',
      entityId: clinicId,
    });

    return { message: 'Klinika o\'chirildi' };
  }
}