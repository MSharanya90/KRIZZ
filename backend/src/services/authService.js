import bcrypt from 'bcryptjs';
import { AppError } from '../middleware/errorHandler.js';
import { signToken } from '../middleware/auth.js';

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export function createAuthService(store) {
  async function signup({ email, password, name }) {
    const normalizedEmail = email.trim().toLowerCase();
    const existing = await store.findUserByEmail(normalizedEmail);
    if (existing) {
      throw new AppError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    // Always assign FAN role on public signup — never trust client role fields.
    const user = await store.createUser({
      email: normalizedEmail,
      passwordHash,
      name: name.trim(),
      role: 'FAN',
    });

    const token = signToken(user);
    return { token, user: publicUser(user) };
  }

  async function login({ email, password }) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await store.findUserByEmail(normalizedEmail);
    if (!user) {
      throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    const token = signToken(user);
    return { token, user: publicUser(user) };
  }

  async function getProfile(userId) {
    const user = await store.findUserById(userId);
    if (!user) {
      throw new AppError(404, 'User not found.', 'NOT_FOUND');
    }
    return publicUser(user);
  }

  return { signup, login, getProfile };
}
