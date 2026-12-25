import express, { Application } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { pinoHttp } from 'pino-http';
import { env } from './config/env';
import { logger } from './config/logger';
import { healthRouter } from './routes/health.routes';
import { authRouter } from './routes/auth.routes';
import { referralRouter } from './routes/referral.routes';
import { rankRouter } from './routes/rank.routes';
import { adminAuthRouter } from './routes/adminAuth.routes';
import { adminTaskRouter } from './routes/adminTask.routes';
import { userTaskRouter } from './routes/userTask.routes';
import { webhookTaskRouter } from './routes/webhookTask.routes';
import { walletRouter } from './routes/wallet.routes';
import { privacyRouter } from './routes/privacy.routes';
import { referralLinkRouter } from './routes/referralLink.routes';
import { newsRouter } from './routes/news.routes';
import { categoryRouter } from './routes/category.routes';
import { offerRouter } from './routes/offer.routes';
import { uploadRouter } from './routes/upload.routes';
import { attendanceRouter } from './routes/attendance.routes';
import { bannerRouter } from './routes/banner.routes';
import { playEarnRouter } from './routes/playEarn.routes';
import { videoContentRouter } from './routes/videoContent.routes';
import { cashbackRouter } from './routes/cashback.routes';
import { appConfigRouter } from './routes/appConfig.routes';
import { offer18Router } from './routes/offer18.routes';
import { adminReferralRouter } from './routes/adminReferral.routes';
import { adConfigRouter } from './routes/adConfig.routes';
import { notificationRouter } from './routes/notification.routes';
import { advertiserRouter } from './routes/advertiser.routes';
import { rechargeRouter } from './routes/recharge.routes';
import { meetingRouter } from './routes/meeting.routes';
import { socialMediaRouter } from './routes/socialMedia.routes';
import { businessPromotionRouter } from './routes/businessPromotion.routes';
import { academyRouter } from './routes/academy.routes';
import { marketingMaterialRouter } from './routes/marketingMaterial.routes';
import { supportAndFinancialRouter } from './routes/supportAndFinancial.routes';
import { notFoundHandler } from './middleware/notFound';
import { errorHandler } from './middleware/errorHandler';

export function createApp(): Application {
  const app = express();

  // Trust first proxy (Render / reverse proxy edge) for accurate req.ip and rate limiting
  app.set('trust proxy', 1);

  // Security Headers via Helmet
  app.use(
    helmet({
      contentSecurityPolicy: env.NODE_ENV === 'production',
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  // Configurable Cross-Origin Resource Sharing
  const allowedOrigins =
    env.CORS_ORIGIN === '*'
      ? true
      : env.CORS_ORIGIN.split(',').map((origin) => origin.trim());

  app.use(
    cors({
      origin: allowedOrigins,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Idempotency-Key'],
      credentials: true,
      maxAge: 86400, // 24 hours
    })
  );

  // Safe JSON Body Parsing with strict size limit & rawBody preservation for webhooks
  app.use(
    express.json({
      limit: '1mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // Structured HTTP Request Logging (excluding sensitive headers & test noise)
  if (env.NODE_ENV !== 'test') {
    app.use(
      pinoHttp({
        logger,
        autoLogging: {
          ignore: (req) => req.url === '/api/health',
        },
        serializers: {
          req(req) {
            return {
              id: req.id,
              method: req.method,
              url: req.url,
            };
          },
          res(res) {
            return {
              statusCode: res.statusCode,
            };
          },
        },
      })
    );
  }

  // API Routes
  app.use('/api', healthRouter);
  app.use('/api', authRouter);
  app.use('/api/referrals', referralRouter);
  app.use('/api', rankRouter);
  app.use('/api', adminAuthRouter);
  app.use('/api', adminTaskRouter);
  app.use('/api', userTaskRouter);
  app.use('/api', webhookTaskRouter);
  app.use('/api', walletRouter);
  app.use('/api', newsRouter);
  app.use('/api', categoryRouter);
  app.use('/api', offerRouter);
  app.use('/api', uploadRouter);
  app.use('/api', attendanceRouter);
  app.use('/api', bannerRouter);
  app.use('/api', playEarnRouter);
  app.use('/api', videoContentRouter);
  app.use('/api', cashbackRouter);
  app.use('/api', appConfigRouter);
  app.use('/api', offer18Router);
  app.use('/api', adminReferralRouter);
  app.use('/api', adConfigRouter);
  app.use('/api', notificationRouter);
  app.use('/api', advertiserRouter);
  app.use('/api', rechargeRouter);
  app.use('/api', meetingRouter);
  app.use('/api', socialMediaRouter);
  app.use('/api', businessPromotionRouter);
  app.use('/api', academyRouter);
  app.use('/api', marketingMaterialRouter);
  app.use('/api', supportAndFinancialRouter);
  app.use('/', privacyRouter);
  app.use('/', referralLinkRouter);

  // 404 Fallback
  app.use(notFoundHandler);

  // Centralized Error Handling
  app.use(errorHandler);

  return app;
}

export const app = createApp();
