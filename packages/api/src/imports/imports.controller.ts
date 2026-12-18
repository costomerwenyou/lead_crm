import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { Types } from 'mongoose';
import { ImportsService } from './imports.service';
import { ConfirmImportDto } from './dto/confirm-import.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Role, User } from '../users/schemas/user.schema';

const isAdmin = (u: User) => u.role === Role.ADMIN || u.role === Role.SUPER_ADMIN;

@Controller('imports')
@UseGuards(JwtAuthGuard)
export class ImportsController {
  constructor(private readonly importsService: ImportsService) {}

  // ── Templates ────────────────────────────────────────────────────────────────

  @Get('template/xlsx')
  downloadXlsxTemplate(@Res() res: Response): void {
    const buf = this.importsService.generateTemplate('xlsx');
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="leads-import-template.xlsx"',
    });
    res.send(buf);
  }

  @Get('template/csv')
  downloadCsvTemplate(@Res() res: Response): void {
    const buf = this.importsService.generateTemplate('csv');
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="leads-import-template.csv"',
    });
    res.send(buf);
  }

  // ── School search (for mapping) ──────────────────────────────────────────────

  @Get('schools/search')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  searchSchools(@Query('q') q = '', @Query('limit') limit = '20') {
    return this.importsService.searchSchools(q, parseInt(limit, 10));
  }

  // ── Preview ──────────────────────────────────────────────────────────────────

  /**
   * POST /api/imports/preview
   * multipart/form-data: file + schoolMapping (JSON) + columnMapping (JSON, optional)
   */
  @Post('preview')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const ok = /\.(csv|xlsx|xls)$/i.test(file.originalname);
        cb(ok ? null : new BadRequestException('Only .csv and .xlsx files are accepted'), ok);
      },
    }),
  )
  async preview(
    @UploadedFile() file: Express.Multer.File,
    @Body('schoolMapping') schoolMappingRaw: string,
    @Body('columnMapping') columnMappingRaw: string | undefined,
    @CurrentUser() currentUser: User,
  ) {
    if (!file) throw new BadRequestException('No file uploaded');

    let schoolMapping: Record<string, string> = {};
    try {
      if (schoolMappingRaw) schoolMapping = JSON.parse(schoolMappingRaw) as Record<string, string>;
    } catch {
      throw new BadRequestException('schoolMapping must be valid JSON');
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let columnMapping: any = {};
    try {
      if (columnMappingRaw) columnMapping = JSON.parse(columnMappingRaw);
    } catch {
      throw new BadRequestException('columnMapping must be valid JSON');
    }

    return this.importsService.preview(
      file.buffer,
      file.originalname,
      (currentUser as unknown as { _id: Types.ObjectId })._id.toString(),
      schoolMapping,
      columnMapping,
    );
  }

  // ── Confirm ──────────────────────────────────────────────────────────────────

  /**
   * POST /api/imports/confirm
   * multipart/form-data: file + importId + schoolMapping (JSON) + assignedEmployeeId? + columnMapping?
   */
  @Post('confirm')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const ok = /\.(csv|xlsx|xls)$/i.test(file.originalname);
        cb(ok ? null : new BadRequestException('Only .csv and .xlsx files are accepted'), ok);
      },
    }),
  )
  async confirm(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body('importId') importId: string,
    @Body('schoolMapping') schoolMappingRaw: string,
    @Body('assignedEmployeeId') assignedEmployeeId: string | undefined,
    @Body('columnMapping') columnMappingRaw: string | undefined,
    @CurrentUser() currentUser: User,
  ) {
    if (!importId || !Types.ObjectId.isValid(importId)) {
      throw new BadRequestException('importId is required and must be a valid ID');
    }

    let schoolMapping: Record<string, string> = {};
    try {
      if (schoolMappingRaw) schoolMapping = JSON.parse(schoolMappingRaw) as Record<string, string>;
    } catch {
      throw new BadRequestException('schoolMapping must be valid JSON');
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let columnMapping: any = {};
    try {
      if (columnMappingRaw) columnMapping = JSON.parse(columnMappingRaw);
    } catch {
      throw new BadRequestException('columnMapping must be valid JSON');
    }

    const fileBuf = file?.buffer ?? Buffer.alloc(0);

    return this.importsService.confirm(
      fileBuf,
      importId,
      (currentUser as unknown as { _id: Types.ObjectId })._id.toString(),
      schoolMapping,
      assignedEmployeeId || undefined,
      columnMapping,
    );
  }

  // ── History ──────────────────────────────────────────────────────────────────

  @Get('history')
  findHistory(
    @CurrentUser() currentUser: User,
    @Query('skip') skip = '0',
    @Query('limit') limit = '20',
  ) {
    return this.importsService.findHistory(
      (currentUser as unknown as { _id: Types.ObjectId })._id.toString(),
      isAdmin(currentUser),
      parseInt(skip, 10),
      parseInt(limit, 10),
    );
  }

  @Get('history/:id')
  findOne(@Param('id') id: string, @CurrentUser() currentUser: User) {
    return this.importsService.findById(
      id,
      (currentUser as unknown as { _id: Types.ObjectId })._id.toString(),
      isAdmin(currentUser),
    );
  }

  // ── Error report download ────────────────────────────────────────────────────

  @Get('history/:id/errors')
  async downloadErrors(
    @Param('id') id: string,
    @CurrentUser() currentUser: User,
    @Res() res: Response,
  ) {
    const imp = await this.importsService.findById(
      id,
      (currentUser as unknown as { _id: Types.ObjectId })._id.toString(),
      isAdmin(currentUser),
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const errors: any[] = imp.errorSummaryJson ? JSON.parse(imp.errorSummaryJson) : [];
    const lines = ['Row,Student Name,Errors'];
    for (const e of errors) {
      const errs = (e.errors as string[]).join('; ').replace(/"/g, '""');
      const name = String(e.studentName ?? '').replace(/"/g, '""');
      lines.push(`${e.row},"${name}","${errs}"`);
    }
    const csv = lines.join('\n');

    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="import-errors-${id}.csv"`,
    });
    res.send(csv);
  }
}
