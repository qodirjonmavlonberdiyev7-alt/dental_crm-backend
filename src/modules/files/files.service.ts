import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { FileType } from '@prisma/client';
import * as path from 'path';
import * as fs from 'fs';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);
  private readonly s3Client: S3Client | null = null;
  private readonly bucket: string;
  private readonly useLocalStorage: boolean;
  private readonly localStoragePath = './uploads';

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    const accessKeyId = config.get<string>('aws.accessKeyId');
    const secretAccessKey = config.get<string>('aws.secretAccessKey');

    this.bucket = config.get<string>('aws.s3Bucket', 'dental-crm-files');
    this.useLocalStorage = !accessKeyId || !secretAccessKey;

    if (!this.useLocalStorage) {
      this.s3Client = new S3Client({
        region: config.get<string>('aws.region', 'us-east-1'),
        credentials: {
          accessKeyId: accessKeyId as string,
          secretAccessKey: secretAccessKey as string,
        },
        endpoint: config.get<string>('aws.s3Endpoint') || undefined,
      });
      this.logger.log('Using AWS S3 for file storage');
    } else {
      if (!fs.existsSync(this.localStoragePath)) {
        fs.mkdirSync(this.localStoragePath, { recursive: true });
      }
      const avatarDir = path.join(this.localStoragePath, 'avatars');
      if (!fs.existsSync(avatarDir)) {
        fs.mkdirSync(avatarDir, { recursive: true });
      }
      this.logger.warn('AWS S3 not configured — using local file storage');
    }
  }

  // ─── Avatar ───────────────────────────────────────────────────────

  async uploadAvatar(
    userId: string,
    clinicId: string,
    file: Express.Multer.File,
  ) {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.mimetype)) {
      throw new BadRequestException('Faqat JPEG, PNG yoki WebP rasm yuklash mumkin');
    }

    if (file.size > 5 * 1024 * 1024) {
      throw new BadRequestException('Rasm hajmi 5MB dan oshmasligi kerak');
    }

    const ext = file.mimetype === 'image/png' ? '.png'
      : file.mimetype === 'image/webp' ? '.webp' : '.jpg';
    const filename = `avatar_${userId}${ext}`;

    let avatarUrl: string;

    if (this.useLocalStorage) {
      // Eski avatarni o'chirish
      const avatarDir = path.join(this.localStoragePath, 'avatars');
      const extensions = ['.jpg', '.png', '.webp'];
      for (const e of extensions) {
        const oldPath = path.join(avatarDir, `avatar_${userId}${e}`);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      }

      const localPath = path.join(avatarDir, filename);
      fs.writeFileSync(localPath, file.buffer);
      avatarUrl = `/uploads/avatars/${filename}`;
    } else {
      const key = `avatars/${filename}`;
      await this.s3Client!.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype,
        }),
      );
      avatarUrl = `https://${this.bucket}.s3.amazonaws.com/${key}`;
    }

    // User modeliga avatar URL saqlash
    await this.prisma.user.update({
      where: { id: userId },
      data: { avatar: avatarUrl } as any,
    });

    return { avatarUrl };
  }

  async getAvatar(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, avatar: true } as any,
    });

    if (!user) throw new NotFoundException('Foydalanuvchi topilmadi');

    return {
      userId,
      avatarUrl: (user as any).avatar || null,
    };
  }

  // ─── Patient Files ────────────────────────────────────────────────

  async upload(
    clinicId: string,
    patientId: string,
    file: Express.Multer.File,
    fileType: FileType,
    actorId: string,
  ) {
    const patient = await this.prisma.patient.findFirst({
      where: { id: patientId, clinicId, deletedAt: null },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    const ext = path.extname(file.originalname).toLowerCase();
    const key = `clinics/${clinicId}/patients/${patientId}/${uuidv4()}${ext}`;

    let url: string | undefined;

    if (this.useLocalStorage) {
      const localPath = path.join(this.localStoragePath, key);
      fs.mkdirSync(path.dirname(localPath), { recursive: true });
      fs.writeFileSync(localPath, file.buffer);
      url = undefined;
    } else {
      await this.s3Client!.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype,
          ServerSideEncryption: 'AES256',
          Metadata: { patientId, clinicId, uploadedBy: actorId },
        }),
      );
    }

    const record = await this.prisma.patientFile.create({
      data: {
        patientId,
        type: fileType,
        name: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        key,
        url,
      },
    });

    return record;
  }

  async getSignedDownloadUrl(clinicId: string, fileId: string) {
    const file = await this.prisma.patientFile.findFirst({
      where: { id: fileId, deletedAt: null, patient: { clinicId } },
    });
    if (!file) throw new NotFoundException('File not found');

    if (this.useLocalStorage) {
      return { url: `/files/local/${fileId}`, expiresIn: 3600 };
    }

    const command = new GetObjectCommand({ Bucket: this.bucket, Key: file.key });
    const url = await getSignedUrl(this.s3Client!, command, { expiresIn: 3600 });
    return { url, expiresIn: 3600 };
  }

  async delete(clinicId: string, fileId: string, actorId: string) {
    const file = await this.prisma.patientFile.findFirst({
      where: { id: fileId, deletedAt: null, patient: { clinicId } },
    });
    if (!file) throw new NotFoundException('File not found');

    await this.prisma.patientFile.update({
      where: { id: fileId },
      data: { deletedAt: new Date() },
    });

    if (!this.useLocalStorage && this.s3Client) {
      try {
        await this.s3Client.send(
          new DeleteObjectCommand({ Bucket: this.bucket, Key: file.key }),
        );
      } catch (err) {
        this.logger.error(`Failed to delete S3 object: ${(err as Error).message}`);
      }
    } else {
      const localPath = path.join(this.localStoragePath, file.key);
      if (fs.existsSync(localPath)) fs.unlinkSync(localPath);
    }

    return { message: 'File deleted successfully' };
  }

  async findByPatient(clinicId: string, patientId: string) {
    const patient = await this.prisma.patient.findFirst({
      where: { id: patientId, clinicId, deletedAt: null },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    return this.prisma.patientFile.findMany({
      where: { patientId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }
}