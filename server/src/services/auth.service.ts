import { eq } from 'drizzle-orm';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { users } from '../db/schema.js';
import type { AppDb } from '../db/index.js';
import type { RegisterInput, LoginInput, AuthResponse, UserResponse } from 'shared';
import { ConflictError, UnauthorizedError, NotFoundError } from '../lib/errors.js';

const SALT_ROUNDS = 10;
const TOKEN_EXPIRY = '7d';

export class AuthService {
  constructor(
    private db: AppDb,
    private jwtSecret: string,
  ) {}

  async register(input: RegisterInput): Promise<AuthResponse> {
    // Check for existing email
    const existing = this.db
      .select()
      .from(users)
      .where(eq(users.email, input.email))
      .get();

    if (existing) {
      throw new ConflictError('Email already registered');
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);

    const user = this.db
      .insert(users)
      .values({
        id,
        email: input.email,
        passwordHash,
        displayName: input.displayName,
        role: input.role ?? 'author',
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();

    const token = this.signToken(user);

    return {
      token,
      user: this.toResponse(user),
    };
  }

  async login(input: LoginInput): Promise<AuthResponse> {
    const user = this.db
      .select()
      .from(users)
      .where(eq(users.email, input.email))
      .get();

    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const token = this.signToken(user);

    return {
      token,
      user: this.toResponse(user),
    };
  }

  findById(id: string): UserResponse | null {
    const user = this.db.select().from(users).where(eq(users.id, id)).get();
    if (!user) return null;
    return this.toResponse(user);
  }

  // ── private ──

  private signToken(user: typeof users.$inferSelect): string {
    return jwt.sign(
      { sub: user.id, email: user.email, role: user.role },
      this.jwtSecret,
      { expiresIn: TOKEN_EXPIRY },
    );
  }

  private toResponse(user: typeof users.$inferSelect): UserResponse {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role as UserResponse['role'],
      createdAt: user.createdAt,
    };
  }
}
