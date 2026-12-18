import { NestFactory } from '@nestjs/core';
import * as bcrypt from 'bcryptjs';
import { AppModule } from '../app.module';
import { UsersService } from '../users/users.service';
import { Role } from '../users/schemas/user.schema';
import { ConfigService } from '@nestjs/config';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const usersService = app.get(UsersService);
  const configService = app.get(ConfigService);

  const email = configService.get<string>('ADMIN_EMAIL');
  const password = configService.get<string>('ADMIN_PASSWORD');

  if (!email || !password) {
    console.error('Missing ADMIN_EMAIL or ADMIN_PASSWORD in environment.');
    process.exit(1);
  }

  try {
    const superAdminExists = await usersService.hasSuperAdmin();

    if (superAdminExists) {
      console.error('A SUPER_ADMIN already exists. Refusing to provision duplicate.');
      process.exit(1);
    }

    const passwordHash = await bcrypt.hash(password, 10);

    await usersService.create({
      name: 'Super Admin',
      email: email.toLowerCase().trim(),
      passwordHash,
      role: Role.SUPER_ADMIN,
      isActive: true,
    } as any);

    console.log('Successfully provisioned initial SUPER_ADMIN account.');
    process.exit(0);
  } catch (error: any) {
    console.error('Failed to provision SUPER_ADMIN:', error.message);
    process.exit(1);
  }
}

bootstrap();
