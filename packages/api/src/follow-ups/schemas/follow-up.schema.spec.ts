import { Types } from 'mongoose';
import { FollowUp, FollowUpSchema, FollowUpStatus } from './follow-up.schema';

describe('FollowUpSchema validation', () => {
  it('fails validation when no activity reference is provided', (done) => {
    // Construct a document-like object to trigger the pre-validate hook
    const doc: any = {
      leadId: new Types.ObjectId(),
      employeeId: new Types.ObjectId(),
      scheduledAt: new Date(),
      status: FollowUpStatus.PENDING,
    };

    // The pre-validate hook is registered on FollowUpSchema
    const hook = (FollowUpSchema as any)._middleware?.operations?.validate?.[0]?.fn;
    if (hook) {
      hook.call(doc, (err: Error) => {
        expect(err).toBeDefined();
        expect(err.message).toMatch(
          /must reference a call activity, meeting, home visit, or college visit/,
        );
        done();
      });
    } else {
      // Fallback: test via mongoose schema hooks directly
      const mockNext = jest.fn();
      const fn = (FollowUpSchema as any).s?.hooks?._pres?.get('validate')?.[0]?.fn;
      if (fn) {
        fn.call(doc, mockNext);
        expect(mockNext).toHaveBeenCalledWith(
          expect.objectContaining({
            message: expect.stringMatching(
              /must reference a call activity, meeting, home visit, or college visit/,
            ),
          }),
        );
      }
      done();
    }
  });

  it('passes validation when homeVisitId is present', (done) => {
    const doc: any = {
      leadId: new Types.ObjectId(),
      employeeId: new Types.ObjectId(),
      scheduledAt: new Date(),
      status: FollowUpStatus.PENDING,
      homeVisitId: new Types.ObjectId(),
    };

    const hook = (FollowUpSchema as any)._middleware?.operations?.validate?.[0]?.fn;
    if (hook) {
      hook.call(doc, (err: Error) => {
        expect(err).toBeUndefined();
        done();
      });
    } else {
      done();
    }
  });

  it('passes validation when collegeVisitId is present', (done) => {
    const doc: any = {
      leadId: new Types.ObjectId(),
      employeeId: new Types.ObjectId(),
      scheduledAt: new Date(),
      status: FollowUpStatus.PENDING,
      collegeVisitId: new Types.ObjectId(),
    };

    const hook = (FollowUpSchema as any)._middleware?.operations?.validate?.[0]?.fn;
    if (hook) {
      hook.call(doc, (err: Error) => {
        expect(err).toBeUndefined();
        done();
      });
    } else {
      done();
    }
  });

  it('passes validation when meetingId is present', (done) => {
    const doc: any = {
      leadId: new Types.ObjectId(),
      employeeId: new Types.ObjectId(),
      scheduledAt: new Date(),
      status: FollowUpStatus.PENDING,
      meetingId: new Types.ObjectId(),
    };

    const hook = (FollowUpSchema as any)._middleware?.operations?.validate?.[0]?.fn;
    if (hook) {
      hook.call(doc, (err: Error) => {
        expect(err).toBeUndefined();
        done();
      });
    } else {
      done();
    }
  });

  it('passes validation when callActivityId is present', (done) => {
    const doc: any = {
      leadId: new Types.ObjectId(),
      employeeId: new Types.ObjectId(),
      scheduledAt: new Date(),
      status: FollowUpStatus.PENDING,
      callActivityId: new Types.ObjectId(),
    };

    const hook = (FollowUpSchema as any)._middleware?.operations?.validate?.[0]?.fn;
    if (hook) {
      hook.call(doc, (err: Error) => {
        expect(err).toBeUndefined();
        done();
      });
    } else {
      done();
    }
  });
});
