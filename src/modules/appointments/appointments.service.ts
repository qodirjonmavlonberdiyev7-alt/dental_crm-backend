import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  CreateAppointmentDto,
  UpdateAppointmentDto,
  AppointmentFilterDto,
} from './dto/appointment.dto';
import { PaginationDto, paginate } from '../../common/dto/pagination.dto';
import { AppointmentStatus } from '@prisma/client';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async create(
    clinicId: string,
    dto: CreateAppointmentDto,
    actorId: string,
  ) {
    const start = new Date(dto.startTime);
    const end = new Date(dto.endTime);

    // ─── Validate time range ─────────────────────────────────────────
    if (start >= end) {
      throw new BadRequestException('End time must be after start time');
    }
    if (start < new Date()) {
      throw new BadRequestException('Cannot book appointments in the past');
    }

    // ─── Check doctor exists ─────────────────────────────────────────
    // ─── Check doctor exists ─────────────────────────────────────────
    const doctor = await this.prisma.user.findFirst({
      where: {
        id: dto.doctorId,
        isActive: true,
      },
      include: {
        clinics: { select: { clinicId: true } },
      },
    });
    if (!doctor) {
      throw new NotFoundException('Shifokor topilmadi');
    }
    // Shifokorning birinchi klinikasini olish
    const doctorClinicId = doctor.clinics?.[0]?.clinicId || clinicId;

    // ─── Conflict/Overlap Detection Algorithm ────────────────────────
    // Detects: new slot starts during existing, new slot contains existing,
    // new slot ends during existing, exact duplicate
    const overlap = await this.prisma.appointment.findFirst({
      where: {
        doctorId: dto.doctorId,
        deletedAt: null,
        status: {
          notIn: [AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW],
        },
        AND: [
          { startTime: { lt: end } },
          { endTime: { gt: start } },
        ],
      },
    });

    if (overlap) {
      throw new ConflictException(
        `Doctor already has an appointment from ${overlap.startTime.toISOString()} to ${overlap.endTime.toISOString()}`,
      );
    }

    // ─── Verify patient belongs to clinic ────────────────────────────
    // ─── Verify patient exists ────────────────────────────────────────────────────────────────────────────────
    const patient = await this.prisma.patient.findFirst({
      where: { id: dto.patientId, deletedAt: null },
    });
    if (!patient) {
      throw new NotFoundException('Bemor topilmadi');
    }

    const appointment = await this.prisma.appointment.create({
      data: {
        clinicId: doctorClinicId,
        patientId: dto.patientId,
        doctorId: dto.doctorId,
        serviceId: dto.serviceId,
        title: dto.title,
        notes: dto.notes,
        startTime: start,
        endTime: end,
        reminderAt: new Date(start.getTime() - 24 * 60 * 60 * 1000), // 24h before
      },
      include: {
        patient: { select: { fullName: true, phone: true, email: true } },
        doctor: { select: { firstName: true, lastName: true } },
        service: { select: { name: true } },
      },
    });

    await this.auditService.log({
      userId: actorId,
      clinicId,
      action: 'CREATE',
      entity: 'Appointment',
      entityId: appointment.id,
      newValues: { patientId: dto.patientId, doctorId: dto.doctorId, startTime: dto.startTime },
    });

    // Queue reminder notification
    await this.notificationsService.scheduleAppointmentReminder(appointment);

    return appointment;
  }

  async findAll(
    clinicId: string,
    pagination: PaginationDto,
    filters: AppointmentFilterDto,
  ) {
    const { skip, limit } = pagination;

    const where: any = { clinicId, deletedAt: null };

    if (filters.doctorId) where.doctorId = filters.doctorId;
    if (filters.patientId) where.patientId = filters.patientId;
    if (filters.status) where.status = filters.status;
    if (filters.dateFrom || filters.dateTo) {
      where.startTime = {};
      if (filters.dateFrom) where.startTime.gte = new Date(filters.dateFrom);
      if (filters.dateTo) where.startTime.lte = new Date(filters.dateTo);
    }

    const [data, total] = await Promise.all([
      this.prisma.appointment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { startTime: 'asc' },
        include: {
          patient: { select: { id: true, fullName: true, phone: true } },
          doctor: { select: { id: true, firstName: true, lastName: true } },
          service: { select: { id: true, name: true, price: true } },
        },
      }),
      this.prisma.appointment.count({ where }),
    ]);

    return paginate(data, total, pagination);
  }

  async findOne(clinicId: string, id: string) {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id, clinicId, deletedAt: null },
      include: {
        patient: true,
        doctor: { select: { id: true, firstName: true, lastName: true, email: true } },
        service: true,
        treatment: true,
      },
    });

    if (!appointment) throw new NotFoundException(`Appointment #${id} not found`);
    return appointment;
  }

  async update(
    clinicId: string,
    id: string,
    dto: UpdateAppointmentDto,
    actorId: string,
  ) {
    const existing = await this.findOne(clinicId, id);

    // If rescheduling, re-run overlap check
    if (dto.startTime || dto.endTime) {
      const start = new Date(dto.startTime ?? existing.startTime);
      const end = new Date(dto.endTime ?? existing.endTime);

      if (start >= end) {
        throw new BadRequestException('End time must be after start time');
      }

      const overlap = await this.prisma.appointment.findFirst({
        where: {
          id: { not: id },
          doctorId: dto.doctorId ?? existing.doctorId,
          deletedAt: null,
          status: {
            notIn: [AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW],
          },
          AND: [
            { startTime: { lt: end } },
            { endTime: { gt: start } },
          ],
        },
      });

      if (overlap) {
        throw new ConflictException(
          `Time slot conflicts with existing appointment`,
        );
      }
    }

    const updated = await this.prisma.appointment.update({
      where: { id },
      data: {
        ...dto,
        startTime: dto.startTime ? new Date(dto.startTime) : undefined,
        endTime: dto.endTime ? new Date(dto.endTime) : undefined,
      },
      include: {
        patient: { select: { fullName: true } },
        doctor: { select: { firstName: true, lastName: true } },
      },
    });

    await this.auditService.log({
      userId: actorId,
      clinicId,
      action: 'UPDATE',
      entity: 'Appointment',
      entityId: id,
      oldValues: { status: existing.status, startTime: existing.startTime },
      newValues: dto,
    });

    return updated;
  }

  async remove(clinicId: string, id: string, actorId: string) {
    await this.findOne(clinicId, id);

    await this.prisma.appointment.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        status: AppointmentStatus.CANCELLED,
        cancelReason: 'Deleted by staff',
      },
    });

    await this.auditService.log({
      userId: actorId,
      clinicId,
      action: 'DELETE',
      entity: 'Appointment',
      entityId: id,
    });

    return { message: 'Appointment cancelled and deleted' };
  }

  async getDoctorSchedule(clinicId: string, doctorId: string, date: string) {
    const dayStart = new Date(date);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(date);
    dayEnd.setHours(23, 59, 59, 999);

    return this.prisma.appointment.findMany({
      where: {
        clinicId,
        doctorId,
        deletedAt: null,
        startTime: { gte: dayStart, lte: dayEnd },
        status: {
          notIn: [AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW],
        },
      },
      orderBy: { startTime: 'asc' },
      include: {
        patient: { select: { fullName: true, phone: true } },
        service: { select: { name: true, duration: true } },
      },
    });
  }
}
