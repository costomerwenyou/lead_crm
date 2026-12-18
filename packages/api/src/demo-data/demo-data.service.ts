import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Lead } from '../leads/schemas/lead.schema';
import { SchoolAllocation } from '../schools/schemas/school-allocation.schema';
import { School } from '../schools/schemas/school.schema';
import { Role, User } from '../users/schemas/user.schema';

const SCHOOLS = [
  { code: 'DEMO-NORTH', name: 'North Valley School', city: 'Bengaluru', state: 'Karnataka' },
  { code: 'DEMO-GREEN', name: 'Greenfield Academy', city: 'Mysuru', state: 'Karnataka' },
  { code: 'DEMO-SUN', name: 'Sunrise Public School', city: 'Hubballi', state: 'Karnataka' },
];

@Injectable()
export class DemoDataService {
  constructor(
    @InjectModel(School.name) private readonly schools: Model<School>,
    @InjectModel(Lead.name) private readonly leads: Model<Lead>,
    @InjectModel(SchoolAllocation.name) private readonly allocations: Model<SchoolAllocation>,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  async seed(employeeId: string, createdBy: User) {
    if (!Types.ObjectId.isValid(employeeId)) throw new BadRequestException('Invalid employee ID');
    const employee = await this.users
      .findOne({ _id: employeeId, role: Role.EMPLOYEE, isActive: true })
      .exec();
    if (!employee) throw new BadRequestException('Employee does not exist or is inactive');

    const schoolDocs: School[] = [];
    for (const school of SCHOOLS) {
      let document = await this.schools.findOne({ code: school.code }).exec();
      if (document) {
        document.set({ ...school, isActive: true, isDemo: true });
        document = await document.save();
      } else {
        document = await new this.schools({ ...school, isActive: true, isDemo: true }).save();
      }
      schoolDocs.push(document);
      await this.allocations
        .findOneAndUpdate(
          { employeeId: employee._id, schoolId: document._id },
          {
            employeeId: employee._id,
            schoolId: document._id,
            allocatedBy: (createdBy as any)._id,
            allocatedDate: new Date(),
            isActive: true,
          },
          { upsert: true, new: true },
        )
        .exec();
    }

    let leadCount = 0;
    for (const [index, school] of schoolDocs.entries()) {
      for (let number = 1; number <= 4; number += 1) {
        const email = `demo.student.${index + 1}.${number}@school-crm.demo`;
        const result = await this.leads
          .findOneAndUpdate(
            { email },
            {
              schoolId: school._id,
              name: `Demo Student ${index + 1}${number}`,
              phone: `+91 90000 ${String(index * 100 + number).padStart(4, '0')}`,
              email,
              designation: number % 2 ? 'Parent enquiry' : 'Student enquiry',
              isActive: true,
              isDemo: true,
            },
            { upsert: true, new: true, setDefaultsOnInsert: true },
          )
          .exec();
        if (result) leadCount += 1;
      }
    }
    return {
      schools: schoolDocs.length,
      leads: leadCount,
      employee: { _id: employee._id, name: employee.name },
    };
  }

  async clear() {
    const demoSchools = await this.schools.find({ isDemo: true }).select('_id').exec();
    const schoolIds = demoSchools.map((school) => school._id);
    const [leads, schools, allocations] = await Promise.all([
      this.leads.updateMany({ isDemo: true }, { $set: { isActive: false } }).exec(),
      this.schools.updateMany({ isDemo: true }, { $set: { isActive: false } }).exec(),
      this.allocations
        .updateMany({ schoolId: { $in: schoolIds }, isActive: true }, { $set: { isActive: false } })
        .exec(),
    ]);
    return {
      leadsDeactivated: leads.modifiedCount,
      schoolsDeactivated: schools.modifiedCount,
      allocationsRemoved: allocations.modifiedCount,
    };
  }
}
