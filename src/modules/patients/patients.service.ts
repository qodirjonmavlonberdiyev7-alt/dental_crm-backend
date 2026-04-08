import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreatePatientDto, UpdatePatientDto } from './dto/patient.dto';
import { PaginationDto, paginate } from '../../common/dto/pagination.dto';

@Injectable()
export class PatientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  // ─── Create ───────────────────────────────────────────────────────

  async create(clinicId: string, dto: CreatePatientDto, actorId: string) {
    // Duplicate telefon tekshirish
    const existing = await this.prisma.patient.findFirst({
      where: { phone: dto.phone, clinicId, deletedAt: null },
    });
    if (existing) {
      throw new ConflictException(
        `Bu telefon raqam allaqachon ro'yxatda: ${existing.fullName}`,
      );
    }

    const patient = await this.prisma.patient.create({
      data: {
        clinicId,
        fullName: dto.fullName,
        phone: dto.phone,
        email: dto.email,
        dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : undefined,
        gender: dto.gender,
        address: dto.address,
        bloodType: dto.bloodType,
        allergies: dto.allergies ?? [],
        medicalHistory: dto.medicalHistory,
        emergencyName: dto.emergencyName,
        emergencyPhone: dto.emergencyPhone,
        notes: dto.notes,
      },
    });

    await this.auditService.log({
      userId: actorId,
      clinicId,
      action: 'CREATE',
      entity: 'Patient',
      entityId: patient.id,
      newValues: { fullName: patient.fullName, phone: patient.phone },
    });

    return patient;
  }

  // ─── Find All ─────────────────────────────────────────────────────

  async findAll(clinicId: string, pagination: PaginationDto) {
    const { skip, limit, search, sortBy, sortOrder } = pagination;

    const where: any = { clinicId, deletedAt: null };

    if (search) {
      where.OR = [
        { fullName: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    const orderBy: any = sortBy
      ? { [sortBy]: sortOrder ?? 'desc' }
      : { createdAt: 'desc' };

    const [data, total] = await Promise.all([
      this.prisma.patient.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        select: {
          id: true,
          fullName: true,
          phone: true,
          email: true,
          dateOfBirth: true,
          gender: true,
          address: true,
          bloodType: true,
          isActive: true,
          createdAt: true,
          _count: {
            select: { appointments: true, treatments: true },
          },
        },
      }),
      this.prisma.patient.count({ where }),
    ]);

    return paginate(data, total, pagination);
  }

  // ─── Advanced Filter ──────────────────────────────────────────────

  async advancedFilter(
    clinicId: string,
    filters: {
      search?: string;
      gender?: string;
      dateFrom?: string;
      dateTo?: string;
      hasDebt?: boolean;
      page?: number;
      limit?: number;
    },
  ) {
    const page = filters.page || 1;
    const take = filters.limit || 20;
    const skip = (page - 1) * take;

    const where: any = { clinicId, deletedAt: null };

    if (filters.search) {
      where.OR = [
        { fullName: { contains: filters.search, mode: 'insensitive' } },
        { phone: { contains: filters.search } },
        { email: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    if (filters.gender) where.gender = filters.gender;

    if (filters.dateFrom || filters.dateTo) {
      where.createdAt = {};
      if (filters.dateFrom) where.createdAt.gte = new Date(filters.dateFrom);
      if (filters.dateTo) where.createdAt.lte = new Date(filters.dateTo);
    }

    if (filters.hasDebt === true) {
      where.debts = { some: { isPaid: false } };
    }

    const [data, total] = await Promise.all([
      this.prisma.patient.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          fullName: true,
          phone: true,
          email: true,
          dateOfBirth: true,
          gender: true,
          address: true,
          isActive: true,
          createdAt: true,
          _count: { select: { appointments: true } },
          debts: {
            where: { isPaid: false },
            select: { remaining: true },
          },
        },
      }),
      this.prisma.patient.count({ where }),
    ]);

    return {
      data: data.map((p) => ({
        ...p,
        totalDebt: p.debts.reduce((s, d) => s + Number(d.remaining), 0),
        debts: undefined,
      })),
      meta: {
        total,
        page,
        limit: take,
        totalPages: Math.ceil(total / take),
      },
    };
  }

  // ─── Find One ─────────────────────────────────────────────────────

  async findOne(clinicId: string, id: string) {
    const patient = await this.prisma.patient.findFirst({
      where: { id, clinicId, deletedAt: null },
      include: {
        appointments: {
          where: { deletedAt: null },
          orderBy: { startTime: 'desc' },
          take: 20,
          select: {
            id: true,
            title: true,
            startTime: true,
            endTime: true,
            status: true,
            doctor: {
              select: { id: true, firstName: true, lastName: true },
            },
          },
        },
        treatments: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          include: {
            doctor: {
              select: { id: true, firstName: true, lastName: true },
            },
          },
        },
        debts: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            amount: true,
            remaining: true,
            isPaid: true,
            description: true,
            dueDate: true,
            createdAt: true,
          },
        },
        files: {
          where: { deletedAt: null },
          select: {
            id: true,
            name: true,
            type: true,
            url: true,
            createdAt: true,
          },
        },
      },
    });

    if (!patient) throw new NotFoundException(`Bemor topilmadi: #${id}`);
    return patient;
  }

  // ─── Update ───────────────────────────────────────────────────────

  async update(
    clinicId: string,
    id: string,
    dto: UpdatePatientDto,
    actorId: string,
  ) {
    const patient = await this.findOne(clinicId, id);

    // Agar telefon o'zgarayotgan bo'lsa — duplicate tekshirish
    if (dto.phone && dto.phone !== patient.phone) {
      const duplicate = await this.prisma.patient.findFirst({
        where: { phone: dto.phone, clinicId, deletedAt: null, id: { not: id } },
      });
      if (duplicate) {
        throw new ConflictException(
          `Bu telefon raqam allaqachon ro'yxatda: ${duplicate.fullName}`,
        );
      }
    }

    const updated = await this.prisma.patient.update({
      where: { id },
      data: {
        ...dto,
        dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : undefined,
      },
    });

    await this.auditService.log({
      userId: actorId,
      clinicId,
      action: 'UPDATE',
      entity: 'Patient',
      entityId: id,
      oldValues: { fullName: patient.fullName, phone: patient.phone },
      newValues: dto,
    });

    return updated;
  }

  // ─── Remove ───────────────────────────────────────────────────────

  async remove(clinicId: string, id: string, actorId: string) {
    await this.findOne(clinicId, id);

    await this.prisma.patient.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });

    await this.auditService.log({
      userId: actorId,
      clinicId,
      action: 'DELETE',
      entity: 'Patient',
      entityId: id,
    });

    return { message: 'Bemor muvaffaqiyatli o\'chirildi' };
  }

  // ─── Debt Summary ─────────────────────────────────────────────────

  async getDebtSummary(clinicId: string, patientId: string) {
    await this.findOne(clinicId, patientId);

    const debts = await this.prisma.debt.findMany({
      where: { patientId, isPaid: false },
      orderBy: { createdAt: 'asc' },
    });

    const totalOutstanding = debts.reduce(
      (sum, d) => sum + Number(d.remaining),
      0,
    );

    return { debts, totalOutstanding };
  }

  // ─── Search (telefon yoki ism bo'yicha) ───────────────────────────

  async search(clinicId: string, query: string) {
    if (!query || query.length < 2) return [];

    return this.prisma.patient.findMany({
      where: {
        clinicId,
        deletedAt: null,
        OR: [
          { fullName: { contains: query, mode: 'insensitive' } },
          { phone: { contains: query } },
          { email: { contains: query, mode: 'insensitive' } },
        ],
      },
      take: 10,
      select: {
        id: true,
        fullName: true,
        phone: true,
        email: true,
        dateOfBirth: true,
        gender: true,
      },
    });
  }
}
