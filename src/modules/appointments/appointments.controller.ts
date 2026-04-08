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
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiHeader,
  ApiQuery,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';

import { AppointmentsService } from './appointments.service';
import {
  CreateAppointmentDto,
  UpdateAppointmentDto,
} from './dto/appointment.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiPaginationQuery } from '../../common/decorators/api-pagination.decorator';

@ApiTags('Appointments')
@ApiBearerAuth('JWT')
@ApiHeader({ name: 'x-clinic-id', required: true })
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Post()
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.CLINIC_ADMIN,
    UserRole.DOCTOR,
    UserRole.ASSISTANT,
    UserRole.NURSE,
    UserRole.PATIENT,
  )
  @ApiOperation({ summary: 'Book a new appointment' })
  async create(
    @Headers('x-clinic-id') clinicId: string,
    @Body() dto: CreateAppointmentDto,
    @CurrentUser('sub') userId: string,
  ) {
    return this.appointmentsService.create(clinicId, dto, userId);
  }

  // ✅ TUZATISH: FilterDto o'rniga alohida @Query() parametrlar
  // forbidNonWhitelisted: true bilan 422 xatosini hal qiladi
  @Get()
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.CLINIC_ADMIN,
    UserRole.DOCTOR,
    UserRole.ASSISTANT,
    UserRole.NURSE,
    UserRole.PATIENT,
  )
  @ApiOperation({ summary: 'List appointments with filters' })
  @ApiPaginationQuery()
  @ApiQuery({ name: 'doctorId', required: false })
  @ApiQuery({ name: 'patientId', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'dateFrom', required: false })
  @ApiQuery({ name: 'dateTo', required: false })
  async findAll(
    @Headers('x-clinic-id') clinicId: string,
    @Query() pagination: PaginationDto,
    @Query('doctorId') doctorId?: string,
    @Query('patientId') patientId?: string,
    @Query('status') status?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    return this.appointmentsService.findAll(clinicId, pagination, {
      doctorId,
      patientId,
      status,
      dateFrom,
      dateTo,
    });
  }

  @Get('schedule/:doctorId')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.CLINIC_ADMIN,
    UserRole.DOCTOR,
    UserRole.ASSISTANT,
    UserRole.NURSE,
    UserRole.PATIENT,
  )
  @ApiOperation({ summary: 'Get doctor schedule for a specific date' })
  @ApiQuery({ name: 'date', required: true })
  async getDoctorSchedule(
    @Headers('x-clinic-id') clinicId: string,
    @Param('doctorId', ParseUUIDPipe) doctorId: string,
    @Query('date') date: string,
  ) {
    return this.appointmentsService.getDoctorSchedule(clinicId, doctorId, date);
  }

  @Get(':id')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.CLINIC_ADMIN,
    UserRole.DOCTOR,
    UserRole.ASSISTANT,
    UserRole.NURSE,
    UserRole.PATIENT,
  )
  @ApiOperation({ summary: 'Get appointment details' })
  async findOne(
    @Headers('x-clinic-id') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.appointmentsService.findOne(clinicId, id);
  }

  @Patch(':id')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.CLINIC_ADMIN,
    UserRole.DOCTOR,
    UserRole.ASSISTANT,
    UserRole.NURSE,
    UserRole.PATIENT,
  )
  @ApiOperation({ summary: 'Update appointment' })
  async update(
    @Headers('x-clinic-id') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAppointmentDto,
    @CurrentUser('sub') userId: string,
  ) {
    return this.appointmentsService.update(clinicId, id, dto, userId);
  }

  @Delete(':id')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.CLINIC_ADMIN,
    UserRole.DOCTOR,
    UserRole.ASSISTANT,
  )
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel and soft-delete an appointment' })
  async remove(
    @Headers('x-clinic-id') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('sub') userId: string,
  ) {
    return this.appointmentsService.remove(clinicId, id, userId);
  }
}