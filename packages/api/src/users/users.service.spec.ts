import { UsersService } from './users.service';
import { ConflictException } from '@nestjs/common';

describe('UsersService', () => {
  let service: UsersService;
  let userModel: any;

  beforeEach(() => {
    userModel = class {
      save() {
        return (this.constructor as any).prototype.saveMock();
      }
    };
    userModel.prototype.saveMock = jest.fn();
    userModel.findOne = jest.fn();
    userModel.findById = jest.fn();
    userModel.find = jest.fn();
    userModel.countDocuments = jest.fn();
    userModel.findByIdAndUpdate = jest.fn();

    service = new UsersService(userModel as any);
  });

  describe('create', () => {
    it('should handle duplicate email mongo error and throw ConflictException', async () => {
      // Create a mock save function on the prototype for testing
      userModel.prototype.saveMock.mockRejectedValue({ code: 11000 });

      await expect(service.create({ email: 'duplicate@test.com' })).rejects.toThrow(
        ConflictException,
      );
    });

    it('should throw other errors normally', async () => {
      userModel.prototype.saveMock.mockRejectedValue(new Error('Other error'));
      await expect(service.create({ email: 'test@test.com' })).rejects.toThrow('Other error');
    });
  });
});
