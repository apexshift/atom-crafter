export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user?: { id: string; email: string };
  subscription?: { status: string; isLegacy?: boolean; renewalDate?: string | null };
}
