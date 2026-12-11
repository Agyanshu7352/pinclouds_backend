import { Router } from 'express';
import { authController } from './auth.controller';
import { authenticate, optionalAuthenticate } from '../../middleware/authenticate';
import { validateRequest } from '../../middleware/validateRequest';
import {
  signupRateLimit,
  loginIpRateLimit,
  loginEmailRateLimit,
  forgotPasswordRateLimit,
  resendVerificationRateLimit
} from '../../middleware/rateLimiter';
import {
  signupSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  verifyEmailSchema,
  resendVerificationSchema,
  switchOrgSchema
} from './auth.schema';

const router = Router();

router.post(
  '/signup',
  signupRateLimit,
  validateRequest({ body: signupSchema }),
  authController.signup
);

router.post(
  '/login',
  loginIpRateLimit,
  loginEmailRateLimit,
  validateRequest({ body: loginSchema }),
  authController.login
);

router.post('/logout', optionalAuthenticate, authController.logout);

router.get('/me', authenticate, authController.me);

router.post(
  '/switch-organization',
  authenticate,
  validateRequest({ body: switchOrgSchema }),
  authController.switchOrganization
);

router.post(
  '/forgot-password',
  forgotPasswordRateLimit,
  validateRequest({ body: forgotPasswordSchema }),
  authController.forgotPassword
);

router.post(
  '/reset-password',
  forgotPasswordRateLimit,
  validateRequest({ body: resetPasswordSchema }),
  authController.resetPassword
);

router.post(
  '/change-password',
  authenticate,
  validateRequest({ body: changePasswordSchema }),
  authController.changePassword
);

router.post(
  '/verify-email',
  validateRequest({ body: verifyEmailSchema }),
  authController.verifyEmail
);

router.post(
  '/resend-verification',
  resendVerificationRateLimit,
  validateRequest({ body: resendVerificationSchema }),
  authController.resendVerification
);

export default router;
