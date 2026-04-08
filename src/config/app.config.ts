import { registerAs } from '@nestjs/config';

export default registerAs('app', () => ({
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT ?? '3000', 10) || 3000,
  apiPrefix: process.env.API_PREFIX || 'api/v1',
  corsOrigins: process.env.CORS_ORIGINS || '',
  throttleTtl: parseInt(process.env.THROTTLE_TTL ?? '60000', 10) || 60000,
  throttleLimit: parseInt(process.env.THROTTLE_LIMIT ?? '100', 10) || 100,
  maxFileSize: parseInt(process.env.MAX_FILE_SIZE ?? '10485760', 10) || 10485760,
  allowedMimeTypes: (process.env.ALLOWED_MIME_TYPES || 'image/jpeg,image/png,application/pdf').split(','),
}));
