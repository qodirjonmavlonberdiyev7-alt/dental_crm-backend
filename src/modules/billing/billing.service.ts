import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  CreatePaymentDto,
  CreateServiceDto,
  UpdateServiceDto,
  CreateDebtDto,
  PaymentFilterDto,
} from './dto/billing.dto';
import { PaginationDto, paginate } from '../../common/dto/pagination.dto';
import { PaymentStatus } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  // ─── Payments ─────────────────────────────────────────────────────

  async createPayment(
    clinicId: string,
    dto: CreatePaymentDto,
    actorId: string,
  ) {
    const patient = await this.prisma.patient.findFirst({
      where: { id: dto.patientId, clinicId, deletedAt: null },
    });
    if (!patient) throw new NotFoundException('Patient not found in this clinic');

    const result = await this.prisma.$transaction(async (tx) => {
      const receiptNumber = `RCP-${Date.now()}-${uuidv4().slice(0, 6).toUpperCase()}`;

      // Bemorning barcha to'lanmagan qarzlari
      const unpaidDebts = await tx.debt.findMany({
        where: { patientId: dto.patientId, isPaid: false },
        orderBy: { createdAt: 'asc' },
      });

      const totalRemaining = unpaidDebts.reduce(
        (s, d) => s + Number(d.remaining), 0
      );

      // To'lov holati aniqlash
      let paymentStatus: PaymentStatus;
      if (unpaidDebts.length === 0) {
        paymentStatus = PaymentStatus.PAID;
      } else if (dto.amount >= totalRemaining) {
        paymentStatus = PaymentStatus.PAID;
      } else {
        paymentStatus = PaymentStatus.PARTIAL;
      }

      // To'lov yozuvi yaratish
      const payment = await tx.payment.create({
        data: {
          patientId: dto.patientId,
          amount: dto.amount,
          method: dto.method,
          status: paymentStatus,
          description: dto.description,
          receiptNumber,
          paidAt: new Date(),
        },
      });

      if (dto.debtId) {
        // Muayyan qarz uchun to'lov
        const debt = await tx.debt.findFirst({
          where: { id: dto.debtId, patientId: dto.patientId, isPaid: false },
        });

        if (!debt) {
          throw new BadRequestException('Qarz topilmadi yoki allaqachon to\'langan');
        }

        const newRemaining = Number(debt.remaining) - dto.amount;

        await tx.debt.update({
          where: { id: dto.debtId },
          data: {
            remaining: Math.max(0, newRemaining),
            isPaid: newRemaining <= 0.01,
            paidAt: newRemaining <= 0.01 ? new Date() : null,
            paymentId: payment.id,
          },
        });
      } else {
        // Barcha qarzlarni ketma-ket kamaytirish (eng eskidan)
        let remaining = dto.amount;

        for (const debt of unpaidDebts) {
          if (remaining <= 0) break;

          const debtRemaining = Number(debt.remaining);
          const pay = Math.min(remaining, debtRemaining);
          const newRemaining = debtRemaining - pay;
          remaining -= pay;

          await tx.debt.update({
            where: { id: debt.id },
            data: {
              remaining: newRemaining,
              isPaid: newRemaining <= 0.01,
              paidAt: newRemaining <= 0.01 ? new Date() : null,
              paymentId: payment.id,
            },
          });
        }
      }

      return payment;
    });

    await this.auditService.log({
      userId: actorId,
      clinicId,
      action: 'CREATE',
      entity: 'Payment',
      entityId: result.id,
      newValues: {
        patientId: dto.patientId,
        amount: dto.amount,
        method: dto.method,
        status: result.status,
      },
    });

    return result;
  }

  async findAllPayments(
    clinicId: string,
    pagination: PaginationDto,
    filters: PaymentFilterDto,
  ) {
    const { skip, limit } = pagination;

    const where: any = {
      patient: { clinicId },
    };

    if (filters.patientId) where.patientId = filters.patientId;
    if (filters.status) where.status = filters.status;
    if (filters.method) where.method = filters.method;
    if (filters.dateFrom || filters.dateTo) {
      where.paidAt = {};
      if (filters.dateFrom) where.paidAt.gte = new Date(filters.dateFrom);
      if (filters.dateTo) where.paidAt.lte = new Date(filters.dateTo);
    }

    const [data, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          patient: { select: { id: true, fullName: true, phone: true } },
          debt: { select: { id: true, description: true } },
        },
      }),
      this.prisma.payment.count({ where }),
    ]);

    // Jami to'lovlar va qoldiq qarz statistikasi
    const stats = await this.prisma.payment.aggregate({
      where: { patient: { clinicId } },
      _sum: { amount: true },
    });

    const debtStats = await this.prisma.debt.aggregate({
      where: { patient: { clinicId }, isPaid: false },
      _sum: { remaining: true },
    });

    return {
      ...paginate(data, total, pagination),
      totalPaid: stats._sum.amount ?? 0,
      totalOutstanding: debtStats._sum.remaining ?? 0,
    };
  }

  // ─── To'lov tarixi (bemor bo'yicha) ───────────────────────────────

  async getPatientPaymentSummary(clinicId: string, patientId: string) {
    const patient = await this.prisma.patient.findFirst({
      where: { id: patientId, clinicId, deletedAt: null },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    const [payments, debts, treatments] = await Promise.all([
      this.prisma.payment.findMany({
        where: { patientId },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.debt.findMany({
        where: { patientId },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.treatment.findMany({
        where: { patientId },
        select: { price: true },
      }),
    ]);

    const totalTreatmentCost = treatments.reduce((s, t) => s + Number(t.price), 0);
    const totalPaid = payments.reduce((s, p) => s + Number(p.amount), 0);
    const totalDebt = debts
      .filter(d => !d.isPaid)
      .reduce((s, d) => s + Number(d.remaining), 0);

    // To'lov usullari bo'yicha statistika
    const byMethod = payments.reduce((acc: Record<string, number>, p) => {
      acc[p.method] = (acc[p.method] ?? 0) + Number(p.amount);
      return acc;
    }, {});

    return {
      totalTreatmentCost,
      totalPaid,
      totalDebt,
      byMethod,
      payments,
      debts,
    };
  }

  // ─── Debts ────────────────────────────────────────────────────────

  async createDebt(
    clinicId: string,
    dto: CreateDebtDto,
    actorId: string,
  ) {
    const patient = await this.prisma.patient.findFirst({
      where: { id: dto.patientId, clinicId, deletedAt: null },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    const debt = await this.prisma.debt.create({
      data: {
        patientId: dto.patientId,
        amount: dto.amount,
        remaining: dto.amount,
        description: dto.description,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
      },
    });

    await this.auditService.log({
      userId: actorId,
      clinicId,
      action: 'CREATE',
      entity: 'Debt',
      entityId: debt.id,
      newValues: { patientId: dto.patientId, amount: dto.amount },
    });

    return debt;
  }

  async findAllDebts(clinicId: string, pagination: PaginationDto) {
    const { skip, limit } = pagination;

    const [data, total] = await Promise.all([
      this.prisma.debt.findMany({
        where: { isPaid: false, patient: { clinicId } },
        skip,
        take: limit,
        orderBy: { dueDate: 'asc' },
        include: {
          patient: { select: { id: true, fullName: true, phone: true } },
        },
      }),
      this.prisma.debt.count({
        where: { isPaid: false, patient: { clinicId } },
      }),
    ]);

    const totals = await this.prisma.debt.aggregate({
      where: { isPaid: false, patient: { clinicId } },
      _sum: { remaining: true },
    });

    return {
      ...paginate(data, total, pagination),
      totalOutstanding: totals._sum.remaining ?? 0,
    };
  }

  // ─── Services / Pricing ───────────────────────────────────────────

  async createService(
    clinicId: string,
    dto: CreateServiceDto,
    actorId: string,
  ) {
    const service = await this.prisma.service.create({
      data: { clinicId, ...dto },
    });

    await this.auditService.log({
      userId: actorId,
      clinicId,
      action: 'CREATE',
      entity: 'Service',
      entityId: service.id,
      newValues: { name: dto.name, price: dto.price },
    });

    return service;
  }

  async findAllServices(clinicId: string, pagination: PaginationDto) {
    const { skip, limit, search } = pagination;

    const where: any = { clinicId, deletedAt: null, isActive: true };
    if (search) {
      where.name = { contains: search, mode: 'insensitive' };
    }

    const [data, total] = await Promise.all([
      this.prisma.service.findMany({
        where,
        skip,
        take: limit,
        orderBy: { name: 'asc' },
      }),
      this.prisma.service.count({ where }),
    ]);

    return paginate(data, total, pagination);
  }

  async updateService(
    clinicId: string,
    id: string,
    dto: UpdateServiceDto,
    actorId: string,
  ) {
    const service = await this.prisma.service.findFirst({
      where: { id, clinicId, deletedAt: null },
    });
    if (!service) throw new NotFoundException('Service not found');

    const updated = await this.prisma.service.update({
      where: { id },
      data: dto,
    });

    await this.auditService.log({
      userId: actorId,
      clinicId,
      action: 'UPDATE',
      entity: 'Service',
      entityId: id,
      oldValues: { name: service.name, price: service.price.toString() },
      newValues: dto,
    });

    return updated;
  }

  async deleteService(clinicId: string, id: string, actorId: string) {
    const service = await this.prisma.service.findFirst({
      where: { id, clinicId, deletedAt: null },
    });
    if (!service) throw new NotFoundException('Service not found');

    await this.prisma.service.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });

    await this.auditService.log({
      userId: actorId,
      clinicId,
      action: 'DELETE',
      entity: 'Service',
      entityId: id,
    });

    return { message: 'Service deleted' };
  }
}