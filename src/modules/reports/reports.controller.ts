import {
  Controller,
  Get,
  Query,
  UseGuards,
  Headers,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiHeader,
  ApiQuery,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';

import { ReportsService } from './reports.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@ApiTags('Reports')
@ApiBearerAuth('JWT')
@ApiHeader({ name: 'x-clinic-id', required: true })
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN, UserRole.DOCTOR)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('revenue')
  @ApiOperation({ summary: 'Revenue analytics with period grouping (cached 5min)' })
  @ApiQuery({ name: 'from', required: true, example: '2025-01-01' })
  @ApiQuery({ name: 'to', required: true, example: '2025-12-31' })
  @ApiQuery({ name: 'groupBy', required: false, enum: ['day', 'week', 'month'] })
  async getRevenue(
    @Headers('x-clinic-id') clinicId: string,
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('groupBy') groupBy?: string,
  ) {
    return this.reportsService.getRevenueReport(clinicId, from, to, groupBy);
  }

  @Get('patients')
  @ApiOperation({ summary: 'Patient statistics and retention analytics (cached 5min)' })
  @ApiQuery({ name: 'from', required: true, example: '2025-01-01' })
  @ApiQuery({ name: 'to', required: true, example: '2025-12-31' })
  async getPatientStats(
    @Headers('x-clinic-id') clinicId: string,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return this.reportsService.getPatientStats(clinicId, from, to);
  }

  @Get('doctors')
  @ApiOperation({ summary: 'Doctor performance report (cached 5min)' })
  @ApiQuery({ name: 'from', required: true, example: '2025-01-01' })
  @ApiQuery({ name: 'to', required: true, example: '2025-12-31' })
  async getDoctorPerformance(
    @Headers('x-clinic-id') clinicId: string,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return this.reportsService.getDoctorPerformance(clinicId, from, to);
  }

  @Get('doctor/:id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN)
  @ApiOperation({ summary: 'Shifokor to\'liq ma\'lumotlari' })
  async getDoctorDetails(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.reportsService.getDoctorFullDetails(id);
  }
}
