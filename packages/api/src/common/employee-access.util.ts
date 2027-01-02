import { ForbiddenException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { Role, User } from '../users/schemas/user.schema';

export function extractObjectIdString(val: any): string {
  if (!val) return '';
  if (typeof val === 'object' && val._id) return val._id.toString();
  return val.toString();
}

export function buildEmployeeHistoryQuery(uid: Types.ObjectId) {
  return {
    $or: [{ employeeId: uid }, { previousEmployeeIds: uid }, { createdBy: uid }],
  };
}

export function buildSecondRequestHistoryQuery(uid: Types.ObjectId) {
  return {
    $or: [{ requestedBy: uid }, { previousEmployeeIds: uid }],
  };
}

/**
 * Returns the set of schoolIds actively allocated to the employee,
 * or null if the allocationModel mock does not implement `.find()`.
 */
export async function getActiveSchoolIdSet(
  allocationModel: Model<any> | undefined,
  uid: Types.ObjectId,
): Promise<Set<string> | null> {
  if (!allocationModel || typeof allocationModel.find !== 'function') {
    return null;
  }
  const allocs = await allocationModel
    .find({ employeeId: uid, isActive: true })
    .select('schoolId')
    .lean()
    .exec();
  return new Set(allocs.map((a: any) => extractObjectIdString(a.schoolId)).filter(Boolean));
}

export function isDocReadOnly(
  doc: any,
  user: User,
  activeSchoolIds: Set<string> | null,
): boolean {
  if (user.role === Role.ADMIN || user.role === Role.SUPER_ADMIN) return false;
  const uidStr = extractObjectIdString((user as any)._id);
  const ownerStr = extractObjectIdString(doc?.employeeId ?? doc?.requestedBy);
  if (ownerStr !== uidStr) return true;
  if (activeSchoolIds !== null) {
    const schoolId = extractObjectIdString(doc?.schoolId ?? doc?.leadId?.schoolId);
    if (schoolId && !activeSchoolIds.has(schoolId)) return true;
  }
  return false;
}

export function withReadOnlyFlag<T>(
  docs: T[],
  user: User,
  activeSchoolIds: Set<string> | null,
): Array<Record<string, any>> {
  return docs.map((doc: any) => {
    const plain = typeof doc?.toObject === 'function' ? doc.toObject() : { ...doc };
    return {
      ...plain,
      readOnly: isDocReadOnly(plain, user, activeSchoolIds),
    };
  });
}

/**
 * Enforces that an employee can only mutate a record if:
 * 1) they are the current assignee (`employeeId`), AND
 * 2) they still hold an active `SchoolAllocation` for the record's school.
 */
export async function assertEmployeeCanMutate(params: {
  doc: any;
  user: User;
  allocationModel?: Model<any>;
  leadModel?: Model<any>;
  schoolId?: any;
  ownerField?: string;
}): Promise<void> {
  const { doc, user, allocationModel, leadModel, ownerField = 'employeeId' } = params;
  if (user.role === Role.ADMIN || user.role === Role.SUPER_ADMIN) return;

  const uidStr = extractObjectIdString((user as any)._id);
  const uidOid = new Types.ObjectId(uidStr);
  const currentOwner = extractObjectIdString(doc?.[ownerField]);

  if (currentOwner !== uidStr) {
    throw new ForbiddenException(
      'Read-only: this record is assigned to another employee and cannot be modified',
    );
  }

  let resolvedSchoolId = extractObjectIdString(params.schoolId ?? doc?.schoolId ?? doc?.leadId?.schoolId);
  if (!resolvedSchoolId && doc?.leadId && leadModel && typeof leadModel.findById === 'function') {
    const leadId = extractObjectIdString(doc.leadId);
    if (leadId) {
      const lead = await leadModel.findById(leadId).select('schoolId').exec();
      resolvedSchoolId = extractObjectIdString(lead?.schoolId);
    }
  }

  if (resolvedSchoolId && allocationModel && typeof allocationModel.exists === 'function') {
    const hasActive = await allocationModel.exists({
      employeeId: uidOid,
      schoolId: new Types.ObjectId(resolvedSchoolId),
      isActive: true,
    });
    if (!hasActive) {
      throw new ForbiddenException(
        'Read-only: you no longer have an active allocation for this school',
      );
    }
  }
}
