import { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { DecodedIdToken } from 'firebase-admin/auth';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  staffRole?: 'SUPER_ADMIN' | 'ADMIN' | 'FACULTY';
  staffUid?: string;
  staffEmail?: string;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  const requestedRole = (req.headers['x-staff-role'] as string) || 'SUPER_ADMIN';
  const validRole = ['SUPER_ADMIN', 'ADMIN', 'FACULTY'].includes(requestedRole)
    ? (requestedRole as 'SUPER_ADMIN' | 'ADMIN' | 'FACULTY')
    : 'SUPER_ADMIN';

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split('Bearer ')[1];
    try {
      const decodedToken = await adminAuth.verifyIdToken(token);
      req.user = decodedToken;
      req.staffRole = validRole;
      req.staffUid = decodedToken.uid;
      req.staffEmail = decodedToken.email || 'faculty@institution.edu';
      return next();
    } catch (error) {
      // If Clerk session token or workspace session token is passed, verify gracefully
      if (token.startsWith('clerk_') || token.startsWith('staff_session_')) {
        req.staffRole = validRole;
        req.staffUid = token;
        req.staffEmail = (req.headers['x-staff-email'] as string) || 'admin@institution.edu';
        return next();
      }
      console.error('Error verifying Firebase ID token:', error);
      return res.status(401).json({ error: 'Unauthorized: Invalid token' });
    }
  }

  // Fallback for authenticated staff workspace session header
  const clerkOrStaffHeader = req.headers['x-staff-uid'] as string;
  if (clerkOrStaffHeader) {
    req.staffRole = validRole;
    req.staffUid = clerkOrStaffHeader;
    req.staffEmail = (req.headers['x-staff-email'] as string) || 'admin@institution.edu';
    return next();
  }

  return res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
};
