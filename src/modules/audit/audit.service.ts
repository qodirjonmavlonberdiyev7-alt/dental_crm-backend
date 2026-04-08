import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditAction } from '@prisma/client';
import { PaginationDto, paginate } from '../../common/dto/pagination.dto';

export interface CreateAuditLogDto {
  userId?: string;
  clinicId?: string;
  action: AuditAction | string;
  entity: string;
  entityId?: string;
  oldValues?: Record<string, any>;
  newValues?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(dto: CreateAuditLogDto): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          userId: dto.userId,
          clinicId: dto.clinicId,
          action: dto.action as AuditAction,
          entity: dto.entity,
          entityId: dto.entityId,
          oldValues: dto.oldValues ?? undefined,
          newValues: dto.newValues ?? undefined,
          ipAddress: dto.ipAddress,
          userAgent: dto.userAgent,
        },
      });
    } catch {
      // Audit logging must never break the main flow
    }
  }

  async findAll(clinicId: string, pagination: PaginationDto) {
    const { skip, limit, search } = pagination;

    const where: any = { clinicId };
    if (search) {
      where.OR = [
        { entity: { contains: search, mode: 'insensitive' } },
        { entityId: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return paginate(data, total, pagination);
  }
}
