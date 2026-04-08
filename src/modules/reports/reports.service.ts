import { Injectable, Inject } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { PrismaService } from '../../prisma/prisma.service';
import { AppointmentStatus, PaymentStatus } from '@prisma/client';

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  async getRevenueReport(clinicId: string, from: string, to: string, groupBy = 'month') {
    const cacheKey = `report:revenue:${clinicId}:${from}:${to}:${groupBy}`;
    const cached = await this.cache.get(cacheKey);
    if (cached) return cached;

    const start = new Date(from);
    const end = new Date(to);

    const payments = await this.prisma.payment.findMany({
      where: {
        patient: { clinicId },
        status: PaymentStatus.PAID,
        paidAt: { gte: start, lte: end },
      },
      select: { amount: true, method: true, paidAt: true },
    });

    const totalRevenue = payments.reduce((s, p) => s + Number(p.amount), 0);
    const grouped = this.groupByPeriod(payments, groupBy as any);

    const byMethod = payments.reduce((acc: Record<string, number>, p) => {
      acc[p.method] = (acc[p.method] ?? 0) + Number(p.amount);
      return acc;
    }, {});

    const debtStats = await this.prisma.debt.aggregate({
      where: { patient: { clinicId }, isPaid: false },
      _sum: { remaining: true },
      _count: true,
    });

    const result = {
      period: { from, to },
      totalRevenue,
      transactionCount: payments.length,
      byMethod,
      byPeriod: grouped,
      outstandingDebt: debtStats._sum.remaining ?? 0,
      outstandingDebtCount: debtStats._count,
    };

    await this.cache.set(cacheKey, result, 300);
    return result;
  }

  async getPatientStats(clinicId: string, from: string, to: string) {
    const cacheKey = `report:patients:${clinicId}:${from}:${to}`;
    const cached = await this.cache.get(cacheKey);
    if (cached) return cached;

    const start = new Date(from);
    const end = new Date(to);

    const [totalPatients, newPatients, activePatients, patientsByGender, topPatientsByVisits] =
      await Promise.all([
        this.prisma.patient.count({ where: { clinicId, deletedAt: null } }),
        this.prisma.patient.count({
          where: { clinicId, deletedAt: null, createdAt: { gte: start, lte: end } },
        }),
        this.prisma.patient.count({
          where: {
            clinicId,
            deletedAt: null,
            appointments: {
              some: {
                startTime: { gte: start, lte: end },
                status: AppointmentStatus.COMPLETED,
              },
            },
          },
        }),
        this.prisma.patient.groupBy({
          by: ['gender'],
          where: { clinicId, deletedAt: null },
          _count: true,
        }),
        this.prisma.patient.findMany({
          where: { clinicId, deletedAt: null },
          select: {
            id: true,
            fullName: true,
            _count: { select: { appointments: true } },
          },
          orderBy: { appointments: { _count: 'desc' } },
          take: 10,
        }),
      ]);

    const result = {
      period: { from, to },
      totalPatients,
      newPatients,
      activePatients,
      retentionRate:
        totalPatients > 0
          ? ((activePatients / totalPatients) * 100).toFixed(1) + '%'
          : '0%',
      byGender: patientsByGender.map((g) => ({
        gender: g.gender ?? 'unknown',
        count: g._count,
      })),
      topPatientsByVisits,
    };

    await this.cache.set(cacheKey, result, 300);
    return result;
  }

  async getDoctorPerformance(clinicId: string, from: string, to: string) {
    const cacheKey = `report:doctors:${clinicId}:${from}:${to}`;
    const cached = await this.cache.get(cacheKey);
    if (cached) return cached;

    const start = new Date(from);
    const end = new Date(to);

    const doctors = await this.prisma.user.findMany({
      where: {
        role: 'DOCTOR',
        isActive: true,
        clinics: { some: { clinicId } },
      },
      select: { id: true, firstName: true, lastName: true },
    });

    const doctorStats = await Promise.all(
      doctors.map(async (doctor) => {
        const [appointments, treatments, completedAppointments] = await Promise.all([
          this.prisma.appointment.count({
            where: { clinicId, doctorId: doctor.id, startTime: { gte: start, lte: end } },
          }),
          this.prisma.treatment.findMany({
            where: {
              doctorId: doctor.id,
              createdAt: { gte: start, lte: end },
              patient: { clinicId },
            },
            select: { price: true },
          }),
          this.prisma.appointment.count({
            where: {
              clinicId,
              doctorId: doctor.id,
              status: AppointmentStatus.COMPLETED,
              startTime: { gte: start, lte: end },
            },
          }),
        ]);

        const revenue = treatments.reduce((s, t) => s + Number(t.price), 0);
        const completionRate =
          appointments > 0
            ? ((completedAppointments / appointments) * 100).toFixed(1) + '%'
            : '0%';

        return {
          doctor: { id: doctor.id, name: `${doctor.firstName} ${doctor.lastName}` },
          appointments,
          completedAppointments,
          completionRate,
          treatments: treatments.length,
          revenue,
        };
      }),
    );

    doctorStats.sort((a, b) => b.revenue - a.revenue);

    const result = {
      period: { from, to },
      doctors: doctorStats,
      totals: {
        appointments: doctorStats.reduce((s, d) => s + d.appointments, 0),
        treatments: doctorStats.reduce((s, d) => s + d.treatments, 0),
        revenue: doctorStats.reduce((s, d) => s + d.revenue, 0),
      },
    };

    await this.cache.set(cacheKey, result, 300);
    return result;
  }

  private groupByPeriod(
    payments: { amount: any; paidAt: Date | null }[],
    groupBy: 'day' | 'week' | 'month',
  ) {
    const map = new Map<string, number>();
    for (const p of payments) {
      if (!p.paidAt) continue;
      let key: string;
      const d = p.paidAt;
      if (groupBy === 'day') {
        key = d.toISOString().slice(0, 10);
      } else if (groupBy === 'week') {
        const week = this.getISOWeek(d);
        key = `${d.getFullYear()}-W${String(week).padStart(2, '0')}`;
      } else {
        key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      }
      map.set(key, (map.get(key) ?? 0) + Number(p.amount));
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([period, revenue]) => ({ period, revenue }));
  }

  private getISOWeek(date: Date): number {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
    const week1 = new Date(d.getFullYear(), 0, 4);
    return (
      1 +
      Math.round(
        ((d.getTime() - week1.getTime()) / 86400000 -
          3 +
          ((week1.getDay() + 6) % 7)) /
          7,
      )
    );
  }

  async getDoctorFullDetails(doctorId: string) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const doctor = await this.prisma.user.findUnique({
      where: { id: doctorId },
      select: {
        id: true, firstName: true, lastName: true,
        email: true, phone: true, role: true, isActive: true,
        clinics: { include: { clinic: { select: { id: true, name: true, district: true } } } },
      },
    });

    if (!doctor) throw new Error('Shifokor topilmadi');

    const [patients, pastAppts, todayAppts, upcomingAppts, payments, treatments] = await Promise.all([
      // Bemorlar
      this.prisma.patient.findMany({
        where: { appointments: { some: { doctorId } }, deletedAt: null },
        select: { id: true, fullName: true, phone: true, createdAt: true },
        take: 50,
        orderBy: { createdAt: 'desc' },
      }),

      // O'tgan qabullar
      this.prisma.appointment.findMany({
        where: { doctorId, endTime: { lt: today }, deletedAt: null },
        include: { patient: { select: { id: true, fullName: true, phone: true } } },
        orderBy: { startTime: 'desc' },
        take: 20,
      }),

      // Bugungi qabullar
      this.prisma.appointment.findMany({
        where: { doctorId, startTime: { gte: today, lt: tomorrow }, deletedAt: null },
        include: { patient: { select: { id: true, fullName: true, phone: true } } },
        orderBy: { startTime: 'asc' },
      }),

      // Kelayotgan qabullar
      this.prisma.appointment.findMany({
        where: { doctorId, startTime: { gte: tomorrow }, deletedAt: null },
        include: { patient: { select: { id: true, fullName: true, phone: true } } },
        orderBy: { startTime: 'asc' },
        take: 20,
      }),

      // To'lovlar
      this.prisma.payment.findMany({
        where: { patient: { appointments: { some: { doctorId } } } },
        include: { patient: { select: { id: true, fullName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),

      // Davolashlar
      this.prisma.treatment.findMany({
        where: { doctorId },
        include: { patient: { select: { id: true, fullName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ]);

    const totalRevenue = treatments.reduce((s, t) => s + Number(t.price), 0);

    return {
      doctor,
      stats: {
        totalPatients: patients.length,
        totalAppointments: pastAppts.length + todayAppts.length + upcomingAppts.length,
        todayAppointments: todayAppts.length,
        totalRevenue,
      },
      patients,
      appointments: {
        past: pastAppts,
        today: todayAppts,
        upcoming: upcomingAppts,
      },
      payments,
      treatments,
    };
  }
}
