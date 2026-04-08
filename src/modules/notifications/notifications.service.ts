import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationChannel } from '@prisma/client';

export interface NotificationJobData {
  userId?: string;
  channel: NotificationChannel;
  subject?: string;
  body: string;
  metadata?: Record<string, any>;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async send(data: NotificationJobData): Promise<void> {
    this.logger.log(`Sending notification [${data.channel}] to user ${data.userId}`);

    if (data.userId) {
      await this.createNotificationRecord(
        data.userId,
        data.channel,
        data.subject,
        data.body,
      );
    }
    // Real SMS/Email integratsiyasi shu yerga qo'shiladi
  }

  async scheduleAppointmentReminder(appointment: any): Promise<void> {
    const patientUserId = appointment.patient?.userId;
    if (!patientUserId) return;

    const doctorName = appointment.doctor
      ? `Dr. ${appointment.doctor.firstName} ${appointment.doctor.lastName}`
      : 'shifokoringiz';

    const body = `Eslatma: "${appointment.title}" nomli qabulingiz ${doctorName} bilan ${new Date(appointment.startTime).toLocaleString()} da belgilangan.`;

    await this.send({
      userId: patientUserId,
      channel: NotificationChannel.SMS,
      subject: 'Qabul eslatmasi',
      body,
      metadata: { appointmentId: appointment.id },
    });
  }

  async createNotificationRecord(
    userId: string,
    channel: NotificationChannel,
    subject: string | undefined,
    body: string,
  ) {
    return this.prisma.notification.create({
      data: { userId, channel, subject, body },
    });
  }

  async markSent(id: string): Promise<void> {
    await this.prisma.notification.update({
      where: { id },
      data: { status: 'SENT', sentAt: new Date() },
    });
  }

  async markFailed(id: string, error: string): Promise<void> {
    await this.prisma.notification.update({
      where: { id },
      data: { status: 'FAILED', error },
    });
  }

  async findAll(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }
}
