import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { LeadsService } from './leads.service';
import { SchoolsService } from '../schools/schools.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Role, User } from '../users/schemas/user.schema';
import { CreateLeadDto } from './dto/create-lead.dto';
import { UpdateLeadDto } from './dto/update-lead.dto';
import { CreateCallDto } from './dto/create-call.dto';

function isValidObjectId(id: string) {
  return Types.ObjectId.isValid(id);
}

function extractSchoolId(schoolId: any): string {
  if (!schoolId) return '';
  if (typeof schoolId === 'object' && schoolId._id) {
    return schoolId._id.toString();
  }
  return schoolId.toString();
}

const isAdmin = (u: User) => u.role === Role.ADMIN || u.role === Role.SUPER_ADMIN;

@Controller('leads')
@UseGuards(JwtAuthGuard)
export class LeadsController {
  constructor(
    private readonly leadsService: LeadsService,
    private readonly schoolsService: SchoolsService,
  ) {}

  // ── Lead CRUD ────────────────────────────────────────────────────────────────

  @Post()
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  async create(@Body() dto: CreateLeadDto) {
    if (!isValidObjectId(dto.schoolId)) throw new BadRequestException('Invalid school ID');
    // Confirm school exists and is active
    const school = await this.schoolsService.findById(dto.schoolId);
    if (!school.isActive) throw new BadRequestException('Cannot add contact to inactive school');
    return this.leadsService.create(dto);
  }

  @Get()
  async findAll(
    @CurrentUser() currentUser: User,
    @Query('skip') skip = '0',
    @Query('limit') limit = '50',
    @Query('schoolId') schoolId?: string,
    @Query('search') search?: string,
  ) {
    if (schoolId && !isValidObjectId(schoolId)) throw new BadRequestException('Invalid school ID');

    let allowedSchoolIds: string[] | undefined;
    let historicalLeadIds: string[] | undefined;
    if (!isAdmin(currentUser)) {
      const uid = (currentUser as any)._id.toString();
      allowedSchoolIds = await this.leadsService.getEmployeeSchoolIds(uid);
      if (typeof this.leadsService.getHistoricalLeadIds === 'function') {
        const hist = await this.leadsService.getHistoricalLeadIds(uid);
        if (hist && hist.length > 0) historicalLeadIds = hist;
      }
    }

    return historicalLeadIds
      ? this.leadsService.findAll(
          parseInt(skip, 10),
          parseInt(limit, 10),
          schoolId,
          search,
          allowedSchoolIds,
          historicalLeadIds,
        )
      : this.leadsService.findAll(
          parseInt(skip, 10),
          parseInt(limit, 10),
          schoolId,
          search,
          allowedSchoolIds,
        );
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @CurrentUser() currentUser: User) {
    if (!isValidObjectId(id)) throw new BadRequestException('Invalid lead ID');
    const lead = await this.leadsService.findById(id);

    if (!isAdmin(currentUser)) {
      const uid = (currentUser as any)._id.toString();
      const allowed = await this.leadsService.getEmployeeSchoolIds(uid);
      if (!allowed.includes(extractSchoolId(lead.schoolId))) {
        const hasHistory =
          typeof this.leadsService.hasHistoricalAccessToLead === 'function'
            ? await this.leadsService.hasHistoricalAccessToLead(uid, id)
            : false;
        if (!hasHistory) {
          throw new NotFoundException('Lead not found');
        }
        const plain = typeof (lead as any).toObject === 'function' ? (lead as any).toObject() : { ...lead };
        return { ...plain, readOnly: true };
      }
    }
    return lead;
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  async update(@Param('id') id: string, @Body() dto: UpdateLeadDto) {
    if (!isValidObjectId(id)) throw new BadRequestException('Invalid lead ID');
    return this.leadsService.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  async delete(@Param('id') id: string) {
    if (!isValidObjectId(id)) throw new BadRequestException('Invalid lead ID');
    return this.leadsService.delete(id);
  }

  // ── Calls ────────────────────────────────────────────────────────────────────

  @Post(':leadId/calls')
  async createCall(
    @Param('leadId') leadId: string,
    @Body() dto: CreateCallDto,
    @CurrentUser() currentUser: User,
  ) {
    if (!isValidObjectId(leadId)) throw new BadRequestException('Invalid lead ID');

    const lead = await this.leadsService.findById(leadId);
    const schoolId = extractSchoolId(lead.schoolId);

    if (!isAdmin(currentUser)) {
      // Employee must have active allocation to the lead's school
      await this.leadsService.assertEmployeeAccessToSchool(
        (currentUser as any)._id.toString(),
        schoolId,
      );
    }

    // ponytail: employeeId always from authenticated user, never from body
    return this.leadsService.createCall(leadId, (currentUser as any)._id.toString(), dto);
  }

  @Get(':leadId/calls')
  async getCallHistory(@Param('leadId') leadId: string, @CurrentUser() currentUser: User) {
    if (!isValidObjectId(leadId)) throw new BadRequestException('Invalid lead ID');

    const lead = await this.leadsService.findById(leadId);
    const schoolId = extractSchoolId(lead.schoolId);

    if (!isAdmin(currentUser)) {
      const uid = (currentUser as any)._id.toString();
      try {
        await this.leadsService.assertEmployeeAccessToSchool(uid, schoolId);
      } catch (err) {
        const hasHistory =
          typeof this.leadsService.hasHistoricalAccessToLead === 'function'
            ? await this.leadsService.hasHistoricalAccessToLead(uid, leadId)
            : false;
        if (!hasHistory) throw err;
        return this.leadsService.getCallHistory(leadId, uid);
      }
    }

    return this.leadsService.getCallHistory(leadId);
  }
}
