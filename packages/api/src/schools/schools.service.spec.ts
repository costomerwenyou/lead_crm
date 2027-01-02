import { ConflictException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Application } from '../applications/schemas/application.schema';
import { SecondApplicationRequest } from '../applications/schemas/second-application-request.schema';
import { CollegeVisit } from '../college-visits/schemas/college-visit.schema';
import { FollowUp } from '../follow-ups/schemas/follow-up.schema';
import { HomeVisit } from '../home-visits/schemas/home-visit.schema';
import { Lead } from '../leads/schemas/lead.schema';
import { Meeting } from '../meetings/schemas/meeting.schema';
import { SchoolAllocation } from './schemas/school-allocation.schema';
import { School } from './schemas/school.schema';
import { SchoolsService } from './schools.service';

const SCHOOL_ID = '507f1f77bcf86cd799439011';
const EMP_1 = '507f1f77bcf86cd799439012';
const EMP_2 = '507f1f77bcf86cd799439013';
const ADMIN_ID = '507f1f77bcf86cd799439014';
const LEAD_1 = '507f1f77bcf86cd799439015';

function makeModelMock() {
  const mock: any = jest.fn().mockImplementation((data) => ({
    ...data,
    save: jest.fn().mockResolvedValue({ _id: new Types.ObjectId(), ...data }),
  }));
  Object.assign(mock, {
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      populate: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    findOne: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
    findById: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
    findByIdAndUpdate: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
    updateMany: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({ modifiedCount: 1 }) }),
    countDocuments: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
  });
  return mock;
}

describe('SchoolsService', () => {
  let service: SchoolsService;
  let schoolModel: any;
  let allocationModel: any;
  let leadModel: any;
  let followUpModel: any;
  let meetingModel: any;
  let homeVisitModel: any;
  let collegeVisitModel: any;
  let applicationModel: any;
  let secondRequestModel: any;

  beforeEach(async () => {
    schoolModel = makeModelMock();
    allocationModel = makeModelMock();
    leadModel = makeModelMock();
    followUpModel = makeModelMock();
    meetingModel = makeModelMock();
    homeVisitModel = makeModelMock();
    collegeVisitModel = makeModelMock();
    applicationModel = makeModelMock();
    secondRequestModel = makeModelMock();

    const module = await Test.createTestingModule({
      providers: [
        SchoolsService,
        { provide: getModelToken(School.name), useValue: schoolModel },
        { provide: getModelToken(SchoolAllocation.name), useValue: allocationModel },
        { provide: getModelToken(Lead.name), useValue: leadModel },
        { provide: getModelToken(FollowUp.name), useValue: followUpModel },
        { provide: getModelToken(Meeting.name), useValue: meetingModel },
        { provide: getModelToken(HomeVisit.name), useValue: homeVisitModel },
        { provide: getModelToken(CollegeVisit.name), useValue: collegeVisitModel },
        { provide: getModelToken(Application.name), useValue: applicationModel },
        { provide: getModelToken(SecondApplicationRequest.name), useValue: secondRequestModel },
      ],
    }).compile();

    service = module.get(SchoolsService);
  });

  it('creates a school with UDISE code, taluk, city, and multiple contact persons', async () => {
    const saved = await service.create({
      name: 'Greenwood High',
      code: '29100100101',
      taluk: 'Bengaluru North',
      city: 'Bengaluru',
      contactPersons: [
        { name: 'Ramesh', phone: '9876543210' },
        { name: 'Suresh', phone: '9123456780' },
      ],
    });

    expect(saved.name).toBe('Greenwood High');
    expect(saved.taluk).toBe('Bengaluru North');
    expect(saved.contactPersons).toHaveLength(2);
    expect(saved.contactPerson).toBe('Ramesh');
    expect(saved.contactPhone).toBe('9876543210');
  });

  it('rejects assigning the same employee who is already active on the school', async () => {
    allocationModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        schoolId: new Types.ObjectId(SCHOOL_ID),
        employeeId: new Types.ObjectId(EMP_1),
        isActive: true,
      }),
    });

    await expect(service.allocate(SCHOOL_ID, EMP_1, ADMIN_ID)).rejects.toThrow(ConflictException);
  });

  it('allows assigning a second employee to the same school without deactivating the first', async () => {
    allocationModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });

    const result = await service.allocate(SCHOOL_ID, EMP_2, ADMIN_ID);
    expect(result.employeeId.toString()).toBe(EMP_2);
    expect(allocationModel.updateMany).not.toHaveBeenCalled();
  });

  it('assigns all active employees to a school while skipping already-assigned employees', async () => {
    allocationModel.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([{ employeeId: new Types.ObjectId(EMP_1) }]),
    });

    const res = await service.allocateAll(SCHOOL_ID, [EMP_1, EMP_2], ADMIN_ID);
    expect(res).toEqual({
      assignedCount: 1,
      alreadyAssignedCount: 1,
      totalActiveOnSchool: 2,
    });
  });

  it('reassignEmployee transfers data from employee 1 to employee 2 with previousEmployeeIds preserved', async () => {
    allocationModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });

    leadModel.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([{ _id: new Types.ObjectId(LEAD_1) }]),
    });

    const fuId = new Types.ObjectId();
    followUpModel.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([{ _id: fuId, employeeId: new Types.ObjectId(EMP_1) }]),
    });

    const appId = new Types.ObjectId();
    applicationModel.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([{ _id: appId, employeeId: new Types.ObjectId(EMP_1) }]),
    });

    await service.reassignEmployee(SCHOOL_ID, EMP_1, EMP_2, ADMIN_ID);

    // Deactivated EMP_1 allocation with transferredToEmployeeId
    expect(allocationModel.updateMany).toHaveBeenCalledWith(
      {
        schoolId: new Types.ObjectId(SCHOOL_ID),
        employeeId: new Types.ObjectId(EMP_1),
        isActive: true,
      },
      expect.objectContaining({
        $set: expect.objectContaining({
          isActive: false,
          transferredToEmployeeId: new Types.ObjectId(EMP_2),
        }),
      }),
    );

    // Transferred follow-ups and applications to EMP_2 while recording EMP_1 in previousEmployeeIds
    expect(followUpModel.updateMany).toHaveBeenCalledWith(
      { _id: { $in: [fuId] } },
      {
        $set: { employeeId: new Types.ObjectId(EMP_2) },
        $addToSet: { previousEmployeeIds: new Types.ObjectId(EMP_1) },
      },
    );
    expect(applicationModel.updateMany).toHaveBeenCalledWith(
      { _id: { $in: [appId] } },
      {
        $set: { employeeId: new Types.ObjectId(EMP_2) },
        $addToSet: { previousEmployeeIds: new Types.ObjectId(EMP_1) },
      },
    );
  });
});
