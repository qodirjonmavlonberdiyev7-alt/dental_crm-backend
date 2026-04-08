import { Controller, Get, Query, UseGuards, Headers } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';

import { AuditService } from './audit.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { ApiPaginationQuery } from '../../common/decorators/api-pagination.decorator';

@ApiTags('Audit')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('audit')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.DOCTOR)
  @ApiOperation({ summary: 'Get audit logs for a clinic' })
  @ApiPaginationQuery()
  async findAll(
    @Headers('x-clinic-id') clinicId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.auditService.findAll(clinicId, pagination);
  }
}
