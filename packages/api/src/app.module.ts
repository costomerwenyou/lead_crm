import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { HealthModule } from './health/health.module';

import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { EmployeesModule } from './employees/employees.module';
import { SchoolsModule } from './schools/schools.module';
import { LeadsModule } from './leads/leads.module';
import { FollowUpsModule } from './follow-ups/follow-ups.module';
import { CallsModule } from './calls/calls.module';
import { MeetingsModule } from './meetings/meetings.module';
import { HomeVisitsModule } from './home-visits/home-visits.module';
import { CollegeVisitsModule } from './college-visits/college-visits.module';
import { ApplicationsModule } from './applications/applications.module';
import { ReportsModule } from './reports/reports.module';
import { ImportsModule } from './imports/imports.module';
import { DemoDataModule } from './demo-data/demo-data.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env', 'packages/api/.env'],
    }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => {
        const uri = configService.get<string>('MONGODB_URI');
        return {
          uri,
          // Do not block NestJS bootstrap if the database is unreachable
          lazyConnection: true,
          connectionFactory: (connection: import('mongoose').Connection) => {
            connection.on('error', (err) => {
              import('@nestjs/common').then(({ Logger }) => {
                Logger.error(`MongoDB connection error: ${err.message}`, 'Database');
              });
            });
            connection.on('connected', () => {
              import('@nestjs/common').then(({ Logger }) => {
                Logger.log('MongoDB connected successfully', 'Database');
              });
            });
            connection.on('disconnected', () => {
              import('@nestjs/common').then(({ Logger }) => {
                Logger.warn('MongoDB disconnected', 'Database');
              });
            });
            return connection;
          },
        };
      },
      inject: [ConfigService],
    }),
    HealthModule,
    UsersModule,
    AuthModule,
    EmployeesModule,
    SchoolsModule,
    LeadsModule,
    FollowUpsModule,
    CallsModule,
    MeetingsModule,
    HomeVisitsModule,
    CollegeVisitsModule,
    ApplicationsModule,
    ReportsModule,
    ImportsModule,
    DemoDataModule,
  ],
})
export class AppModule {}
