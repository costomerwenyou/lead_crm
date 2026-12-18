import { UserSchema } from './schemas/user.schema';

describe('UserSchema', () => {
  it('should explicitly prevent passwordHash from being returned in standard queries', () => {
    const passwordHashField = UserSchema.path('passwordHash');
    expect(passwordHashField).toBeDefined();
    expect(passwordHashField.options.select).toBe(false);
  });
});
