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
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';

import { UsersService } from './users.service';
import {
  CreateUserDto,
  UpdateUserDto,
  AssignClinicDto,
  CreateClinicDto,
  UpdateClinicDto,
} from './dto/user.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiPaginationQuery } from '../../common/decorators/api-pagination.decorator';

@ApiTags('Users')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // ─── Users ────────────────────────────────────────────────────────

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN, UserRole.DOCTOR)
  @ApiOperation({ summary: 'Yangi xodim yaratish' })
  async create(
    @Body() dto: CreateUserDto,
    @CurrentUser('sub') userId: string,
    @CurrentUser('role') userRole: UserRole,
  ) {
    return this.usersService.createUser(dto, userId, userRole);
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN, UserRole.DOCTOR, UserRole.PATIENT, UserRole.ASSISTANT, UserRole.NURSE)
  @ApiOperation({ summary: 'Foydalanuvchilar ro\'yxati' })
  @ApiPaginationQuery()
  @ApiQuery({ name: 'clinicId', required: false })
  async findAll(
    @Query() pagination: PaginationDto,
    @Query('clinicId') clinicId?: string,
  ) {
    return this.usersService.findAllUsers(pagination, clinicId);
  }

  @Get(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN, UserRole.DOCTOR)
  @ApiOperation({ summary: 'Foydalanuvchi ma\'lumotlari' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.findOneUser(id);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN)
  @ApiOperation({ summary: 'Foydalanuvchi ma\'lumotlarini yangilash' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser('sub') actorId: string,
  ) {
    return this.usersService.updateUser(id, dto, actorId);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Foydalanuvchini bloklash' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('sub') actorId: string,
  ) {
    return this.usersService.deactivateUser(id, actorId);
  }

  @Post(':id/clinics')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Foydalanuvchini klinikaga bog\'lash' })
  async assignClinic(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignClinicDto,
    @CurrentUser('sub') actorId: string,
  ) {
    return this.usersService.assignToClinic(id, dto, actorId);
  }

  // ─── Clinics ──────────────────────────────────────────────────────

  @Post('clinics/create')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Yangi klinika yaratish (faqat SUPER_ADMIN)' })
  async createClinic(
    @Body() dto: CreateClinicDto,
    @CurrentUser('sub') actorId: string,
  ) {
    return this.usersService.createClinic(dto, actorId);
  }

  @Get('clinics/all')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Barcha klinikalar ro\'yxati' })
  @ApiPaginationQuery()
  @ApiQuery({ name: 'district', required: false })
  async findAllClinics(
    @Query() pagination: PaginationDto,
    @Query('district') district?: string,
  ) {
    return this.usersService.findAllClinics(pagination, district);
  }

  @Get('clinics/by-district/:district')
  @Roles(
    UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN,
    UserRole.DOCTOR, UserRole.ASSISTANT, UserRole.NURSE, UserRole.PATIENT,
  )
  @ApiOperation({ summary: 'Tuman bo\'yicha klinikalar' })
  async getClinicsByDistrict(@Param('district') district: string) {
    return this.usersService.findAllClinics({ skip: 0, limit: 100 } as any, district);
  }

  @Get('clinics/:clinicId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN)
  @ApiOperation({ summary: 'Klinika ma\'lumotlari' })
  async findOneClinic(@Param('clinicId', ParseUUIDPipe) clinicId: string) {
    return this.usersService.findOneClinic(clinicId);
  }

  @Get('clinics/:clinicId/stats')
  @Roles(UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN)
  @ApiOperation({ summary: 'Klinika statistikasi' })
  async getClinicStats(@Param('clinicId', ParseUUIDPipe) clinicId: string) {
    return this.usersService.getClinicStats(clinicId);
  }

  @Patch('clinics/:clinicId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN)
  @ApiOperation({ summary: 'Klinika ma\'lumotlarini yangilash' })
  async updateClinic(
    @Param('clinicId', ParseUUIDPipe) clinicId: string,
    @Body() dto: UpdateClinicDto,
    @CurrentUser('sub') actorId: string,
  ) {
    return this.usersService.updateClinic(clinicId, dto, actorId);
  }

  @Delete('clinics/:clinicId')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Klinikani o\'chirish' })
  async deleteClinic(
    @Param('clinicId', ParseUUIDPipe) clinicId: string,
    @CurrentUser('sub') actorId: string,
  ) {
    return this.usersService.deleteClinic(clinicId, actorId);
  }
}