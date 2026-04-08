import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
  Headers,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';

import { TreatmentsService } from './treatments.service';
import { CreateTreatmentDto, UpdateTreatmentDto } from './dto/treatment.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiPaginationQuery } from '../../common/decorators/api-pagination.decorator';

@ApiTags('Treatments')
@ApiBearerAuth('JWT')
@ApiHeader({ name: 'x-clinic-id', required: true })
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('treatments')
export class TreatmentsController {
  constructor(private readonly treatmentsService: TreatmentsService) {}

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.DOCTOR)
  @ApiOperation({ summary: 'Record a new treatment procedure' })
  async create(
    @Headers('x-clinic-id') clinicId: string,
    @Body() dto: CreateTreatmentDto,
    @CurrentUser('sub') userId: string,
  ) {
    return this.treatmentsService.create(dto, userId, clinicId);
  }

  @Get('patient/:patientId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.DOCTOR, UserRole.ASSISTANT)
  @ApiOperation({ summary: 'Get all treatments for a patient' })
  @ApiPaginationQuery()
  async findByPatient(
    @Headers('x-clinic-id') clinicId: string,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.treatmentsService.findByPatient(clinicId, patientId, pagination);
  }

  @Get(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.DOCTOR, UserRole.ASSISTANT)
  @ApiOperation({ summary: 'Get a single treatment record' })
  async findOne(
    @Headers('x-clinic-id') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.treatmentsService.findOne(id, clinicId);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.DOCTOR)
  @ApiOperation({ summary: 'Update a treatment record' })
  async update(
    @Headers('x-clinic-id') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTreatmentDto,
    @CurrentUser('sub') userId: string,
  ) {
    return this.treatmentsService.update(id, dto, userId, clinicId);
  }
}
