import {
  Controller,
  Post,
  Get,
  Delete,
  Param,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Headers,
  ParseUUIDPipe,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiHeader,
  ApiConsumes,
  ApiBody,
  ApiQuery,
} from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { UserRole, FileType } from '@prisma/client';
import { ConfigService } from '@nestjs/config';

import { FilesService } from './files.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Files')
@ApiBearerAuth('JWT')
@ApiHeader({ name: 'x-clinic-id', required: true })
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('files')
export class FilesController {
  private readonly maxFileSize: number;
  private readonly allowedMimeTypes: string[];

  constructor(
    private readonly filesService: FilesService,
    private readonly config: ConfigService,
  ) {
    this.maxFileSize = config.get<number>('app.maxFileSize', 10485760);
    this.allowedMimeTypes = config.get<string[]>('app.allowedMimeTypes', [
      'image/jpeg', 'image/png', 'application/pdf',
    ]);
  }

  // ─── Avatar ───────────────────────────────────────────────────────

  @Post('avatar')
  @Roles(
    UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN,
    UserRole.DOCTOR, UserRole.ASSISTANT, UserRole.NURSE, UserRole.PATIENT,
  )
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  @ApiOperation({ summary: 'Avatar yuklash' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  async uploadAvatar(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser('sub') userId: string,
    @Headers('x-clinic-id') clinicId: string,
  ) {
    if (!file) throw new BadRequestException('Fayl yuklanmadi');
    return this.filesService.uploadAvatar(userId, clinicId, file);
  }

  @Get('avatar/:userId')
  @Roles(
    UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN,
    UserRole.DOCTOR, UserRole.ASSISTANT, UserRole.NURSE, UserRole.PATIENT,
  )
  @ApiOperation({ summary: 'Avatar URL olish' })
  async getAvatar(@Param('userId', ParseUUIDPipe) userId: string) {
    return this.filesService.getAvatar(userId);
  }

  // ─── Patient Files ────────────────────────────────────────────────

  @Post('upload/:patientId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN, UserRole.DOCTOR, UserRole.ASSISTANT)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  @ApiOperation({ summary: 'Bemor uchun fayl yuklash' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        fileType: { type: 'string', enum: Object.values(FileType) },
      },
    },
  })
  @ApiQuery({ name: 'fileType', enum: FileType, required: false })
  async upload(
    @Headers('x-clinic-id') clinicId: string,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @UploadedFile() file: Express.Multer.File,
    @Query('fileType') fileType: FileType = FileType.OTHER,
    @CurrentUser('sub') userId: string,
  ) {
    if (!file) throw new BadRequestException('No file provided');
    if (!this.allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        `File type not allowed. Allowed: ${this.allowedMimeTypes.join(', ')}`,
      );
    }
    if (file.size > this.maxFileSize) {
      throw new BadRequestException(
        `File too large. Max: ${this.maxFileSize / 1024 / 1024}MB`,
      );
    }
    return this.filesService.upload(clinicId, patientId, file, fileType, userId);
  }

  @Get(':id/download')
  @Roles(UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN, UserRole.DOCTOR, UserRole.ASSISTANT)
  @ApiOperation({ summary: 'Fayl yuklab olish URL si' })
  async getDownloadUrl(
    @Headers('x-clinic-id') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.filesService.getSignedDownloadUrl(clinicId, id);
  }

  @Get('patient/:patientId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN, UserRole.DOCTOR, UserRole.ASSISTANT)
  @ApiOperation({ summary: 'Bemor fayllar ro\'yxati' })
  async findByPatient(
    @Headers('x-clinic-id') clinicId: string,
    @Param('patientId', ParseUUIDPipe) patientId: string,
  ) {
    return this.filesService.findByPatient(clinicId, patientId);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.CLINIC_ADMIN, UserRole.DOCTOR)
  @ApiOperation({ summary: 'Faylni o\'chirish' })
  async delete(
    @Headers('x-clinic-id') clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('sub') userId: string,
  ) {
    return this.filesService.delete(clinicId, id, userId);
  }
}