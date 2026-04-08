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
import { ApiTags, ApiOperation, ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';

import { BillingService } from './billing.service';
import {
  CreatePaymentDto,
  CreateServiceDto,
  UpdateServiceDto,
  CreateDebtDto,
  PaymentFilterDto,
} from './dto/billing.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiPaginationQuery } from '../../common/decorators/api-pagination.decorator';

@ApiTags('Billing')
@ApiBearerAuth('JWT')
@ApiHeader({ name: 'x-clinic-id', required: true })
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  // ─── Payments ─────────────────────────────────────────────────────

  @Post('payments')
  @Roles(UserRole.SUPER_ADMIN, UserRole.DOCTOR, UserRole.ASSISTANT)
  @ApiOperation({ summary: 'Record a payment (ACID transaction)' })
  async createPayment(
    @Headers('x-clinic-id') clinicId: string,
    @Body() dto: CreatePaymentDto,
    @CurrentUser('sub') userId: string,
  ) {
    return this.billingService.createPayment(clinicId, dto, userId);
  }

  @Get('payments')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.DOCTOR,
    UserRole.ASSISTANT,
    UserRole.PATIENT,
  )
  @ApiOperation({ summary: 'List payments with filters' })
  @ApiPaginationQuery()
  async findAllPayments(
    @Headers('x-clinic-id') clinicId: string,
    @Query() pagination: PaginationDto,
    @Query() filters: PaymentFilterDto,
  ) {
    return this.billingService.findAllPayments(clinicId, pagination, filters);
  }

  // ─── Debts ────────────────────────────────────────────────────────

  @Post('debts')
  @Roles(UserRole.SUPER_ADMIN, UserRole.DOCTOR, UserRole.ASSISTANT)
  @ApiOperation({ summary: 'Create a debt record for a patient' })
  async createDebt(
    @Headers('x-clinic-id') clinicId: string,
    @Body() dto: CreateDebtDto,
    @CurrentUser('sub') userId: string,
  ) {
    return this.billingService.createDebt(clinicId, dto, userId);
  }

  @Get('debts')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.DOCTOR,
    UserRole.ASSISTANT,
    UserRole.PATIENT,
  )
  @ApiOperation({ summary: 'List all unpaid debts with total outstanding' })
  @ApiPaginationQuery()
  async findAllDebts(
    @Headers('x-clinic-id') clinicId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.billingService.findAllDebts(clinicId, pagination);
  }

  // ─── Services / Pricing ───────────────────────────────────────────

  @Post('services')
  @Roles(UserRole.SUPER_ADMIN, UserRole.DOCTOR)
  @ApiOperation({ summary: 'Create a service/procedure with pricing' })
  async createService(
    @Headers('x-clinic-id') clinicId: string,
    @Body() dto: CreateServiceDto,
    @CurrentUser('sub') userId: string,
  ) {
    return this.billingService.createService(clinicId, dto, userId);
  }

  @Get('services')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.DOCTOR,
    UserRole.ASSISTANT,
    UserRole.PATIENT,
  )
  @ApiOperation({ summary: 'List all services/procedures for a clinic' })
  @ApiPaginationQuery()
  async findAllServices(
    @Headers('x-clinic-id') clinicId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.billingService.findAllServices(clinicId, pagination);
  }

  @Patch('services/:id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.DOCTOR)
  @ApiOperation({ summary: 'Update service pricing or details' })
  async updateService(
    @Headers('x-clinic-id') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceDto,
    @CurrentUser('sub') userId: string,
  ) {
    return this.billingService.updateService(clinicId, id, dto, userId);
  }

  @Delete('services/:id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.DOCTOR)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft-delete a service' })
  async deleteService(
    @Headers('x-clinic-id') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('sub') userId: string,
  ) {
    return this.billingService.deleteService(clinicId, id, userId);
  }
}