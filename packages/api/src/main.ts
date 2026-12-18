import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  try {
    const app = await NestFactory.create(AppModule, { abortOnError: false });
    const configService = app.get(ConfigService);

    app.setGlobalPrefix('api');

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );

    const corsOrigins = configService.get<string>('CORS_ORIGINS', 'http://localhost:5173');
    app.enableCors({
      origin: corsOrigins.split(','),
      credentials: true,
    });

    const port = configService.get<number>('PORT', 3001);
    await app.listen(port);
    logger.log(`API is running on: http://localhost:${port}/api`);
  } catch (error) {
    logger.error(`Application failed to start: ${(error as Error).message}`);
    process.exit(1);
  }
}
bootstrap();
