import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import helmet from 'helmet';
import * as compression from 'compression';
import * as path from 'path';
import * as fs from 'fs';

import { AppModule } from './app.module';
import { PrismaService } from './prisma/prisma.service';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });

  const configService = app.get(ConfigService);
  const logger = app.get(WINSTON_MODULE_NEST_PROVIDER);

  app.useLogger(logger);
  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }));
  app.use(compression());

  // ─── Static files (avatarlar uchun) ───────────────────────────────
  const uploadsPath = path.join(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadsPath)) {
    fs.mkdirSync(uploadsPath, { recursive: true });
  }
  const avatarsPath = path.join(uploadsPath, 'avatars');
  if (!fs.existsSync(avatarsPath)) {
    fs.mkdirSync(avatarsPath, { recursive: true });
  }
  app.useStaticAssets(uploadsPath, { prefix: '/uploads' });

  // ─── CORS ──────────────────────────────────────────────────────────
  const origins = configService.get<string>('app.corsOrigins', '').split(',');
  app.enableCors({
    origin: origins.length && origins[0] ? origins : true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Clinic-ID'],
    credentials: true,
  });

  // ─── API Prefix ────────────────────────────────────────────────────
  const apiPrefix = configService.get<string>('app.apiPrefix', 'api/v1');
  app.setGlobalPrefix(apiPrefix);

  // ─── Validation ────────────────────────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      errorHttpStatusCode: 422,
    }),
  );

  // ─── Prisma ────────────────────────────────────────────────────────
  const prismaService = app.get(PrismaService);
  await prismaService.enableShutdownHooks(app);

  // ─── Swagger ───────────────────────────────────────────────────────
  if (configService.get<string>('app.env') !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Dental Clinic CRM API')
      .setDescription('Production-ready REST API for Dental Clinic Management System')
      .setVersion('1.0')
      .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'JWT')
      .addApiKey({ type: 'apiKey', name: 'X-Clinic-ID', in: 'header' }, 'ClinicID')
      .addTag('Auth', 'Authentication and authorization')
      .addTag('Users', 'User management')
      .addTag('Patients', 'Patient management')
      .addTag('Appointments', 'Appointment scheduling')
      .addTag('Treatments', 'Treatment records')
      .addTag('Billing', 'Payments and billing')
      .addTag('Reports', 'Analytics and reports')
      .addTag('Files', 'File uploads')
      .addTag('Notifications', 'Notification management')
      .addTag('Audit', 'Audit logs')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, document, {
      swaggerOptions: {
        persistAuthorization: true,
        tagsSorter: 'alpha',
        operationsSorter: 'alpha',
      },
    });
  }

  // ─── Start ─────────────────────────────────────────────────────────
  const port = configService.get<number>('app.port', 3000);
  await app.listen(port);

  logger.log(
    `🦷 Dental CRM is running on: http://localhost:${port}/${apiPrefix}`,
    'Bootstrap',
  );
  logger.log(
    `📚 Swagger docs: http://localhost:${port}/docs`,
    'Bootstrap',
  );
  logger.log(
    `📁 Static files: http://localhost:${port}/uploads`,
    'Bootstrap',
  );
}

bootstrap();