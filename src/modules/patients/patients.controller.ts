import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Headers,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  Res,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiParam,
  ApiHeader,
  ApiQuery,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Response } from 'express';

import { PatientsService } from './patients.service';
import { CreatePatientDto, UpdatePatientDto } from './dto/patient.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiPaginationQuery } from '../../common/decorators/api-pagination.decorator';

@ApiTags('Patients')
@ApiBearerAuth('JWT')
@ApiHeader({ name: 'x-clinic-id', required: true, description: 'Clinic UUID' })
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('patients')
export class PatientsController {
  constructor(private readonly patientsService: PatientsService) {}

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN, UserRole.DOCTOR, UserRole.ASSISTANT, UserRole.NURSE, UserRole.PATIENT)
  @ApiOperation({ summary: 'Yangi bemor qo\'shish' })
  async create(
    @Headers('x-clinic-id') clinicId: string,
    @Body() dto: CreatePatientDto,
    @CurrentUser('sub') userId: string,
  ) {
    return this.patientsService.create(clinicId, dto, userId);
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.DOCTOR, UserRole.ASSISTANT, UserRole.PATIENT)
  @ApiOperation({ summary: 'Bemorlar ro\'yxati' })
  @ApiPaginationQuery()
  @ApiQuery({ name: 'gender', required: false })
  @ApiQuery({ name: 'hasDebt', required: false })
  @ApiQuery({ name: 'dateFrom', required: false })
  @ApiQuery({ name: 'dateTo', required: false })
  async findAll(
    @Headers('x-clinic-id') clinicId: string,
    @Query() pagination: PaginationDto,
    @Query('gender') gender?: string,
    @Query('hasDebt') hasDebt?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    if (!gender && hasDebt === undefined && !dateFrom && !dateTo) {
      return this.patientsService.findAll(clinicId, pagination);
    }
    return this.patientsService.advancedFilter(clinicId, {
      search: pagination.search,
      gender,
      hasDebt: hasDebt === 'true' ? true : hasDebt === 'false' ? false : undefined,
      dateFrom,
      dateTo,
      page: pagination.page,
      limit: pagination.limit,
    });
  }

  @Get('export')
  @Roles(UserRole.SUPER_ADMIN, UserRole.DOCTOR, UserRole.ASSISTANT)
  @ApiOperation({ summary: 'Bemorlarni CSV formatida yuklab olish' })
  async exportCsv(
    @Headers('x-clinic-id') clinicId: string,
    @Query('search') search: string,
    @Query('gender') gender: string,
    @Query('hasDebt') hasDebt: string,
    @Res() res: Response,
  ) {
    const result = await this.patientsService.advancedFilter(clinicId, {
      search,
      gender,
      hasDebt: hasDebt === 'true' ? true : undefined,
      page: 1,
      limit: 10000,
    });

    const header = 'ID,To\'liq ism,Telefon,Email,Jinsi,Manzil,Qarz (so\'m),Sana\n';
    const rows = result.data.map((p: any) =>
      [
        p.id,
        `"${p.fullName}"`,
        p.phone,
        p.email || '',
        p.gender || '',
        `"${p.address || ''}"`,
        p.totalDebt || 0,
        new Date(p.createdAt).toLocaleDateString('uz-UZ'),
      ].join(','),
    );

    const csv = header + rows.join('\n');
    const filename = `bemorlar_${new Date().toISOString().split('T')[0]}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send('\uFEFF' + csv);
  }

  @Get(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.DOCTOR, UserRole.ASSISTANT, UserRole.PATIENT)
  @ApiOperation({ summary: 'Bemor ma\'lumotlari va tarixi' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  async findOne(
    @Headers('x-clinic-id') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.patientsService.findOne(clinicId, id);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.DOCTOR, UserRole.ASSISTANT)
  @ApiOperation({ summary: 'Bemor ma\'lumotlarini yangilash' })
  async update(
    @Headers('x-clinic-id') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePatientDto,
    @CurrentUser('sub') userId: string,
  ) {
    return this.patientsService.update(clinicId, id, dto, userId);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.DOCTOR)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bemor o\'chirish (soft delete)' })
  async remove(
    @Headers('x-clinic-id') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('sub') userId: string,
  ) {
    return this.patientsService.remove(clinicId, id, userId);
  }

  @Get(':id/debts')
  @Roles(UserRole.SUPER_ADMIN, UserRole.DOCTOR, UserRole.ASSISTANT, UserRole.PATIENT)
  @ApiOperation({ summary: 'Bemor qarz holati' })
  async getDebts(
    @Headers('x-clinic-id') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.patientsService.getDebtSummary(clinicId, id);
  }
}