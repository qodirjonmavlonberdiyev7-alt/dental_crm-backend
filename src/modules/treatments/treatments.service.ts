import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateTreatmentDto, UpdateTreatmentDto } from './dto/treatment.dto';
import { PaginationDto, paginate } from '../../common/dto/pagination.dto';

@Injectable()
export class TreatmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async create(dto: CreateTreatmentDto, doctorId: string, clinicId: string) {
    // Verify patient exists in clinic
    const patient = await this.prisma.patient.findFirst({
      where: { id: dto.patientId, clinicId, deletedAt: null },
    });
    if (!patient) throw new NotFoundException('Patient not found in this clinic');

    // If linking to appointment, verify it belongs to this doctor & patient
    if (dto.appointmentId) {
      const appt = await this.prisma.appointment.findFirst({
        where: {
          id: dto.appointmentId,
          clinicId,
          patientId: dto.patientId,
          doctorId,
        },
      });
      if (!appt) {
        throw new BadRequestException(
          'Appointment not found or does not match this doctor/patient',
        );
      }
    }

    const treatment = await this.prisma.treatment.create({
      data: {
        patientId: dto.patientId,
        doctorId,
        appointmentId: dto.appointmentId,
        toothNumber: dto.toothNumber,
        procedure: dto.procedure,
        diagnosis: dto.diagnosis,
        notes: dto.notes,
        price: dto.price,
      },
      include: {
        patient: { select: { fullName: true } },
        doctor: { select: { firstName: true, lastName: true } },
        appointment: { select: { startTime: true, title: true } },
      },
    });

    await this.auditService.log({
      userId: doctorId,
      clinicId,
      action: 'CREATE',
      entity: 'Treatment',
      entityId: treatment.id,
      newValues: {
        patientId: dto.patientId,
        procedure: dto.procedure,
        price: dto.price,
      },
    });

    return treatment;
  }

  async findByPatient(
    clinicId: string,
    patientId: string,
    pagination: PaginationDto,
  ) {
    // Verify patient belongs to clinic
    const patient = await this.prisma.patient.findFirst({
      where: { id: patientId, clinicId, deletedAt: null },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    const { skip, limit } = pagination;

    const [data, total] = await Promise.all([
      this.prisma.treatment.findMany({
        where: { patientId },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          doctor: { select: { id: true, firstName: true, lastName: true } },
          appointment: { select: { startTime: true, title: true } },
        },
      }),
      this.prisma.treatment.count({ where: { patientId } }),
    ]);

    return paginate(data, total, pagination);
  }

  async findOne(id: string, clinicId: string) {
    const treatment = await this.prisma.treatment.findFirst({
      where: {
        id,
        patient: { clinicId },
      },
      include: {
        patient: { select: { id: true, fullName: true } },
        doctor: { select: { id: true, firstName: true, lastName: true } },
        appointment: true,
      },
    });

    if (!treatment) throw new NotFoundException(`Treatment #${id} not found`);
    return treatment;
  }

  async update(
    id: string,
    dto: UpdateTreatmentDto,
    actorId: string,
    clinicId: string,
  ) {
    const existing = await this.findOne(id, clinicId);

    const updated = await this.prisma.treatment.update({
      where: { id },
      data: dto,
    });

    await this.auditService.log({
      userId: actorId,
      clinicId,
      action: 'UPDATE',
      entity: 'Treatment',
      entityId: id,
      oldValues: { procedure: existing.procedure, price: existing.price.toString() },
      newValues: dto,
    });

    return updated;
  }

  async getDoctorStats(doctorId: string, clinicId: string, from: Date, to: Date) {
    const treatments = await this.prisma.treatment.findMany({
      where: {
        doctorId,
        patient: { clinicId },
        createdAt: { gte: from, lte: to },
      },
    });

    const totalRevenue = treatments.reduce((s, t) => s + Number(t.price), 0);
    const totalProcedures = treatments.length;
    const uniquePatients = new Set(treatments.map((t) => t.patientId)).size;

    return { totalRevenue, totalProcedures, uniquePatients };
  }
}
